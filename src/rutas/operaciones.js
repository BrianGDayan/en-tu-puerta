// Panel de operaciones y administración (los dos socios del organigrama).
// Incluye los indicadores que comparan la operación real con el plan del TP y el simulador del punto de equilibrio.
import { ruta, ErrorHttp } from '../http.js';
import { q, diaLocal, sumarDias } from '../db.js';
import * as v from '../validar.js';
import { ETAPA_ACTUAL } from '../config.js';
import { PLAN, simular, costoVariable, totalCostosFijos } from '../plan.js';
import { armarPedido, asignarManual, crearPedido, pedidoDe, rechazarOferta } from '../pedidos.js';
import { leerItems, leerCuando, leerOpciones } from './cliente.js';

const OP = { rol: 'operador' };
const idDe = (t) => (/^\d{1,12}$/.test(String(t)) ? Number(t) : 0);
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

// ---------- Pedidos ----------
ruta('GET', '/api/op/pedidos', OP, ({ query }) => {
  const filtro = query.get('filtro') || 'activos';
  const hoy = diaLocal();
  const sql = {
    activos: `estado IN ('recibido','asignado','comprando','en_camino') ORDER BY id`,
    programados: `estado = 'programado' ORDER BY fecha_entrega, franja, id LIMIT 60`,
    hoy: `estado IN ('entregado','cancelado') AND dia = ? ORDER BY id DESC LIMIT 60`,
  }[filtro];
  if (!sql) throw new ErrorHttp(400, 'Filtro no válido.');
  const parametros = filtro === 'hoy' ? [hoy] : [];
  const conteo = q(`SELECT estado, COUNT(*) AS n FROM pedidos WHERE estado IN ('recibido','asignado','comprando','en_camino','programado')
                     OR (estado IN ('entregado','cancelado') AND dia = ?) GROUP BY estado`).all(hoy);
  return {
    pedidos: q(`SELECT * FROM pedidos WHERE ${sql}`).all(...parametros).map((p) => armarPedido(p, 'operador')),
    conteo: Object.fromEntries(conteo.map((c) => [c.estado, c.n])),
  };
});

ruta('POST', '/api/pedidos/:id/asignar', OP, ({ params, cuerpo, usuario }) => {
  const p = pedidoDe(idDe(params.id));
  // Si dos operadores miran el mismo pedido y lo reasignan a la vez, gana el primero: el segundo ve que ya cambió.
  if (cuerpo.visto != null && String(cuerpo.visto) !== p.actualizado_en) {
    throw new ErrorHttp(409, 'El pedido cambió mientras lo mirabas. Fijate cómo está ahora.');
  }
  return { pedido: armarPedido(asignarManual(p, idDe(cuerpo.repartidor_id), usuario), 'operador') };
});

ruta('POST', '/api/pedidos/:id/quitar-oferta', OP, ({ params }) => {
  const p = pedidoDe(idDe(params.id));
  if (p.estado !== 'recibido' || !p.repartidor_id) throw new ErrorHttp(409, 'Este pedido no tiene una oferta pendiente.');
  const rep = q('SELECT * FROM usuarios WHERE id = ?').get(p.repartidor_id);
  return { pedido: armarPedido(rechazarOferta(p, rep, 'operador'), 'operador') };
});

// Pedido tomado por WhatsApp o por teléfono (atención personalizada, sobre todo para adultos mayores).
ruta('POST', '/api/op/pedidos', OP, ({ cuerpo }) => {
  const cliente = q("SELECT * FROM usuarios WHERE id = ? AND rol = 'cliente'").get(idDe(cuerpo.cliente_id));
  if (!cliente) throw new ErrorHttp(400, 'Elegí un cliente.', { campo: 'cliente_id' });
  const idem = v.texto(cuerpo.idem, { campo: 'idem', min: 8, max: 64 });
  const { medio, siFalta, nota } = leerOpciones(cuerpo);
  const { pedido } = crearPedido({
    cliente, items: leerItems(cuerpo.items), cuando: leerCuando(cuerpo.cuando), medio, siFalta, nota,
    origen: 'whatsapp', idem: `op-${idem}`, actor: 'operador',
  });
  return { pedido: armarPedido(pedido, 'operador') };
});

ruta('GET', '/api/op/clientes', OP, ({ query }) => {
  const texto = (query.get('q') || '').trim().slice(0, 40);
  const digitos = texto.replace(/\D/g, '');
  const filas = q(`SELECT u.id, u.nombre, u.celular, u.direccion, b.nombre AS barrio, b.etapa,
                     (SELECT COUNT(*) FROM pedidos p WHERE p.cliente_id = u.id AND p.estado = 'entregado') AS pedidos
                   FROM usuarios u LEFT JOIN barrios b ON b.id = u.barrio_id
                   WHERE u.rol = 'cliente' AND (u.nombre LIKE ? ESCAPE '\\' ${digitos.length >= 3 ? 'OR u.celular LIKE ?' : ''})
                   ORDER BY pedidos DESC, u.nombre LIMIT 12`)
    .all(...[`%${texto.replace(/[\\%_]/g, (c) => `\\${c}`)}%`, ...(digitos.length >= 3 ? [`%${digitos}%`] : [])]);
  return { clientes: filas.map((c) => ({ ...c, cubierto: c.etapa <= ETAPA_ACTUAL })) };
});

ruta('POST', '/api/op/interpretar-para/:cliente', OP, ({ params }) => {
  // Las listas guardadas de un cliente, para cargarle el pedido de siempre cuando llama.
  const c = q("SELECT id FROM usuarios WHERE id = ? AND rol = 'cliente'").get(idDe(params.cliente));
  if (!c) throw new ErrorHttp(404, 'No encontramos ese cliente.');
  const listas = q('SELECT * FROM listas WHERE cliente_id = ? ORDER BY COALESCE(usado_en, creado_en) DESC').all(c.id).map((l) => ({
    id: l.id, nombre: l.nombre,
    items: q(`SELECT li.producto_id, li.texto, li.cantidad, p.nombre, p.presentacion, p.precio_ref, p.emoji
              FROM lista_items li LEFT JOIN productos p ON p.id = li.producto_id WHERE li.lista_id = ?`).all(l.id),
  }));
  return { listas };
});

// ---------- Repartidores ----------
ruta('GET', '/api/op/repartidores', OP, () => {
  const mes = `${diaLocal().slice(0, 7)}-01`;
  return {
    repartidores: q(`SELECT u.id, u.nombre, u.celular, u.vehiculo, u.activo, u.disponible, b.nombre AS barrio,
        (SELECT COUNT(*) FROM pedidos p WHERE p.repartidor_id = u.id AND p.estado IN ('asignado','comprando','en_camino')) AS en_curso,
        (SELECT COUNT(*) FROM pedidos p WHERE p.repartidor_id = u.id AND p.estado = 'entregado' AND p.dia >= ?) AS entregas_mes,
        (SELECT COALESCE(SUM(pago_repartidor), 0) FROM pedidos p WHERE p.repartidor_id = u.id AND p.estado = 'entregado' AND p.pago_repartidor_estado = 'pendiente') AS a_pagar
      FROM usuarios u LEFT JOIN barrios b ON b.id = u.barrio_id WHERE u.rol = 'repartidor'
      ORDER BY u.activo, u.disponible DESC, u.nombre`).all(mes),
    pago_por_entrega: PLAN.insumos.repartidor,
  };
});

ruta('POST', '/api/op/repartidores/:id/aprobar', OP, ({ params }) => {
  const r = q("UPDATE usuarios SET activo = 1 WHERE id = ? AND rol = 'repartidor'").run(idDe(params.id));
  if (!r.changes) throw new ErrorHttp(404, 'No encontramos ese repartidor.');
  return { ok: true };
});

ruta('POST', '/api/op/repartidores/:id/pagar', OP, ({ params }) => {
  const r = q(`UPDATE pedidos SET pago_repartidor_estado = 'pagado' WHERE repartidor_id = ? AND estado = 'entregado' AND pago_repartidor_estado = 'pendiente'`).run(idDe(params.id));
  return { pagados: r.changes };
});

// ---------- Comercios adheridos ----------
ruta('GET', '/api/op/comercios', OP, () => {
  const mes = `${diaLocal().slice(0, 7)}-01`;
  return {
    comercios: q(`SELECT c.id, c.nombre, c.rubro, c.direccion, c.telefono, c.comision, c.activo, b.nombre AS barrio,
        (SELECT GROUP_CONCAT(nombre, ', ') FROM barrios x WHERE x.comercio_id = c.id AND x.etapa <= ?) AS atiende,
        (SELECT COUNT(*) FROM pedidos p WHERE p.comercio_id = c.id AND p.estado = 'entregado' AND p.dia >= ?) AS pedidos_mes,
        (SELECT COALESCE(SUM(compra_real), 0) FROM pedidos p WHERE p.comercio_id = c.id AND p.estado = 'entregado' AND p.dia >= ?) AS compras_mes,
        (SELECT COALESCE(SUM(comision_comercio), 0) FROM pedidos p WHERE p.comercio_id = c.id AND p.estado = 'entregado' AND p.dia >= ?) AS comision_mes
      FROM comercios c LEFT JOIN barrios b ON b.id = c.barrio_id ORDER BY c.activo DESC, compras_mes DESC`).all(ETAPA_ACTUAL, mes, mes, mes),
  };
});

// ---------- Indicadores: la operación comparada con el plan ----------
function resumenDelMes(mes) {
  const filas = q(`SELECT compra_real, envio, cargo_servicio, comision_comercio FROM pedidos
                   WHERE estado = 'entregado' AND substr(dia, 1, 7) = ?`).all(mes);
  const n = filas.length;
  const suma = (k) => filas.reduce((s, f) => s + (f[k] || 0), 0);
  const envio = suma('envio'), cargo = suma('cargo_servicio'), comision = suma('comision_comercio'), compras = suma('compra_real');
  const variables = filas.reduce((s, f) => s + costoVariable(f.compra_real || 0), 0);
  const ingresos = envio + cargo + comision;
  return { mes, pedidos: n, compras, envio, cargo, comision, ingresos, variables, margen: ingresos - variables, fijos: totalCostosFijos() };
}

ruta('GET', '/api/op/indicadores', OP, () => {
  const hoy = diaLocal();
  const mes = hoy.slice(0, 7);
  const [anio, numMes] = mes.split('-').map(Number);
  const diasMes = new Date(Date.UTC(anio, numMes, 0)).getUTCDate();
  const diaDelMes = Number(hoy.slice(8, 10));
  const actual = resumenDelMes(mes);
  // Proyección del mes: el ritmo de los días que ya pasaron, llevado a todo el mes.
  const proyeccion = Math.round((actual.pedidos / diaDelMes) * diasMes);
  const ticket = actual.pedidos ? Math.round(actual.compras / actual.pedidos) : PLAN.ticketPromedio;
  const margenPorPedido = actual.pedidos ? Math.round(actual.margen / actual.pedidos) : simular().margen;
  const ingresoPorPedido = actual.pedidos ? Math.round(actual.ingresos / actual.pedidos) : simular().ingreso;
  const fijos = totalCostosFijos();
  const etapa = PLAN.etapas[ETAPA_ACTUAL - 1];

  // Desde el lanzamiento, hasta seis meses (el actual, proyectado).
  const primero = q("SELECT MIN(dia) AS d FROM pedidos WHERE estado = 'entregado'").get().d || hoy;
  const mesesDesde = Math.min(5, (anio - Number(primero.slice(0, 4))) * 12 + numMes - Number(primero.slice(5, 7)));
  const serie = [];
  for (let i = mesesDesde; i >= 0; i--) {
    const d = new Date(Date.UTC(anio, numMes - 1 - i, 1));
    const m = d.toISOString().slice(0, 7);
    const r = resumenDelMes(m);
    const esActual = m === mes;
    const pedidos = esActual ? proyeccion : r.pedidos;
    const margen = esActual && r.pedidos ? Math.round((r.margen / r.pedidos) * proyeccion) : r.margen;
    serie.push({ mes: m, nombre: MESES[d.getUTCMonth()], pedidos, real: r.pedidos, resultado: margen - fijos, proyectado: esActual });
  }

  // Automatización (Dilema A): pedidos que el sistema asignó solo, sin que nadie los repartiera a mano.
  const auto = q(`SELECT COUNT(DISTINCT p.id) AS n FROM pedidos p JOIN pedido_eventos e ON e.pedido_id = p.id
                  WHERE e.estado = 'oferta' AND e.actor = 'sistema' AND p.estado = 'entregado' AND substr(p.dia, 1, 7) = ?`).get(mes).n;
  const demora = q(`SELECT AVG((julianday(entregado_en) - julianday(creado_en)) * 1440) AS m FROM pedidos
                    WHERE estado = 'entregado' AND fecha_entrega IS NULL AND substr(dia, 1, 7) = ?`).get(mes).m;

  const hoyConteo = Object.fromEntries(q(`SELECT estado, COUNT(*) AS n FROM pedidos WHERE dia = ? OR estado IN ('recibido','asignado','comprando','en_camino') GROUP BY estado`).all(hoy).map((c) => [c.estado, c.n]));
  const espera = q(`SELECT b.nombre AS barrio, b.etapa, COUNT(*) AS clientes FROM usuarios u JOIN barrios b ON b.id = u.barrio_id
                    WHERE u.rol = 'cliente' AND b.etapa > ? GROUP BY b.id ORDER BY clientes DESC LIMIT 8`).all(ETAPA_ACTUAL);
  const origen = Object.fromEntries(q(`SELECT origen, COUNT(*) AS n FROM pedidos WHERE estado = 'entregado' AND substr(dia, 1, 7) = ? GROUP BY origen`).all(mes).map((o) => [o.origen, o.n]));
  const medios = Object.fromEntries(q(`SELECT medio_pago, COUNT(*) AS n FROM pedidos WHERE estado = 'entregado' AND substr(dia, 1, 7) = ? GROUP BY medio_pago`).all(mes).map((o) => [o.medio_pago, o.n]));

  return {
    mes: { clave: mes, nombre: MESES[numMes - 1], dia: diaDelMes, dias: diasMes },
    real: { ...actual, proyeccion, ticket, margen_por_pedido: margenPorPedido, ingreso_por_pedido: ingresoPorPedido },
    plan: {
      equilibrio: simular().equilibrio, margen: simular().margen, ingreso: simular().ingreso, variable: simular().variable,
      ticket: PLAN.ticketPromedio, fijos, capacidad: PLAN.capacidadEfectiva, inversion: PLAN.inversionInicial,
    },
    equilibrio_con_ticket_real: margenPorPedido > 0 ? Math.ceil(fijos / margenPorPedido) : null,
    resultado_proyectado: Math.round(margenPorPedido * proyeccion - fijos),
    etapa: { ...etapa, actual: ETAPA_ACTUAL, cuota: proyeccion / etapa.demanda },
    serie,
    automatizacion: { asignados_por_el_sistema: auto, minutos_promedio: demora ? Math.round(demora) : null },
    hoy: hoyConteo,
    clientes: {
      activos: q(`SELECT COUNT(DISTINCT cliente_id) AS n FROM pedidos WHERE estado = 'entregado' AND dia >= ?`).get(sumarDias(hoy, -60)).n,
      programaciones: q('SELECT COUNT(*) AS n FROM programaciones WHERE activa = 1').get().n,
      lista_espera: espera,
    },
    origen, medios,
  };
});

ruta('GET', '/api/op/simular', OP, ({ query }) => {
  const ticket = v.entero(query.get('ticket') ?? PLAN.ticketPromedio, { campo: 'ticket', nombre: 'el ticket', min: 1000, max: 500000 });
  const pedidos = v.entero(query.get('pedidos') ?? 1332, { campo: 'pedidos', nombre: 'los pedidos', min: 0, max: 50000 });
  return {
    resultado: simular({ ticket, pedidos, conComision: query.get('comision') !== '0', contratados: query.get('contratados') === '1' }),
    plan: { costosFijos: PLAN.costosFijos, insumos: PLAN.insumos, capacidad: PLAN.capacidadEfectiva, etapas: PLAN.etapas, envio: PLAN.envio, cargo: PLAN.cargoServicio, comision: PLAN.comisionComercio },
  };
});
