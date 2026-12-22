// Lo que usa quien compra: catálogo, listas personalizadas, pedidos y entregas programadas.
import { ruta, ErrorHttp } from '../http.js';
import { q, tx, ahora, diaLocal, sumarDias } from '../db.js';
import * as v from '../validar.js';
import { buscarProductos, interpretarLista, ID_CATEGORIAS } from '../catalogo.js';
import {
  crearPedido, armarPedido, pedidoDe, cancelar, cambiar, avisarCambio, generarDeProgramacion,
  FRANJAS, MEDIOS, SI_FALTA,
} from '../pedidos.js';

const idDe = (t) => (/^\d{1,12}$/.test(String(t)) ? Number(t) : 0);
const horaLocal = () => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Argentina/Buenos_Aires', hour: 'numeric', hour12: false }).format(new Date()));

/** Valida la lista de productos que llega del navegador y junta los repetidos. */
export function leerItems(lista, { max = 40 } = {}) {
  const items = v.lista(lista, { campo: 'items', max });
  const juntos = new Map();
  for (const it of items) {
    const cantidad = v.entero(it?.cantidad, { campo: 'cantidad', nombre: 'la cantidad', min: 1, max: 20 });
    if (it?.producto_id) {
      const id = idDe(it.producto_id);
      if (!id) throw new ErrorHttp(400, 'Los datos enviados no son válidos.', { campo: 'items' });
      const clave = `p${id}`;
      const ya = juntos.get(clave);
      juntos.set(clave, { producto_id: id, cantidad: Math.min(20, (ya?.cantidad || 0) + cantidad) });
    } else {
      const texto = v.texto(it?.texto, { campo: 'items', nombre: 'el producto', min: 2, max: 80 });
      juntos.set(`t${juntos.size}`, { texto, cantidad });
    }
  }
  if (!juntos.size) throw new ErrorHttp(400, 'Tu pedido está vacío. Agregá al menos un producto.', { campo: 'items' });
  return [...juntos.values()];
}

export function leerCuando(c) {
  const tipo = v.uno(c?.tipo, ['ya', 'dia'], { campo: 'cuando', nombre: 'cuándo lo querés' });
  if (tipo === 'ya') return { tipo };
  const fecha = String(c.fecha || '');
  const hoy = diaLocal();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || fecha < hoy || fecha > sumarDias(hoy, 14)) {
    throw new ErrorHttp(400, 'Elegí un día de las próximas dos semanas.', { campo: 'fecha' });
  }
  const franja = v.uno(c.franja, Object.keys(FRANJAS), { campo: 'franja', nombre: 'el horario' });
  if (fecha === hoy && horaLocal() > FRANJAS[franja].inicio - 2) {
    throw new ErrorHttp(400, 'Para hoy ya no llegamos a ese horario. Elegí otro horario u otro día.', { campo: 'franja' });
  }
  return { tipo, fecha, franja };
}

export function leerOpciones(cuerpo) {
  return {
    medio: v.uno(cuerpo.medio_pago, Object.keys(MEDIOS), { campo: 'medio_pago', nombre: 'cómo pagás' }),
    siFalta: v.uno(cuerpo.si_falta, Object.keys(SI_FALTA), { campo: 'si_falta', nombre: 'qué hacer si falta algo' }),
    nota: v.texto(cuerpo.nota, { campo: 'nota', nombre: 'la aclaración', max: 200 }),
  };
}

// ---------- Catálogo ----------
ruta('GET', '/api/productos', { publica: true }, ({ query }) => {
  const categoria = query.get('categoria');
  return {
    productos: buscarProductos({
      consulta: (query.get('q') || '').slice(0, 80),
      categoria: ID_CATEGORIAS.includes(categoria) ? categoria : null,
    }),
  };
});

// "Lo que comprás siempre": los productos que más pidió esta persona (hábitos de consumo).
ruta('GET', '/api/productos/frecuentes', { rol: 'cliente' }, ({ usuario }) => ({
  productos: q(`SELECT p.id, p.nombre, p.presentacion, p.categoria, p.precio_ref, p.emoji, SUM(i.cantidad) AS veces
                FROM pedido_items i JOIN pedidos x ON x.id = i.pedido_id JOIN productos p ON p.id = i.producto_id
                WHERE x.cliente_id = ? AND x.estado = 'entregado' AND p.activo = 1
                GROUP BY p.id ORDER BY veces DESC, p.nombre LIMIT 8`).all(usuario.id),
}));

ruta('POST', '/api/lista/interpretar', { rol: ['cliente', 'operador'] }, ({ cuerpo }) => {
  const texto = v.texto(cuerpo.texto, { campo: 'texto', nombre: 'tu lista', min: 2, max: 2000 });
  return { renglones: interpretarLista(texto.replace(/\s{2,}/g, '\n')) };
});

// ---------- Listas personalizadas ----------
function presentarLista(l) {
  const items = q(`SELECT li.id, li.producto_id, li.texto, li.cantidad, p.nombre, p.presentacion, p.precio_ref, p.emoji, p.activo
                   FROM lista_items li LEFT JOIN productos p ON p.id = li.producto_id WHERE li.lista_id = ? ORDER BY li.id`).all(l.id)
    .map((i) => (i.producto_id
      ? { producto_id: i.producto_id, cantidad: i.cantidad, nombre: i.nombre, presentacion: i.presentacion, precio_ref: i.precio_ref, emoji: i.emoji, activo: !!i.activo }
      : { texto: i.texto, cantidad: i.cantidad, emoji: '📝' }));
  return { id: l.id, nombre: l.nombre, usado_en: l.usado_en, items, estimado: items.reduce((s, i) => s + (i.precio_ref || 0) * i.cantidad, 0) };
}
const listaPropia = (id, usuario) => {
  const l = q('SELECT * FROM listas WHERE id = ? AND cliente_id = ?').get(idDe(id), usuario.id);
  if (!l) throw new ErrorHttp(404, 'No encontramos esa lista.');
  return l;
};
function guardarItemsDeLista(listaId, items) {
  q('DELETE FROM lista_items WHERE lista_id = ?').run(listaId);
  for (const it of items) {
    if (it.producto_id && !q('SELECT 1 FROM productos WHERE id = ?').get(it.producto_id)) throw new ErrorHttp(400, 'Hay un producto que no existe.');
    q('INSERT INTO lista_items (lista_id, producto_id, texto, cantidad) VALUES (?, ?, ?, ?)').run(listaId, it.producto_id || null, it.texto || '', it.cantidad);
  }
}

ruta('GET', '/api/listas', { rol: 'cliente' }, ({ usuario }) => ({
  listas: q('SELECT * FROM listas WHERE cliente_id = ? ORDER BY COALESCE(usado_en, creado_en) DESC').all(usuario.id).map(presentarLista),
}));

ruta('POST', '/api/listas', { rol: 'cliente' }, ({ cuerpo, usuario }) => {
  const nombre = v.texto(cuerpo.nombre, { campo: 'nombre', nombre: 'el nombre de la lista', min: 2, max: 40 });
  const items = leerItems(cuerpo.items);
  if (q('SELECT COUNT(*) AS n FROM listas WHERE cliente_id = ?').get(usuario.id).n >= 12) throw new ErrorHttp(400, 'Llegaste al máximo de listas guardadas.');
  const id = tx(() => {
    const r = q('INSERT INTO listas (cliente_id, nombre, creado_en) VALUES (?, ?, ?)').run(usuario.id, nombre, ahora());
    guardarItemsDeLista(Number(r.lastInsertRowid), items);
    return Number(r.lastInsertRowid);
  });
  return { lista: presentarLista(q('SELECT * FROM listas WHERE id = ?').get(id)) };
});

ruta('PUT', '/api/listas/:id', { rol: 'cliente' }, ({ params, cuerpo, usuario }) => {
  const l = listaPropia(params.id, usuario);
  const nombre = v.texto(cuerpo.nombre, { campo: 'nombre', nombre: 'el nombre de la lista', min: 2, max: 40 });
  const items = leerItems(cuerpo.items);
  tx(() => {
    q('UPDATE listas SET nombre = ? WHERE id = ?').run(nombre, l.id);
    guardarItemsDeLista(l.id, items);
  });
  return { lista: presentarLista(q('SELECT * FROM listas WHERE id = ?').get(l.id)) };
});

ruta('DELETE', '/api/listas/:id', { rol: 'cliente' }, ({ params, usuario }) => {
  q('DELETE FROM listas WHERE id = ?').run(listaPropia(params.id, usuario).id);
  return { ok: true };
});

// ---------- Pedidos del cliente ----------
ruta('POST', '/api/pedidos', { rol: 'cliente' }, ({ cuerpo, usuario }) => {
  const idem = v.texto(cuerpo.idem, { campo: 'idem', min: 8, max: 64 });
  const items = leerItems(cuerpo.items);
  const cuando = leerCuando(cuerpo.cuando);
  const { medio, siFalta, nota } = leerOpciones(cuerpo);
  const repetir = cuerpo.repetir ? v.uno(cuerpo.repetir, ['semanal', 'quincenal'], { campo: 'repetir', nombre: 'cada cuánto se repite' }) : null;
  if (repetir && cuando.tipo !== 'dia') throw new ErrorHttp(400, 'Para repetir la compra, elegí el día y el horario de la primera entrega.', { campo: 'cuando' });
  const cliente = q('SELECT * FROM usuarios WHERE id = ?').get(usuario.id);
  if (cuerpo.lista_id) {
    const l = q('SELECT id FROM listas WHERE id = ? AND cliente_id = ?').get(idDe(cuerpo.lista_id), usuario.id);
    if (l) q('UPDATE listas SET usado_en = ? WHERE id = ?').run(ahora(), l.id);
  }

  if (repetir) {
    // Idempotencia: si la misma confirmación llega dos veces, se devuelve la ya creada.
    const ya = q('SELECT * FROM pedidos WHERE cliente_id = ? AND idem = ?').get(usuario.id, idem);
    if (ya) return { pedido: armarPedido(ya, 'cliente'), repetido: true };
    const progId = tx(() => {
      const r = q(`INSERT INTO programaciones (cliente_id, frecuencia, franja, proxima_fecha, medio_pago, si_falta, nota, creado_en)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(usuario.id, repetir, cuando.franja, cuando.fecha, medio, siFalta, nota, ahora());
      const id = Number(r.lastInsertRowid);
      for (const it of items) {
        q('INSERT INTO programacion_items (programacion_id, producto_id, texto, cantidad) VALUES (?, ?, ?, ?)').run(id, it.producto_id || null, it.texto || '', it.cantidad);
      }
      return id;
    });
    const pedido = generarDeProgramacion(q('SELECT * FROM programaciones WHERE id = ?').get(progId));
    // La primera entrega queda atada al pedido que confirmó el cliente (para que el doble toque no la duplique).
    q('UPDATE pedidos SET idem = ? WHERE id = ?').run(idem, pedido.id);
    return { pedido: armarPedido(q('SELECT * FROM pedidos WHERE id = ?').get(pedido.id), 'cliente') };
  }
  const { pedido, repetido } = crearPedido({ cliente, items, cuando, medio, siFalta, nota, idem });
  return { pedido: armarPedido(pedido, 'cliente'), repetido: !!repetido };
});

/** Devuelve el pedido solo si pertenece a quien lo pide (control de acceso por recurso). */
export function pedidoVisible(id, usuario) {
  const p = q('SELECT * FROM pedidos WHERE id = ?').get(idDe(id));
  if (p) {
    if (usuario.rol === 'operador') return p;
    if (usuario.rol === 'cliente' && p.cliente_id === usuario.id) return p;
    if (usuario.rol === 'repartidor' && p.repartidor_id === usuario.id) return p;
  }
  // Mismo error exista o no: no se revela qué números de pedido existen.
  throw new ErrorHttp(404, 'No encontramos ese pedido.');
}

ruta('GET', '/api/pedidos/:id', ({ params, usuario }) => ({ pedido: armarPedido(pedidoVisible(params.id, usuario), usuario.rol) }));

ruta('GET', '/api/mis-pedidos', { rol: 'cliente' }, ({ usuario }) => ({
  pedidos: q('SELECT * FROM pedidos WHERE cliente_id = ? ORDER BY COALESCE(fecha_entrega, dia) DESC, id DESC LIMIT 40').all(usuario.id).map((p) => armarPedido(p, 'cliente')),
}));

ruta('POST', '/api/pedidos/:id/cancelar', { rol: ['cliente', 'operador'] }, ({ params, cuerpo, usuario }) => {
  const p = pedidoVisible(params.id, usuario);
  const motivo = v.texto(cuerpo.motivo, { campo: 'motivo', nombre: 'el motivo', max: 160 });
  if (usuario.rol === 'operador' && motivo.length < 3) throw new ErrorHttp(400, 'Contale al cliente por qué se cancela.', { campo: 'motivo' });
  return { pedido: armarPedido(cancelar(p, usuario.rol, motivo || 'Lo canceló el cliente'), usuario.rol) };
});

// El cliente avisa que ya transfirió; operaciones lo confirma cuando ve la plata.
ruta('POST', '/api/pedidos/:id/pago', { rol: ['cliente', 'operador'] }, ({ params, usuario }) => {
  const p = pedidoVisible(params.id, usuario);
  if (p.estado === 'cancelado') throw new ErrorHttp(409, 'Ese pedido se canceló.');
  let a;
  if (usuario.rol === 'cliente') {
    if (!['transferencia', 'billetera'].includes(p.medio_pago)) throw new ErrorHttp(403, 'Este pedido se paga al recibirlo.');
    if (p.compra_real == null) throw new ErrorHttp(409, 'Esperá a que el repartidor cargue el ticket: ahí sabés el total final.');
    a = cambiar(p, { pago_estado: 'pendiente' }, { pago_estado: 'informado' }, { actor: 'cliente', estadoEvento: 'pago_informado' });
  } else {
    if (p.pago_estado === 'cobrado') throw new ErrorHttp(409, 'El cobro de este pedido ya estaba registrado.');
    a = cambiar(p, { pago_estado: p.pago_estado }, { pago_estado: 'cobrado' }, { actor: 'operador', estadoEvento: 'pago_cobrado', detalle: usuario.nombre });
  }
  avisarCambio(a);
  return { pedido: armarPedido(a, usuario.rol) };
});

// ---------- Entregas programadas ----------
function presentarProgramacion(g) {
  const items = q(`SELECT gi.producto_id, gi.texto, gi.cantidad, p.nombre, p.presentacion, p.precio_ref, p.emoji
                   FROM programacion_items gi LEFT JOIN productos p ON p.id = gi.producto_id WHERE gi.programacion_id = ?`).all(g.id);
  const proximo = q("SELECT id, fecha_entrega FROM pedidos WHERE programacion_id = ? AND estado = 'programado' ORDER BY fecha_entrega LIMIT 1").get(g.id);
  return {
    id: g.id, frecuencia: g.frecuencia, franja: g.franja, franja_nombre: FRANJAS[g.franja]?.nombre, activa: !!g.activa,
    proxima_fecha: proximo?.fecha_entrega || g.proxima_fecha, proximo_pedido: proximo?.id || null, medio_pago: g.medio_pago,
    items: items.map((i) => ({ texto: i.producto_id ? `${i.nombre} ${i.presentacion}`.trim() : i.texto, cantidad: i.cantidad, emoji: i.emoji || '📝', precio_ref: i.precio_ref })),
    estimado: items.reduce((s, i) => s + (i.precio_ref || 0) * i.cantidad, 0),
  };
}
const programacionPropia = (id, usuario) => {
  const g = q('SELECT * FROM programaciones WHERE id = ? AND cliente_id = ?').get(idDe(id), usuario.id);
  if (!g) throw new ErrorHttp(404, 'No encontramos esa compra programada.');
  return g;
};

ruta('GET', '/api/programaciones', { rol: 'cliente' }, ({ usuario }) => ({
  programaciones: q('SELECT * FROM programaciones WHERE cliente_id = ? ORDER BY activa DESC, id DESC').all(usuario.id).map(presentarProgramacion),
}));

ruta('POST', '/api/programaciones/:id/pausar', { rol: 'cliente' }, ({ params, usuario }) => {
  const g = programacionPropia(params.id, usuario);
  tx(() => {
    q('UPDATE programaciones SET activa = 0 WHERE id = ?').run(g.id);
    for (const p of q("SELECT * FROM pedidos WHERE programacion_id = ? AND estado = 'programado'").all(g.id)) cancelar(p, 'cliente', 'Compra programada en pausa');
  });
  return { programacion: presentarProgramacion(q('SELECT * FROM programaciones WHERE id = ?').get(g.id)) };
});

ruta('POST', '/api/programaciones/:id/reanudar', { rol: 'cliente' }, ({ params, usuario }) => {
  const g = programacionPropia(params.id, usuario);
  // La próxima entrega se corre a la próxima fecha que todavía no pasó.
  let fecha = g.proxima_fecha;
  const manana = sumarDias(diaLocal(), 1);
  while (fecha < manana) fecha = sumarDias(fecha, g.frecuencia === 'semanal' ? 7 : 14);
  q('UPDATE programaciones SET activa = 1, proxima_fecha = ? WHERE id = ?').run(fecha, g.id);
  generarDeProgramacion(q('SELECT * FROM programaciones WHERE id = ?').get(g.id));
  return { programacion: presentarProgramacion(q('SELECT * FROM programaciones WHERE id = ?').get(g.id)) };
});
