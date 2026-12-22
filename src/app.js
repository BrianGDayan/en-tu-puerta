// Arranque común: registra las rutas y, en modo demo, carga los datos de prueba si la base está vacía.
// Lo usan server.js (compu propia o servidor) y api/index.js (Vercel).
import { MODO_DEMO } from './config.js';
import { gastarTiempo } from './auth.js';
import './rutas/acceso.js';
import './rutas/cliente.js';
import './rutas/repartidor.js';
import './rutas/operaciones.js';

export async function preparar() {
  let sembro = false;
  if (MODO_DEMO) {
    const { sembrar } = await import('./sembrar.js');
    sembro = await sembrar();
  }
  await gastarTiempo('calentar');
  return sembro;
}
