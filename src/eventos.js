// Avisos en vivo (Server-Sent Events): cuando cambia un pedido, las pantallas del cliente
// y del vendedor se actualizan solas, sin que nadie tenga que recargar.
const conexiones = new Map(); // usuarioId -> Set de respuestas abiertas
const MAX_POR_USUARIO = 6;

export function suscribir(req, res, usuarioId) {
  let grupo = conexiones.get(usuarioId);
  if (!grupo) conexiones.set(usuarioId, (grupo = new Set()));
  if (grupo.size >= MAX_POR_USUARIO) {
    const vieja = grupo.values().next().value;
    vieja.end();
    grupo.delete(vieja);
  }
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 4000\n\n');
  grupo.add(res);
  const latido = setInterval(() => res.write(': sigo aca\n\n'), 25000);
  req.on('close', () => {
    clearInterval(latido);
    grupo.delete(res);
    if (!grupo.size) conexiones.delete(usuarioId);
  });
}

export function avisar(usuarioIds, tipo, dato) {
  const mensaje = `event: ${tipo}\ndata: ${JSON.stringify(dato)}\n\n`;
  for (const id of new Set(usuarioIds)) {
    const grupo = conexiones.get(id);
    if (grupo) for (const res of grupo) res.write(mensaje);
  }
}
