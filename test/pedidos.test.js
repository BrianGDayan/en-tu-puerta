// El proceso del TP (Actividad 4) de punta a punta, y la concurrencia: doble toque, carreras entre repartidores y operadores.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { levantar, como, pedidoBase, idem } from './ayuda.js';
import { cobroDelPedido } from '../src/plan.js';

let srv;
before(async () => { srv = await levantar(); });
after(async () => { await srv.cerrar(); });

const idDe = async (op, nombre) => (await op.get('/api/op/repartidores')).dato.repartidores.find((r) => r.nombre.startsWith(nombre)).id;

test('proceso completo: pedido → asignación automática → compra con ticket → entrega → cobro según el TP', async () => {
  const rosa = await como(srv.base, 'rosa');
  const romina = await como(srv.base, 'romina');
  const r = await rosa.post('/api/pedidos', pedidoBase());
  assert.equal(r.estado, 200, JSON.stringify(r.dato));
  const id = r.dato.pedido.id;
  assert.equal(r.dato.pedido.comercio.nombre, 'Despensa Doña Ana', 'compra en el comercio adherido del barrio');

  // El sistema se lo ofrece solo a un repartidor disponible (Dilema A: sistema automático).
  const visto = (await romina.get(`/api/pedidos/${id}`)).dato.pedido;
  assert.equal(visto.estado, 'recibido');
  assert.ok(visto.repartidor_asignado, 'quedó ofrecido a alguien');
  const quien = visto.repartidor_asignado.nombre.split(' ')[0].toLowerCase();
  const rep = await como(srv.base, quien);
  const otro = await como(srv.base, quien === 'lucas' ? 'brenda' : 'lucas');
  assert.equal((await otro.post(`/api/pedidos/${id}/aceptar`)).estado, 404, 'solo lo puede tomar a quien se le ofreció');

  assert.equal((await rep.post(`/api/pedidos/${id}/aceptar`)).estado, 200);
  assert.equal((await rosa.get(`/api/pedidos/${id}`)).dato.pedido.repartidor.nombre, visto.repartidor_asignado.nombre);
  assert.equal((await rep.post(`/api/pedidos/${id}/ticket`, { total: 9000 })).estado, 409, 'antes hay que llegar al comercio');
  const enCompra = (await rep.post(`/api/pedidos/${id}/empezar`)).dato.pedido;
  assert.equal(enCompra.estado, 'comprando');

  const [yerba, pilas] = enCompra.items;
  assert.equal((await rep.post(`/api/pedidos/${id}/items/${yerba.id}`, { estado: 'comprado' })).estado, 200);
  assert.equal((await rep.post(`/api/pedidos/${id}/ticket`, { total: 14500 })).estado, 409, 'faltan productos por marcar');
  assert.equal((await rep.post(`/api/pedidos/${id}/items/${pilas.id}`, { estado: 'reemplazo' })).estado, 400, 'el reemplazo pide aclaración');
  assert.equal((await rep.post(`/api/pedidos/${id}/items/${pilas.id}`, { estado: 'reemplazo', nota: 'Pilas AA marca Energizer' })).estado, 200);

  const conTicket = (await rep.post(`/api/pedidos/${id}/ticket`, { total: 14500 })).dato.pedido;
  const esperado = cobroDelPedido(14500);
  assert.equal(conTicket.estado, 'en_camino');
  assert.equal(conTicket.total, esperado.totalCliente);
  assert.equal(conTicket.cargo_servicio, esperado.cargo);

  assert.equal((await rep.post(`/api/pedidos/${id}/entregar`, {})).estado, 400, 'en efectivo hay que confirmar el cobro');
  const final = (await rep.post(`/api/pedidos/${id}/entregar`, { cobrado: true })).dato.pedido;
  assert.equal(final.estado, 'entregado');
  assert.equal(final.pago_repartidor, 2000);
  assert.equal(final.direccion, '', 'terminado el pedido, el repartidor deja de ver la dirección');

  const op = (await romina.get(`/api/pedidos/${id}`)).dato.pedido;
  assert.equal(op.comision_comercio, esperado.comision);
  assert.equal(op.pago_estado, 'cobrado');
  assert.deepEqual(op.eventos.map((e) => e.estado).filter((e) => e !== 'oferta'), ['recibido', 'asignado', 'comprando', 'en_camino', 'entregado']);
});

test('si el repartidor no puede, el sistema se lo ofrece a otro', async () => {
  const carmen = await como(srv.base, 'carmen');
  const romina = await como(srv.base, 'romina');
  const { pedido } = (await carmen.post('/api/pedidos', pedidoBase())).dato;
  const primero = (await romina.get(`/api/pedidos/${pedido.id}`)).dato.pedido.repartidor_asignado;
  const rep = await como(srv.base, primero.nombre.split(' ')[0].toLowerCase());
  const r = await rep.post(`/api/pedidos/${pedido.id}/rechazar`);
  assert.equal(r.estado, 200);
  const despues = (await romina.get(`/api/pedidos/${pedido.id}`)).dato.pedido;
  assert.notEqual(despues.repartidor_asignado?.id, primero.id);
  assert.equal(despues.rechazos, 1);
  await carmen.post(`/api/pedidos/${pedido.id}/cancelar`, {});
});

test('doble toque en "Confirmar pedido": se crea un solo pedido', async () => {
  const hector = await como(srv.base, 'hector');
  const cuerpo = pedidoBase();
  const respuestas = await Promise.all(Array.from({ length: 6 }, () => hector.post('/api/pedidos', cuerpo)));
  assert.ok(respuestas.every((r) => r.estado === 200), respuestas.map((r) => r.estado).join(','));
  assert.equal(new Set(respuestas.map((r) => r.dato.pedido.id)).size, 1);
  await hector.post(`/api/pedidos/${respuestas[0].dato.pedido.id}/cancelar`, {});
});

test('carrera: el cliente cancela mientras el repartidor acepta → gana uno solo', async () => {
  const rosa = await como(srv.base, 'rosa');
  const romina = await como(srv.base, 'romina');
  const { pedido } = (await rosa.post('/api/pedidos', pedidoBase())).dato;
  const ofrecido = (await romina.get(`/api/pedidos/${pedido.id}`)).dato.pedido.repartidor_asignado;
  const rep = await como(srv.base, ofrecido.nombre.split(' ')[0].toLowerCase());
  const [cancelo, acepto] = await Promise.all([
    rosa.post(`/api/pedidos/${pedido.id}/cancelar`, {}),
    rep.post(`/api/pedidos/${pedido.id}/aceptar`),
  ]);
  const final = (await romina.get(`/api/pedidos/${pedido.id}`)).dato.pedido;
  if (final.estado === 'cancelado') {
    assert.equal(cancelo.estado, 200);
  } else {
    // Aceptó primero: el cliente todavía puede cancelar mientras no empezó la compra.
    assert.equal(acepto.estado, 200);
    assert.equal(final.estado, cancelo.estado === 200 ? 'cancelado' : 'asignado');
  }
  if (final.estado !== 'cancelado') await rosa.post(`/api/pedidos/${pedido.id}/cancelar`, {});
});

test('carrera: dos operadores reasignan el mismo pedido a la vez → uno gana, el otro ve "ya cambió"', async () => {
  const carmen = await como(srv.base, 'carmen');
  const romina = await como(srv.base, 'romina');
  const miguel = await como(srv.base, 'miguel');
  const mauro = await idDe(romina, 'Mauro');
  const daniel = await idDe(romina, 'Daniel');
  const { pedido } = (await carmen.post('/api/pedidos', pedidoBase())).dato;
  // Los dos ven el pedido en la misma versión (como en su pantalla) y tocan "Reasignar" casi a la vez.
  const visto = (await romina.get(`/api/pedidos/${pedido.id}`)).dato.pedido.actualizado_en;
  const [a, b] = await Promise.all([
    romina.post(`/api/pedidos/${pedido.id}/asignar`, { repartidor_id: mauro, visto }),
    miguel.post(`/api/pedidos/${pedido.id}/asignar`, { repartidor_id: daniel, visto }),
  ]);
  assert.deepEqual([a.estado, b.estado].sort(), [200, 409]);
  const final = (await romina.get(`/api/pedidos/${pedido.id}`)).dato.pedido;
  assert.equal(final.repartidor_asignado.id, a.estado === 200 ? mauro : daniel);
  await carmen.post(`/api/pedidos/${pedido.id}/cancelar`, {});
});

test('un repartidor no puede llevar más pedidos simultáneos que el límite', async () => {
  const romina = await como(srv.base, 'romina');
  const lucas = await idDe(romina, 'Lucas');
  const clientes = ['rosa', 'hector', 'carmen'];
  const ids = [];
  for (const c of clientes) {
    const p = await como(srv.base, c);
    const r = await p.post('/api/pedidos', pedidoBase());
    if (r.estado === 200) ids.push([p, r.dato.pedido.id]);
  }
  const ofrecidosALucas = [];
  for (const [, id] of ids) {
    const v = (await romina.get(`/api/pedidos/${id}`)).dato.pedido;
    if (v.repartidor_asignado?.id === lucas) ofrecidosALucas.push(id);
  }
  const enCurso = (await romina.get('/api/op/pedidos?filtro=activos')).dato.pedidos
    .filter((p) => p.repartidor_asignado?.id === lucas && p.estado !== 'programado').length;
  assert.ok(enCurso <= 2, `Lucas tiene ${enCurso} pedidos a la vez`);
  for (const [p, id] of ids) await p.post(`/api/pedidos/${id}/cancelar`, {});
});

test('compra programada que se repite: queda programada y aparece en "Mis listas"', async () => {
  const hector = await como(srv.base, 'hector');
  const manana = new Date(Date.now() + 86400000 * 2).toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Jujuy' });
  const cuerpo = pedidoBase({ cuando: { tipo: 'dia', fecha: manana, franja: 'tarde' }, repetir: 'semanal' });
  const [r1, r2] = await Promise.all([hector.post('/api/pedidos', cuerpo), hector.post('/api/pedidos', cuerpo)]);
  assert.equal(r1.estado, 200, JSON.stringify(r1.dato));
  assert.equal(r1.dato.pedido.id, r2.dato.pedido.id, 'el doble toque no duplica la programación');
  assert.equal(r1.dato.pedido.estado, 'programado');
  assert.equal(r1.dato.pedido.fecha_entrega, manana);
  const progs = (await hector.get('/api/programaciones')).dato.programaciones;
  assert.equal(progs.filter((p) => p.frecuencia === 'semanal').length, 1);
  assert.equal((await hector.post('/api/pedidos', pedidoBase({ cuando: { tipo: 'dia', fecha: '2020-01-01', franja: 'tarde' } }))).estado, 400);
});

test('la lista escrita a mano se entiende como productos del catálogo', async () => {
  const rosa = await como(srv.base, 'rosa');
  const r = await rosa.post('/api/lista/interpretar', { texto: '2 leches\nyerba\n1 kg de papa\nremedio para la presión\ntres tomates' });
  assert.equal(r.estado, 200);
  const [leche, yerba, papa, remedio, tomate] = r.dato.renglones;
  assert.equal(leche.producto?.nombre, 'Leche entera');
  assert.equal(leche.cantidad, 2);
  assert.equal(yerba.producto?.nombre, 'Yerba mate');
  assert.equal(papa.producto?.nombre, 'Papa');
  assert.equal(remedio.producto, null, 'lo que no está en el catálogo queda escrito para el repartidor');
  assert.equal(tomate.cantidad, 3);
});

test('WhatsApp: operaciones carga el pedido de un cliente que llamó', async () => {
  const miguel = await como(srv.base, 'miguel');
  const clientes = (await miguel.get('/api/op/clientes?q=Carmen')).dato.clientes;
  const r = await miguel.post('/api/op/pedidos', { ...pedidoBase(), cliente_id: clientes[0].id, idem: idem() });
  assert.equal(r.estado, 200, JSON.stringify(r.dato));
  assert.equal(r.dato.pedido.origen, 'whatsapp');
  const carmen = await como(srv.base, 'carmen');
  assert.ok((await carmen.get('/api/mis-pedidos')).dato.pedidos.some((p) => p.id === r.dato.pedido.id), 'el cliente lo ve en su app');
  await miguel.post(`/api/pedidos/${r.dato.pedido.id}/cancelar`, { motivo: 'Prueba automática' });
});

test('indicadores y simulador devuelven las cifras del plan', async () => {
  const romina = await como(srv.base, 'romina');
  const d = (await romina.get('/api/op/indicadores')).dato;
  assert.equal(d.plan.equilibrio, 1332);
  assert.equal(d.plan.margen, 2275);
  assert.ok(d.real.pedidos > 0);
  assert.ok(d.serie.length >= 2);
  const s = (await romina.get('/api/op/simular?ticket=25000&pedidos=1332')).dato.resultado;
  assert.equal(s.resultado, 300);
  assert.equal((await romina.get('/api/op/simular?ticket=abc')).estado, 400);
});
