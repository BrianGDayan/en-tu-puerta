// Lo que usa el repartidor independiente: disponibilidad, pedidos ofrecidos, lista de compras y ganancias.
import { ruta, ErrorHttp } from '../http.js';
import { q, diaLocal, sumarDias } from '../db.js';
import * as v from '../validar.js';
import { pedidoVisible } from './cliente.js';
import {
  armarPedido, aceptarOferta, rechazarOferta, empezarCompra, marcarItem, cerrarCompra, entregar, repasarAsignaciones,
} from '../pedidos.js';

const idDe = (t) => (/^\d{1,12}$/.test(String(t)) ? Number(t) : 0);

function ganancias(repartidorId) {
  const hoy = diaLocal();
  const sumar = (desde) => q(`SELECT COUNT(*) AS entregas, COALESCE(SUM(pago_repartidor), 0) AS monto FROM pedidos
                              WHERE repartidor_id = ? AND estado = 'entregado' AND dia >= ?`).get(repartidorId, desde);
  return {
    hoy: sumar(hoy),
    semana: sumar(sumarDias(hoy, -6)),
    mes: sumar(`${hoy.slice(0, 7)}-01`),
    a_cobrar: q(`SELECT COUNT(*) AS entregas, COALESCE(SUM(pago_repartidor), 0) AS monto FROM pedidos
                 WHERE repartidor_id = ? AND estado = 'entregado' AND pago_repartidor_estado = 'pendiente'`).get(repartidorId),
    por_dia: q(`SELECT dia, COUNT(*) AS entregas, SUM(pago_repartidor) AS monto FROM pedidos
                WHERE repartidor_id = ? AND estado = 'entregado' AND dia >= ? GROUP BY dia ORDER BY dia DESC`).all(repartidorId, sumarDias(hoy, -6)),
  };
}

ruta('GET', '/api/repartidor', { rol: 'repartidor' }, ({ usuario }) => {
  const u = q('SELECT activo, disponible FROM usuarios WHERE id = ?').get(usuario.id);
  return {
    activo: !!u.activo,
    disponible: !!u.disponible,
    pedidos: q(`SELECT * FROM pedidos WHERE repartidor_id = ? AND estado IN ('recibido','asignado','comprando','en_camino')
                ORDER BY CASE estado WHEN 'recibido' THEN 0 ELSE 1 END, id`).all(usuario.id).map((p) => armarPedido(p, 'repartidor')),
    ganancias: ganancias(usuario.id),
  };
});

ruta('GET', '/api/repartidor/historial', { rol: 'repartidor' }, ({ usuario }) => ({
  pedidos: q(`SELECT * FROM pedidos WHERE repartidor_id = ? AND estado IN ('entregado','cancelado') ORDER BY id DESC LIMIT 30`)
    .all(usuario.id).map((p) => armarPedido(p, 'repartidor')),
  ganancias: ganancias(usuario.id),
}));

ruta('POST', '/api/repartidor/disponible', { rol: 'repartidor' }, ({ cuerpo, usuario }) => {
  if (!usuario.activo) throw new ErrorHttp(403, 'Tu cuenta todavía no fue aprobada por operaciones.');
  const disponible = v.si(cuerpo.disponible) ? 1 : 0;
  q('UPDATE usuarios SET disponible = ? WHERE id = ?').run(disponible, usuario.id);
  if (disponible) repasarAsignaciones();
  return { disponible: !!disponible };
});

const delRepartidor = (params, usuario) => pedidoVisible(params.id, usuario);

ruta('POST', '/api/pedidos/:id/aceptar', { rol: 'repartidor' }, ({ params, usuario }) => ({
  pedido: armarPedido(aceptarOferta(delRepartidor(params, usuario), usuario), 'repartidor'),
}));

ruta('POST', '/api/pedidos/:id/rechazar', { rol: 'repartidor' }, ({ params, usuario }) => {
  rechazarOferta(delRepartidor(params, usuario), usuario);
  return { ok: true };
});

ruta('POST', '/api/pedidos/:id/empezar', { rol: 'repartidor' }, ({ params, usuario }) => ({
  pedido: armarPedido(empezarCompra(delRepartidor(params, usuario), usuario), 'repartidor'),
}));

ruta('POST', '/api/pedidos/:id/items/:item', { rol: 'repartidor' }, ({ params, cuerpo, usuario }) => {
  const estado = v.uno(cuerpo.estado, ['pendiente', 'comprado', 'falta', 'reemplazo'], { campo: 'estado' });
  const nota = v.texto(cuerpo.nota, { campo: 'nota', nombre: 'la aclaración', max: 80 });
  if (estado === 'reemplazo' && nota.length < 2) throw new ErrorHttp(400, 'Escribí por qué producto lo reemplazaste.', { campo: 'nota' });
  return { pedido: armarPedido(marcarItem(delRepartidor(params, usuario), usuario, idDe(params.item), estado, nota), 'repartidor') };
});

ruta('POST', '/api/pedidos/:id/ticket', { rol: 'repartidor' }, ({ params, cuerpo, usuario }) => {
  const total = v.entero(cuerpo.total, { campo: 'total', nombre: 'el total del ticket', min: 100, max: 5000000 });
  return { pedido: armarPedido(cerrarCompra(delRepartidor(params, usuario), usuario, total), 'repartidor') };
});

ruta('POST', '/api/pedidos/:id/entregar', { rol: 'repartidor' }, ({ params, cuerpo, usuario }) => ({
  pedido: armarPedido(entregar(delRepartidor(params, usuario), usuario, { cobrado: v.si(cuerpo.cobrado) }), 'repartidor'),
}));
