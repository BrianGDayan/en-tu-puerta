// Seguridad: acceso por rol y por pedido, precios del lado del servidor, CSRF, intentos de ingreso y entradas maliciosas.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { levantar, persona, como, pedidoBase, DEMO } from './ayuda.js';

let srv;
before(async () => { srv = await levantar(); });
after(async () => { await srv.cerrar(); });

test('sin sesión no se ve nada privado', async () => {
  const anonimo = persona(srv.base);
  for (const ruta of ['/api/mis-pedidos', '/api/listas', '/api/repartidor', '/api/op/pedidos', '/api/op/indicadores', '/api/pedidos/1']) {
    assert.equal((await anonimo.get(ruta)).estado, 401, ruta);
  }
});

test('cada rol solo usa lo suyo', async () => {
  const rosa = await como(srv.base, 'rosa');
  const lucas = await como(srv.base, 'lucas');
  assert.equal((await rosa.get('/api/op/indicadores')).estado, 403);
  assert.equal((await rosa.get('/api/repartidor')).estado, 403);
  assert.equal((await lucas.get('/api/op/pedidos')).estado, 403);
  assert.equal((await lucas.post('/api/pedidos', pedidoBase())).estado, 403);
  assert.equal((await rosa.post('/api/pedidos/1/aceptar')).estado, 403);
});

test('nadie ve pedidos ajenos (y la respuesta no revela si existen)', async () => {
  const romina = await como(srv.base, 'romina');
  const activos = (await romina.get('/api/op/pedidos?filtro=activos')).dato.pedidos;
  const deHector = activos.find((p) => p.cliente.nombre.startsWith('Héctor'));
  assert.ok(deHector, 'el pedido de prueba de Héctor existe');

  const rosa = await como(srv.base, 'rosa');
  const lucas = await como(srv.base, 'lucas'); // el de Héctor lo lleva Brenda
  const ajeno = await rosa.get(`/api/pedidos/${deHector.id}`);
  const inexistente = await rosa.get('/api/pedidos/999999');
  assert.equal(ajeno.estado, 404);
  assert.deepEqual(ajeno.dato, inexistente.dato);
  assert.equal((await lucas.get(`/api/pedidos/${deHector.id}`)).estado, 404);
  assert.equal((await lucas.post(`/api/pedidos/${deHector.id}/ticket`, { total: 1000 })).estado, 404);
  assert.equal((await rosa.post(`/api/pedidos/${deHector.id}/cancelar`, {})).estado, 404);
});

test('los precios los pone el servidor, no el navegador', async () => {
  const carmen = await como(srv.base, 'carmen');
  const r = await carmen.post('/api/pedidos', pedidoBase({
    items: [{ producto_id: 1, cantidad: 1, precio_ref: 1 }], total: 10, envio: 0, cargo_servicio: 0,
  }));
  assert.equal(r.estado, 200, JSON.stringify(r.dato));
  const p = r.dato.pedido;
  assert.equal(p.compra_estimada, 5800); // precio de referencia de la yerba
  assert.equal(p.envio, 2000);
  assert.equal(p.cargo_servicio, 348);
  assert.equal(p.total, 5800 + 2000 + 348);
  await carmen.post(`/api/pedidos/${p.id}/cancelar`, {});
});

test('cantidades y productos fuera de rango se rechazan', async () => {
  const rosa = await como(srv.base, 'rosa');
  for (const items of [[], [{ producto_id: 1, cantidad: 0 }], [{ producto_id: 1, cantidad: 500 }], [{ producto_id: 99999, cantidad: 1 }], [{ texto: '', cantidad: 1 }]]) {
    const r = await rosa.post('/api/pedidos', pedidoBase({ items }));
    assert.ok([400, 409].includes(r.estado), `${JSON.stringify(items)} → ${r.estado}`);
  }
  assert.equal((await rosa.post('/api/pedidos', pedidoBase({ medio_pago: 'cripto' }))).estado, 400);
});

test('un barrio sin cobertura no puede pedir todavía (crecimiento por etapas)', async () => {
  const julio = await como(srv.base, 'julio');
  const r = await julio.post('/api/pedidos', pedidoBase());
  assert.equal(r.estado, 409);
  assert.match(r.dato.error, /Todavía no llegamos/);
});

test('CSRF: se rechazan pedidos desde otro sitio o en formato de formulario', async () => {
  const rosa = await como(srv.base, 'rosa');
  assert.equal((await rosa.post('/api/pedidos', pedidoBase(), { Origin: 'https://malo.example' })).estado, 403);
  assert.equal((await rosa.post('/api/pedidos', pedidoBase(), { 'Sec-Fetch-Site': 'cross-site' })).estado, 403);
  assert.equal((await rosa.pedir('POST', '/api/pedidos', pedidoBase(), { 'Content-Type': 'text/plain' })).estado, 415);
});

test('la sesión va en una cookie HttpOnly y las cabeceras de seguridad están', async () => {
  const p = persona(srv.base);
  const r = await p.ingresar(...DEMO.miguel);
  const cookie = r.cabeceras.get('set-cookie');
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Strict/i);
  assert.match(r.cabeceras.get('content-security-policy'), /default-src 'self'/);
  assert.equal(r.cabeceras.get('x-content-type-options'), 'nosniff');
  assert.equal(JSON.stringify(r.dato).includes('clave'), false, 'nunca se devuelve la clave');
});

test('cerrar sesión invalida la cookie', async () => {
  const brenda = await como(srv.base, 'brenda');
  assert.equal((await brenda.get('/api/repartidor')).estado, 200);
  await brenda.post('/api/salir');
  assert.equal((await brenda.get('/api/repartidor')).estado, 401);
});

test('después de 5 claves equivocadas se frena el ingreso', async () => {
  const p = persona(srv.base);
  for (let i = 0; i < 5; i++) assert.equal((await p.ingresar(DEMO.julio[0], 'otra-clave')).estado, 401);
  assert.equal((await p.ingresar(...DEMO.julio)).estado, 429, 'ni con la clave correcta mientras dure el freno');
});

test('el buscador no se rompe con texto raro (inyección en la búsqueda)', async () => {
  const p = persona(srv.base);
  for (const q of ['" OR 1=1 --', 'leche" NEAR *', "'; DROP TABLE productos; --", '*', 'NOT AND OR', '((((', 'ñandú']) {
    const r = await p.get(`/api/productos?q=${encodeURIComponent(q)}`);
    assert.equal(r.estado, 200, q);
    assert.ok(Array.isArray(r.dato.productos));
  }
  assert.ok((await p.get('/api/productos?q=leche')).dato.productos.length > 0, 'la base sigue intacta');
});

test('no se pueden leer archivos fuera de la carpeta pública', async () => {
  for (const ruta of ['/../src/config.js', '/%2e%2e/src/config.js', '/..%2fdatos/entupuerta.db', '/css/../../server.js']) {
    const r = await fetch(srv.base + ruta);
    const cuerpo = await r.text();
    assert.ok(r.status === 404 || !cuerpo.includes('DATOS_DIR'), `${ruta} → ${r.status}`);
  }
});

test('el celular se guarda normalizado y no se repite al registrarse', async () => {
  const a = persona(srv.base);
  const datos = { rol: 'cliente', nombre: 'Prueba Uno', celular: '(388) 555-7777', clave: '135790', barrio_id: 1, direccion: 'Calle 1 123' };
  const r1 = await a.post('/api/registro', datos);
  assert.equal(r1.estado, 200, JSON.stringify(r1.dato));
  assert.equal(r1.dato.usuario.celular, '3885557777');
  const r2 = await persona(srv.base).post('/api/registro', { ...datos, celular: '388 555 7777' });
  assert.equal(r2.estado, 409);
});

test('un repartidor nuevo queda pendiente hasta que operaciones lo habilita', async () => {
  const nuevo = persona(srv.base);
  const r = await nuevo.post('/api/registro', { rol: 'repartidor', nombre: 'Repartidor Prueba', celular: '3885558888', clave: 'segura123', barrio_id: 1, direccion: 'Calle 2 45', vehiculo: 'Moto' });
  assert.equal(r.estado, 200, JSON.stringify(r.dato));
  const yo = await nuevo.get('/api/repartidor');
  assert.equal(yo.dato.activo, false);
  assert.equal((await nuevo.post('/api/repartidor/disponible', { disponible: true })).estado, 403);
});
