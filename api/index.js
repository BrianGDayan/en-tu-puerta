// Entrada para Vercel: todas las direcciones /api/... llegan acá. Los archivos de public los sirve Vercel.
import { atender } from '../src/http.js';
import { preparar } from '../src/app.js';
import { tareasSiCorresponde } from '../src/pedidos.js';
import { HAY_BASE_COMPARTIDA, arrancar, traer, subir, cambiosTotales } from '../src/compartida.js';

const listo = preparar().then(() => (HAY_BASE_COMPARTIDA ? arrancar() : null));

// Un pedido a la vez por copia del servidor: traer → atender → subir, sin mezclarse.
let cola = Promise.resolve();
function enOrden(trabajo) {
  const r = cola.then(trabajo, trabajo);
  cola = r.catch(() => {});
  return r;
}

const terminado = (res) => new Promise((ok) => {
  if (res.writableFinished) return ok();
  res.once('finish', ok);
  res.once('close', ok);
});

export default async function manejar(req, res) {
  await listo;
  if (!HAY_BASE_COMPARTIDA) {
    tareasSiCorresponde();
    atender(req, res);
    return;
  }
  // Los avisos en vivo quedan abiertos: se ponen al día y no bloquean a los demás.
  if (req.url.startsWith('/api/avisos')) {
    await enOrden(() => traer().catch((e) => console.error('[traer]', e)));
    atender(req, res);
    return;
  }
  await enOrden(async () => {
    try { await traer(); } catch (e) { console.error('[traer]', e); }
    const antes = cambiosTotales();
    // La respuesta sale recién cuando la base compartida ya tiene el cambio: así el siguiente
    // pedido, aunque caiga en otra copia, lo ve.
    const terminarDeVerdad = res.end.bind(res);
    res.end = (...args) => {
      if (cambiosTotales() === antes) return terminarDeVerdad(...args);
      subir().catch((e) => console.error('[subir]', e)).finally(() => terminarDeVerdad(...args));
      return res;
    };
    tareasSiCorresponde();
    atender(req, res);
    await terminado(res);
  });
}
