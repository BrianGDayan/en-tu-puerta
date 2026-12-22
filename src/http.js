// Servidor HTTP mínimo: rutas, lectura de JSON, archivos estáticos y cabeceras de seguridad.
import fs from 'node:fs';
import path from 'node:path';
import { PUBLICO, LIMITES, PRODUCCION, CONFIAR_PROXY } from './config.js';
import { usuarioDeLaSesion } from './auth.js';

export class ErrorHttp extends Error {
  constructor(estado, mensaje, extra = {}) {
    super(mensaje);
    this.estado = estado;
    this.extra = extra;
  }
}

const rutas = [];
/**
 * Registra una ruta de la API.
 * opciones.publica: no exige sesión. opciones.rol: 'cliente' | 'repartidor' | 'operador', o una lista de ellos.
 * opciones.maxCuerpo: tamaño máximo del JSON recibido.
 */
export function ruta(metodo, patron, opciones, manejador) {
  if (typeof opciones === 'function') {
    manejador = opciones;
    opciones = {};
  }
  const nombres = [];
  const regex = new RegExp(
    '^' + patron.replace(/:([a-z_]+)/gi, (_, n) => (nombres.push(n), '([^/]+)')) + '$'
  );
  rutas.push({ metodo, regex, nombres, opciones, manejador });
}

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

function cabecerasDeSeguridad(res) {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=(), payment=()');
  if (PRODUCCION) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
}

export function ipDe(req) {
  if (CONFIAR_PROXY) {
    const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (xff) return xff;
  }
  return req.socket.remoteAddress || 'desconocida';
}

// Límite general de pedidos por IP (ventana fija de un minuto, en memoria).
const ventanas = new Map();
function superaLimite(ip) {
  const minuto = Math.floor(Date.now() / 60000);
  const v = ventanas.get(ip);
  if (!v || v.minuto !== minuto) {
    ventanas.set(ip, { minuto, n: 1 });
    return false;
  }
  v.n += 1;
  return v.n > LIMITES.pedidosPorMinutoIp;
}
setInterval(() => {
  const minuto = Math.floor(Date.now() / 60000);
  for (const [ip, v] of ventanas) if (v.minuto !== minuto) ventanas.delete(ip);
}, 60000).unref();

// En Vercel, si sus ayudantes de Node están activos, el cuerpo ya viene leído en req.body.
function cuerpoYaLeido(req) {
  if (!Object.getOwnPropertyDescriptor(req, 'body') && !('body' in Object.getPrototypeOf(req))) return undefined;
  let crudo;
  try { crudo = req.body; } catch { throw new ErrorHttp(400, 'Los datos enviados no son válidos.'); }
  if (crudo === undefined || crudo === null || crudo === '') return {};
  if (Buffer.isBuffer(crudo) || typeof crudo === 'string') {
    const texto = crudo.toString('utf8');
    if (!texto) return {};
    try { crudo = JSON.parse(texto); } catch { throw new ErrorHttp(400, 'Los datos enviados no son válidos.'); }
  }
  if (typeof crudo !== 'object' || Array.isArray(crudo)) throw new ErrorHttp(400, 'Los datos enviados no son válidos.');
  return crudo;
}

function leerCuerpo(req, max) {
  const yaLeido = cuerpoYaLeido(req);
  if (yaLeido !== undefined) {
    if (JSON.stringify(yaLeido).length > max) return Promise.reject(new ErrorHttp(413, 'Lo que enviaste es demasiado grande.'));
    return Promise.resolve(yaLeido);
  }
  return new Promise((resolver, rechazar) => {
    const declarado = Number(req.headers['content-length'] || 0);
    if (declarado > max) return rechazar(new ErrorHttp(413, 'Lo que enviaste es demasiado grande.'));
    const partes = [];
    let total = 0;
    req.on('data', (p) => {
      total += p.length;
      if (total > max) {
        rechazar(new ErrorHttp(413, 'Lo que enviaste es demasiado grande.'));
        req.destroy();
        return;
      }
      partes.push(p);
    });
    req.on('end', () => {
      if (total === 0) return resolver({});
      try {
        const dato = JSON.parse(Buffer.concat(partes).toString('utf8'));
        if (dato === null || typeof dato !== 'object' || Array.isArray(dato)) throw new Error('forma');
        resolver(dato);
      } catch {
        rechazar(new ErrorHttp(400, 'Los datos enviados no son válidos.'));
      }
    });
    req.on('error', () => rechazar(new ErrorHttp(400, 'No se pudo leer lo enviado.')));
  });
}

function enviarJson(res, estado, dato) {
  if (res.headersSent) return;
  const cuerpo = JSON.stringify(dato);
  res.writeHead(estado, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(cuerpo),
  });
  res.end(cuerpo);
}

// Defensa contra CSRF: además de la cookie SameSite=Strict, toda operación que modifica
// datos tiene que ser JSON y venir del mismo origen.
function verificarOrigen(req) {
  const tipo = String(req.headers['content-type'] || '');
  if (!tipo.startsWith('application/json')) {
    throw new ErrorHttp(415, 'Formato no admitido.');
  }
  const origen = req.headers.origin;
  if (origen) {
    let host;
    try {
      host = new URL(origen).host;
    } catch {
      throw new ErrorHttp(403, 'Origen no permitido.');
    }
    if (host !== req.headers.host) throw new ErrorHttp(403, 'Origen no permitido.');
  }
  const sitio = req.headers['sec-fetch-site'];
  if (sitio && sitio !== 'same-origin' && sitio !== 'none') throw new ErrorHttp(403, 'Origen no permitido.');
}

async function atenderApi(req, res, url) {
  const ip = ipDe(req);
  try {
    if (superaLimite(ip)) throw new ErrorHttp(429, 'Demasiados pedidos seguidos. Esperá un minuto y probá de nuevo.');

    let encontrada = null;
    let parametros = null;
    let otroMetodo = false;
    for (const r of rutas) {
      const m = r.regex.exec(url.pathname);
      if (!m) continue;
      if (r.metodo !== req.method) {
        otroMetodo = true;
        continue;
      }
      encontrada = r;
      parametros = {};
      try {
        r.nombres.forEach((n, i) => (parametros[n] = decodeURIComponent(m[i + 1])));
      } catch {
        throw new ErrorHttp(400, 'Dirección no válida.');
      }
      break;
    }
    if (!encontrada) throw new ErrorHttp(otroMetodo ? 405 : 404, 'No encontramos lo que buscás.');

    const { opciones, manejador } = encontrada;
    const modifica = req.method !== 'GET';
    if (modifica) verificarOrigen(req);

    const usuario = usuarioDeLaSesion(req);
    if (!opciones.publica && !usuario) throw new ErrorHttp(401, 'Tenés que ingresar para continuar.');
    if (opciones.rol && ![].concat(opciones.rol).includes(usuario?.rol)) throw new ErrorHttp(403, 'Tu cuenta no puede hacer esto.');

    const cuerpo = modifica ? await leerCuerpo(req, opciones.maxCuerpo || LIMITES.cuerpoJson) : {};
    const resultado = await manejador({ req, res, url, params: parametros, query: url.searchParams, cuerpo, usuario, ip });
    if (resultado !== undefined) enviarJson(res, 200, resultado);
  } catch (e) {
    if (e instanceof ErrorHttp) {
      enviarJson(res, e.estado, { error: e.message, ...e.extra });
    } else {
      // Los detalles internos quedan en el registro del servidor, nunca viajan al cliente.
      console.error('[error]', req.method, url.pathname, e);
      enviarJson(res, 500, { error: 'Algo salió mal de nuestro lado. Probá de nuevo en un momento.' });
    }
  }
}

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
};

function servirArchivo(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405).end();
    return;
  }
  let ruta;
  try {
    ruta = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  if (ruta === '/') ruta = '/index.html';

  const base = PUBLICO;
  let cache = 'no-cache';
  if (ruta.startsWith('/fonts/')) cache = 'public, max-age=31536000, immutable';

  const archivo = path.join(base, ruta);
  const tipo = TIPOS[path.extname(archivo).toLowerCase()];
  // path.join normaliza los "..": si el resultado sale de la carpeta pública, no se sirve.
  if (!tipo || ruta.includes('\0') || !archivo.startsWith(base + path.sep)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('No encontrado');
    return;
  }
  fs.stat(archivo, (err, info) => {
    if (err || !info.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('No encontrado');
      return;
    }
    const etag = `"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`;
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, { ETag: etag, 'Cache-Control': cache }).end();
      return;
    }
    res.writeHead(200, { 'Content-Type': tipo, 'Content-Length': info.size, 'Cache-Control': cache, ETag: etag });
    if (req.method === 'HEAD') res.end();
    else fs.createReadStream(archivo).pipe(res);
  });
}

export function atender(req, res) {
  cabecerasDeSeguridad(res);
  let url;
  try {
    url = new URL(req.url, 'http://local');
  } catch {
    res.writeHead(400).end();
    return;
  }
  if (url.pathname.startsWith('/api/')) atenderApi(req, res, url);
  else servirArchivo(req, res, url);
}
