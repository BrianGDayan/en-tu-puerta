// Entrada para Vercel: todas las direcciones /api/... llegan acá (ver vercel.json).
// Los archivos de la carpeta public los sirve Vercel directamente.
import { atender } from '../src/http.js';
import { preparar } from '../src/app.js';
import { tareasSiCorresponde } from '../src/pedidos.js';

const listo = preparar();

export default async function manejar(req, res) {
  await listo;
  tareasSiCorresponde();
  atender(req, res);
}
