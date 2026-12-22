// Lógica de los pedidos: creación, cobro, asignación automática al repartidor, estados y entregas programadas.
// Sigue el proceso del servicio del TP (Actividad 4):
//   1. El cliente arma el pedido (lista y horario)   2. El sistema lo confirma y lo asigna a un repartidor
//   3. El repartidor compra en el comercio adherido  4. El cliente paga
//   5. El repartidor entrega                         6. El sistema registra cobro, comisión y pago al repartidor
import { q, tx, ahora, diaLocal, sumarDias } from './db.js';
import { ErrorHttp } from './http.js';
import { avisar } from './eventos.js';
import { LIMITES, ETAPA_ACTUAL, ALIAS_COBRO } from './config.js';
import { PLAN, cobroDelPedido } from './plan.js';

export const ACTIVOS = ['recibido', 'asignado', 'comprando', 'en_camino'];
export const FRANJAS = {
  manana: { nombre: 'De 9 a 12', inicio: 9 },
  tarde: { nombre: 'De 16 a 20', inicio: 16 },
};
export const MEDIOS = {
  efectivo: 'Efectivo al recibir',
  tarjeta: 'Tarjeta al recibir (el repartidor lleva posnet)',
  transferencia: 'Transferencia',
  billetera: 'Billetera virtual',
};
export const SI_FALTA = {
  llamar: 'Que me llamen para preguntar',
  reemplazar: 'Que lo reemplacen por uno parecido',
  no_traer: 'Que no lo traigan',
};

const horaLocal = () => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Argentina/Buenos_Aires', hour: 'numeric', hour12: false }).format(new Date()));

// ---------- Avisos en vivo ----------
const operadores = () => q("SELECT id FROM usuarios WHERE rol = 'operador'").all().map((u) => u.id);
export function avisarCambio(p, extra = {}) {
  const ids = [p.cliente_id, ...operadores()];
  if (p.repartidor_id) ids.push(p.repartidor_id);
  if (extra.repartidorAnterior) ids.push(extra.repartidorAnterior);
  delete extra.repartidorAnterior;
  avisar(ids, 'pedido', { id: p.id, estado: p.estado, repartidor_id: p.repartidor_id, ...extra });
}

function evento(pedidoId, estado, actor, detalle = '') {
  q('INSERT INTO pedido_eventos (pedido_id, estado, actor, detalle, creado_en) VALUES (?, ?, ?, ?, ?)').run(pedidoId, estado, actor, detalle, ahora());
}

// ---------- Vista de un pedido según quién mira ----------
export function armarPedido(p, vista) {
  const comercio = q('SELECT c.id, c.nombre, c.direccion, c.telefono, b.nombre AS barrio FROM comercios c LEFT JOIN barrios b ON b.id = c.barrio_id WHERE c.id = ?').get(p.comercio_id);
  const items = q('SELECT id, producto_id, texto, emoji, cantidad, precio_ref, estado, nota FROM pedido_items WHERE pedido_id = ? ORDER BY id').all(p.id);
  const rep = p.repartidor_id ? q('SELECT id, nombre, celular, vehiculo FROM usuarios WHERE id = ?').get(p.repartidor_id) : null;
  const aceptado = rep && p.estado !== 'recibido';
  const dato = {
    id: p.id, estado: p.estado, origen: p.origen, programacion_id: p.programacion_id,
    fecha_entrega: p.fecha_entrega, franja: p.franja, franja_nombre: p.franja ? FRANJAS[p.franja]?.nombre : null,
    barrio: q('SELECT nombre FROM barrios WHERE id = ?').get(p.barrio_id)?.nombre,
    direccion: p.direccion, referencia: p.referencia, nota: p.nota, si_falta: p.si_falta,
    compra_estimada: p.compra_estimada, compra_real: p.compra_real, envio: p.envio, cargo_servicio: p.cargo_servicio,
    total: p.total, medio_pago: p.medio_pago, pago_estado: p.pago_estado, motivo: p.motivo,
    sin_precio: items.filter((i) => i.precio_ref == null).length,
    items, comprados: items.filter((i) => i.estado !== 'pendiente').length,
    comercio, creado_en: p.creado_en, actualizado_en: p.actualizado_en, entregado_en: p.entregado_en,
    repartidor: aceptado ? { nombre: rep.nombre, celular: rep.celular, vehiculo: rep.vehiculo } : null,
    eventos: q('SELECT estado, actor, detalle, creado_en FROM pedido_eventos WHERE pedido_id = ? ORDER BY id').all(p.id),
  };
  // El alias se muestra solo cuando hay que transferir y ya se sabe el total final.
  if (['transferencia', 'billetera'].includes(p.medio_pago) && p.compra_real != null) dato.alias_cobro = ALIAS_COBRO;

  if (vista === 'repartidor' || vista === 'operador') {
    const c = q('SELECT nombre, celular FROM usuarios WHERE id = ?').get(p.cliente_id);
    dato.cliente = { nombre: c.nombre, celular: c.celular };
    dato.pago_repartidor = p.pago_repartidor;
    dato.pago_repartidor_estado = p.pago_repartidor_estado;
    dato.oferta = p.estado === 'recibido' && !!p.repartidor_id;
  }
  if (vista === 'repartidor' && ['entregado', 'cancelado'].includes(p.estado)) {
    // Terminado el pedido, quien repartió deja de ver los datos personales del cliente.
    dato.cliente = { nombre: dato.cliente.nombre.split(' ')[0], celular: '' };
    dato.direccion = '';
    dato.referencia = '';
  }
  if (vista === 'operador') {
    dato.comision_comercio = p.comision_comercio;
    dato.rechazos = p.rechazado_por.split(',').filter(Boolean).length;
    dato.repartidor_asignado = rep ? { id: rep.id, nombre: rep.nombre, celular: rep.celular, acepto: aceptado } : null;
    dato.cliente_id = p.cliente_id;
  }
  return dato;
}

// ---------- Crear un pedido ----------
/**
 * items: [{ producto_id, cantidad } | { texto, cantidad }]
 * cuando: { tipo: 'ya' } | { tipo: 'dia', fecha, franja }
 */
export function crearPedido({ cliente, items, cuando, medio, siFalta, nota, origen = 'app', idem, programacionId = null, actor = 'cliente' }) {
  const repetido = q('SELECT * FROM pedidos WHERE cliente_id = ? AND idem = ?').get(cliente.id, idem);
  if (repetido) return { pedido: repetido, repetido: true };

  const barrio = q('SELECT * FROM barrios WHERE id = ?').get(cliente.barrio_id);
  if (!barrio || barrio.etapa > ETAPA_ACTUAL) {
    throw new ErrorHttp(409, `Todavía no llegamos a ${barrio?.nombre || 'tu barrio'}. Estamos creciendo por etapas y te avisamos cuando lleguemos.`);
  }
  const comercio = (barrio.comercio_id && q('SELECT * FROM comercios WHERE id = ? AND activo = 1').get(barrio.comercio_id))
    || q('SELECT * FROM comercios WHERE activo = 1 ORDER BY id LIMIT 1').get();
  if (!comercio) throw new ErrorHttp(409, 'No hay comercios adheridos disponibles en este momento.');

  if (origen !== 'programado') {
    const activos = q(`SELECT COUNT(*) AS n FROM pedidos WHERE cliente_id = ? AND estado IN ('programado','recibido','asignado','comprando','en_camino')`).get(cliente.id).n;
    if (activos >= LIMITES.pedidosActivosPorCliente + 2) throw new ErrorHttp(429, 'Ya tenés varios pedidos en curso o programados. Esperá a recibirlos para hacer otro.');
  }

  // Los precios salen del catálogo, nunca de lo que manda el navegador.
  const renglones = items.map((it) => {
    if (it.producto_id) {
      const pr = q('SELECT * FROM productos WHERE id = ? AND activo = 1').get(it.producto_id);
      if (!pr) throw new ErrorHttp(409, 'Uno de los productos ya no está en el catálogo. Revisá tu pedido.', { producto_id: it.producto_id });
      return { producto_id: pr.id, texto: `${pr.nombre}${pr.presentacion ? ` ${pr.presentacion}` : ''}`, emoji: pr.emoji, cantidad: it.cantidad, precio_ref: pr.precio_ref };
    }
    return { producto_id: null, texto: it.texto, emoji: '📝', cantidad: it.cantidad, precio_ref: null };
  });
  const compra = renglones.reduce((s, r) => s + (r.precio_ref || 0) * r.cantidad, 0);
  const cobro = cobroDelPedido(compra);
  const t = ahora();
  let estado = 'recibido', fecha = null, franja = null, dia = diaLocal();
  if (cuando.tipo === 'dia') {
    fecha = cuando.fecha;
    franja = cuando.franja;
    dia = fecha;
    estado = 'programado';
  }

  const pedido = tx(() => {
    const r = q(`INSERT INTO pedidos (cliente_id, comercio_id, estado, origen, programacion_id, barrio_id, direccion, referencia, nota, si_falta,
                   fecha_entrega, franja, compra_estimada, envio, cargo_servicio, total, medio_pago, idem, dia, creado_en, actualizado_en)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(cliente.id, comercio.id, estado, origen, programacionId, barrio.id, cliente.direccion, cliente.referencia, nota, siFalta,
        fecha, franja, compra, cobro.envio, cobro.cargo, cobro.totalCliente, medio, idem, dia, t, t);
    const id = Number(r.lastInsertRowid);
    for (const it of renglones) {
      q('INSERT INTO pedido_items (pedido_id, producto_id, texto, emoji, cantidad, precio_ref) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, it.producto_id, it.texto, it.emoji, it.cantidad, it.precio_ref);
    }
    evento(id, estado, actor, origen === 'whatsapp' ? 'Cargado por operaciones (WhatsApp o teléfono)' : '');
    return q('SELECT * FROM pedidos WHERE id = ?').get(id);
  });
  avisarCambio(pedido, { nuevo: true });
  if (pedido.estado === 'recibido') asignarAutomaticamente(pedido.id);
  return { pedido: q('SELECT * FROM pedidos WHERE id = ?').get(pedido.id) };
}

// ---------- Asignación automática ----------
/**
 * Ofrece el pedido al repartidor disponible con menos trabajo en curso.
 * Es lo que en el Dilema A reemplaza al operador que asigna a mano por WhatsApp.
 */
export function asignarAutomaticamente(pedidoId) {
  const resultado = tx(() => {
    const p = q('SELECT * FROM pedidos WHERE id = ?').get(pedidoId);
    if (!p || p.estado !== 'recibido' || p.repartidor_id) return null;
    const buscar = (excluidos) => q(`
      SELECT u.id,
        (SELECT COUNT(*) FROM pedidos x WHERE x.repartidor_id = u.id AND x.estado IN ('recibido','asignado','comprando','en_camino')) AS carga,
        (SELECT COUNT(*) FROM pedidos x WHERE x.repartidor_id = u.id AND x.estado = 'entregado' AND x.dia = ?) AS hoy
      FROM usuarios u
      WHERE u.rol = 'repartidor' AND u.activo = 1 AND u.disponible = 1 AND instr(?, ',' || u.id || ',') = 0
      ORDER BY carga, hoy, u.id`).all(diaLocal(), excluidos).filter((c) => c.carga < LIMITES.pedidosPorRepartidor);
    let candidatos = buscar(p.rechazado_por);
    if (!candidatos.length && p.rechazado_por !== ',') {
      // Si ya lo rechazaron todos los disponibles, se vuelve a empezar la ronda.
      q("UPDATE pedidos SET rechazado_por = ',' WHERE id = ?").run(p.id);
      candidatos = buscar(',');
    }
    if (!candidatos.length) return null;
    const elegido = candidatos[0].id;
    const r = q('UPDATE pedidos SET repartidor_id = ?, oferta_en = ?, actualizado_en = ? WHERE id = ? AND estado = ? AND repartidor_id IS NULL')
      .run(elegido, ahora(), ahora(), p.id, 'recibido');
    if (!r.changes) return null;
    evento(p.id, 'oferta', 'sistema', `Ofrecido a ${q('SELECT nombre FROM usuarios WHERE id = ?').get(elegido).nombre}`);
    return q('SELECT * FROM pedidos WHERE id = ?').get(p.id);
  });
  if (resultado) avisarCambio(resultado, { oferta: true });
  return resultado;
}

// ---------- Cambios de estado ----------
export function pedidoDe(id) {
  const p = q('SELECT * FROM pedidos WHERE id = ?').get(id);
  if (!p) throw new ErrorHttp(404, 'No encontramos ese pedido.');
  return p;
}

/** Aplica un cambio solo si el pedido sigue como lo vio quien tocó el botón (control optimista). */
export function cambiar(p, desde, cambios, { actor, detalle = '', estadoEvento } = {}) {
  const t = ahora();
  const cols = Object.keys(cambios);
  const actualizado = tx(() => {
    const cond = Object.entries(desde).map(([k]) => `${k} ${desde[k] === null ? 'IS NULL' : '= ?'}`).join(' AND ');
    const r = q(`UPDATE pedidos SET ${cols.map((c) => `${c} = ?`).join(', ')}, actualizado_en = ? WHERE id = ? AND ${cond}`)
      .run(...cols.map((c) => cambios[c]), t, p.id, ...Object.values(desde).filter((v) => v !== null));
    if (!r.changes) throw new ErrorHttp(409, 'El pedido ya cambió. Mirá cómo está ahora.');
    if (estadoEvento || cambios.estado) evento(p.id, estadoEvento || cambios.estado, actor, detalle);
    return q('SELECT * FROM pedidos WHERE id = ?').get(p.id);
  });
  return actualizado;
}

export function aceptarOferta(p, repartidor) {
  if (p.estado !== 'recibido' || p.repartidor_id !== repartidor.id) throw new ErrorHttp(409, 'Este pedido ya no está disponible para vos.');
  const a = cambiar(p, { estado: 'recibido', repartidor_id: repartidor.id }, { estado: 'asignado', oferta_en: null }, { actor: 'repartidor', detalle: repartidor.nombre });
  avisarCambio(a);
  return a;
}

export function rechazarOferta(p, repartidor, actor = 'repartidor') {
  if (p.estado !== 'recibido' || p.repartidor_id !== repartidor.id) throw new ErrorHttp(409, 'Este pedido ya no está disponible para vos.');
  const a = cambiar(p, { estado: 'recibido', repartidor_id: repartidor.id },
    { repartidor_id: null, oferta_en: null, rechazado_por: `${p.rechazado_por}${repartidor.id},` },
    { actor, estadoEvento: 'oferta_rechazada', detalle: repartidor.nombre });
  avisarCambio(a, { repartidorAnterior: repartidor.id });
  asignarAutomaticamente(p.id);
  return q('SELECT * FROM pedidos WHERE id = ?').get(p.id);
}

/** Operaciones asigna a mano (por ejemplo, a un repartidor de confianza para un cliente mayor). */
export function asignarManual(p, repartidorId, operador) {
  if (!['recibido', 'asignado'].includes(p.estado)) throw new ErrorHttp(409, 'Este pedido ya está en compra o en camino: no se puede reasignar.');
  const rep = q("SELECT * FROM usuarios WHERE id = ? AND rol = 'repartidor' AND activo = 1").get(repartidorId);
  if (!rep) throw new ErrorHttp(400, 'Elegí un repartidor activo.');
  const anterior = p.repartidor_id;
  const a = cambiar(p, { estado: p.estado, repartidor_id: p.repartidor_id }, { estado: 'recibido', repartidor_id: rep.id, oferta_en: ahora() },
    { actor: 'operador', estadoEvento: 'oferta', detalle: `${operador.nombre} se lo ofreció a ${rep.nombre}` });
  avisarCambio(a, { oferta: true, repartidorAnterior: anterior });
  return a;
}

export function empezarCompra(p, repartidor) {
  if (p.repartidor_id !== repartidor.id) throw new ErrorHttp(404, 'No encontramos ese pedido.');
  const a = cambiar(p, { estado: 'asignado', repartidor_id: repartidor.id }, { estado: 'comprando' }, { actor: 'repartidor', detalle: q('SELECT nombre FROM comercios WHERE id = ?').get(p.comercio_id).nombre });
  avisarCambio(a);
  return a;
}

export function marcarItem(p, repartidor, itemId, estadoItem, nota) {
  if (p.repartidor_id !== repartidor.id) throw new ErrorHttp(404, 'No encontramos ese pedido.');
  if (p.estado !== 'comprando') throw new ErrorHttp(409, 'Primero tocá "Llegué al comercio".');
  const r = q('UPDATE pedido_items SET estado = ?, nota = ? WHERE id = ? AND pedido_id = ?').run(estadoItem, nota, itemId, p.id);
  if (!r.changes) throw new ErrorHttp(404, 'No encontramos ese producto en el pedido.');
  q('UPDATE pedidos SET actualizado_en = ? WHERE id = ?').run(ahora(), p.id);
  const a = q('SELECT * FROM pedidos WHERE id = ?').get(p.id);
  avisarCambio(a, { progreso: true });
  return a;
}

/** El repartidor carga el total del ticket: se recalculan cargo, comisión y total final. */
export function cerrarCompra(p, repartidor, ticket) {
  if (p.repartidor_id !== repartidor.id) throw new ErrorHttp(404, 'No encontramos ese pedido.');
  const pendientes = q("SELECT COUNT(*) AS n FROM pedido_items WHERE pedido_id = ? AND estado = 'pendiente'").get(p.id).n;
  if (pendientes) throw new ErrorHttp(409, `Te ${pendientes === 1 ? 'falta marcar 1 producto' : `faltan marcar ${pendientes} productos`} de la lista.`);
  const c = cobroDelPedido(ticket);
  const a = cambiar(p, { estado: 'comprando', repartidor_id: repartidor.id },
    { estado: 'en_camino', compra_real: c.compra, cargo_servicio: c.cargo, comision_comercio: c.comision, total: c.totalCliente },
    { actor: 'repartidor', detalle: `Ticket del comercio: $${c.compra}` });
  avisarCambio(a);
  return a;
}

export function entregar(p, repartidor, { cobrado }) {
  if (p.repartidor_id !== repartidor.id) throw new ErrorHttp(404, 'No encontramos ese pedido.');
  const presencial = ['efectivo', 'tarjeta'].includes(p.medio_pago);
  if (presencial && !cobrado) throw new ErrorHttp(400, `Confirmá que cobraste ${p.medio_pago === 'efectivo' ? 'en efectivo' : 'con tarjeta'} antes de cerrar la entrega.`);
  const cambios = { estado: 'entregado', entregado_en: ahora(), pago_repartidor: PLAN.insumos.repartidor, dia: diaLocal() };
  if (presencial) cambios.pago_estado = 'cobrado';
  const a = cambiar(p, { estado: 'en_camino', repartidor_id: repartidor.id }, cambios, { actor: 'repartidor' });
  avisarCambio(a);
  return a;
}

export function cancelar(p, actor, motivo) {
  const permitidos = actor === 'cliente' ? ['programado', 'recibido', 'asignado'] : ['programado', 'recibido', 'asignado', 'comprando'];
  if (!permitidos.includes(p.estado)) {
    throw new ErrorHttp(409, actor === 'cliente' ? 'El repartidor ya está comprando tu pedido. Para cambiarlo, llamá a atención al cliente.' : 'Este pedido ya no se puede cancelar.');
  }
  const a = cambiar(p, { estado: p.estado }, { estado: 'cancelado', motivo, oferta_en: null }, { actor, detalle: motivo });
  avisarCambio(a, { repartidorAnterior: p.repartidor_id });
  return a;
}

// ---------- Entregas programadas ----------
export function proximaFecha(fecha, frecuencia) {
  return sumarDias(fecha, frecuencia === 'semanal' ? 7 : 14);
}

/** Crea el próximo pedido programado de una programación que se repite. */
export function generarDeProgramacion(prog) {
  if (!prog.activa) return null;
  const ya = q("SELECT id FROM pedidos WHERE programacion_id = ? AND estado = 'programado'").get(prog.id);
  if (ya) return null;
  const cliente = q('SELECT * FROM usuarios WHERE id = ?').get(prog.cliente_id);
  const items = q('SELECT producto_id, texto, cantidad FROM programacion_items WHERE programacion_id = ?').all(prog.id)
    .map((i) => (i.producto_id ? { producto_id: i.producto_id, cantidad: i.cantidad } : { texto: i.texto, cantidad: i.cantidad }));
  return crearPedido({
    cliente, items, cuando: { tipo: 'dia', fecha: prog.proxima_fecha, franja: prog.franja },
    medio: prog.medio_pago, siFalta: prog.si_falta, nota: prog.nota, origen: 'programado',
    idem: `prog-${prog.id}-${prog.proxima_fecha}`, programacionId: prog.id, actor: 'sistema',
  }).pedido;
}

/** Pasa a "recibido" los pedidos programados cuando falta poco para su franja, y genera el siguiente. */
export function liberarProgramados() {
  const hoy = diaLocal();
  const h = horaLocal();
  const listos = q("SELECT * FROM pedidos WHERE estado = 'programado' AND fecha_entrega <= ?").all(hoy)
    .filter((p) => p.fecha_entrega < hoy || h >= (FRANJAS[p.franja]?.inicio ?? 9) - 2);
  for (const p of listos) {
    try {
      const a = cambiar(p, { estado: 'programado' }, { estado: 'recibido' }, { actor: 'sistema', detalle: 'Entrega programada: se empieza a preparar' });
      avisarCambio(a);
      if (p.programacion_id) {
        const prog = q('SELECT * FROM programaciones WHERE id = ?').get(p.programacion_id);
        if (prog?.activa && prog.proxima_fecha <= p.fecha_entrega) {
          q('UPDATE programaciones SET proxima_fecha = ? WHERE id = ?').run(proximaFecha(p.fecha_entrega, prog.frecuencia), prog.id);
          generarDeProgramacion(q('SELECT * FROM programaciones WHERE id = ?').get(prog.id));
        }
      }
      asignarAutomaticamente(p.id);
    } catch (e) {
      if (!(e instanceof ErrorHttp)) console.error('[programados]', e);
    }
  }
}

/** Repasa los pedidos que esperan repartidor y las ofertas que nadie respondió. */
export function repasarAsignaciones() {
  const limite = new Date(Date.now() - LIMITES.minutosParaAceptar * 60000).toISOString();
  for (const p of q("SELECT * FROM pedidos WHERE estado = 'recibido' AND repartidor_id IS NOT NULL AND oferta_en < ?").all(limite)) {
    try {
      const a = cambiar(p, { estado: 'recibido', repartidor_id: p.repartidor_id },
        { repartidor_id: null, oferta_en: null, rechazado_por: `${p.rechazado_por}${p.repartidor_id},` },
        { actor: 'sistema', estadoEvento: 'oferta_vencida', detalle: 'No respondió a tiempo' });
      avisarCambio(a, { repartidorAnterior: p.repartidor_id });
    } catch { /* otro proceso ya lo tomó */ }
  }
  for (const { id } of q("SELECT id FROM pedidos WHERE estado = 'recibido' AND repartidor_id IS NULL ORDER BY id").all()) {
    asignarAutomaticamente(id);
  }
}

// En Vercel no hay un servidor siempre prendido: las mismas tareas corren al llegar cada pedido, como mucho cada 15 segundos.
let ultimaRevision = 0;
export function tareasSiCorresponde() {
  const ahora = Date.now();
  if (ahora - ultimaRevision < 15000) return;
  ultimaRevision = ahora;
  try {
    liberarProgramados();
    repasarAsignaciones();
  } catch (e) {
    console.error('[tareas]', e);
  }
}

export function iniciarTareas() {
  const correr = () => {
    try {
      liberarProgramados();
      repasarAsignaciones();
    } catch (e) {
      console.error('[tareas]', e);
    }
  };
  correr();
  setInterval(correr, 15000).unref();
}
