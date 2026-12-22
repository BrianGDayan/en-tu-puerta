// Autenticación: claves con scrypt, sesiones en cookie HttpOnly y bloqueo por intentos fallidos.
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { q, ahora } from './db.js';
import { LIMITES, PRODUCCION } from './config.js';
import { ErrorHttp } from './http.js';

const scrypt = promisify(crypto.scrypt);
const COOKIE = 'vv_sesion';
const N = 2 ** 15; // costo de scrypt: cada intento de adivinar una clave robada sale caro

// La clave nunca se guarda: se guarda un derivado con sal aleatoria propia de cada usuario.
export async function derivarClave(clave) {
  const sal = crypto.randomBytes(16);
  const derivada = await scrypt(clave.normalize('NFKC'), sal, 64, { N, r: 8, p: 1, maxmem: 128 * 1024 * 1024 });
  return `scrypt$${N}$${sal.toString('base64url')}$${derivada.toString('base64url')}`;
}

export async function claveCoincide(clave, guardada) {
  const [esquema, n, sal, esperado] = String(guardada).split('$');
  if (esquema !== 'scrypt') return false;
  const derivada = await scrypt(clave.normalize('NFKC'), Buffer.from(sal, 'base64url'), 64, {
    N: Number(n), r: 8, p: 1, maxmem: 128 * 1024 * 1024,
  });
  const b = Buffer.from(esperado, 'base64url');
  return b.length === derivada.length && crypto.timingSafeEqual(derivada, b);
}

// Para que responder "no existe" tarde lo mismo que "clave incorrecta".
let senuelo = null;
export async function gastarTiempo(clave) {
  senuelo ??= await derivarClave(crypto.randomBytes(12).toString('hex'));
  return claveCoincide(clave, senuelo);
}

const sha256 = (t) => crypto.createHash('sha256').update(t).digest('hex');

export function abrirSesion(res, usuarioId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expira = new Date(Date.now() + LIMITES.sesionDias * 86400000).toISOString();
  // En la base solo queda el hash del token: una copia robada de la base no sirve para entrar.
  q('INSERT INTO sesiones (token_hash, usuario_id, creado_en, expira_en) VALUES (?, ?, ?, ?)')
    .run(sha256(token), usuarioId, ahora(), expira);
  res.setHeader('Set-Cookie', armarCookie(token, LIMITES.sesionDias * 86400));
}

export function cerrarSesion(req, res) {
  const token = leerCookie(req);
  if (token) q('DELETE FROM sesiones WHERE token_hash = ?').run(sha256(token));
  res.setHeader('Set-Cookie', armarCookie('', 0));
}

function armarCookie(valor, segundos) {
  // HttpOnly: el JavaScript de la página no puede leerla. SameSite=Strict: no viaja desde otros sitios.
  return `${COOKIE}=${valor}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${segundos}${PRODUCCION ? '; Secure' : ''}`;
}

function leerCookie(req) {
  const crudo = req.headers.cookie;
  if (!crudo) return null;
  for (const parte of crudo.split(';')) {
    const i = parte.indexOf('=');
    if (i > 0 && parte.slice(0, i).trim() === COOKIE) {
      const v = parte.slice(i + 1).trim();
      return /^[A-Za-z0-9_-]{43}$/.test(v) ? v : null;
    }
  }
  return null;
}

export function usuarioDeLaSesion(req) {
  const token = leerCookie(req);
  if (!token) return null;
  const fila = q(`
    SELECT u.id, u.rol, u.nombre, u.celular, u.barrio_id, u.direccion, u.referencia, u.activo, u.disponible, s.expira_en
    FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id
    WHERE s.token_hash = ?`).get(sha256(token));
  if (!fila) return null;
  if (fila.expira_en < ahora()) {
    q('DELETE FROM sesiones WHERE token_hash = ?').run(sha256(token));
    return null;
  }
  delete fila.expira_en;
  return fila;
}

// ---- Freno a los intentos de adivinar claves (por celular y por IP) ----
const VENTANA_MS = 15 * 60000;

export function exigirSinBloqueo(claves) {
  const t = ahora();
  for (const c of claves) {
    const f = q('SELECT bloqueado_hasta FROM intentos_ingreso WHERE clave = ?').get(c);
    if (f?.bloqueado_hasta && f.bloqueado_hasta > t) {
      const min = Math.max(1, Math.ceil((new Date(f.bloqueado_hasta) - Date.now()) / 60000));
      throw new ErrorHttp(429, `Por seguridad frenamos el ingreso después de varios intentos. Probá de nuevo en ${min} minutos.`);
    }
  }
}

export function anotarFallo(clave, maximo) {
  const f = q('SELECT fallos, desde FROM intentos_ingreso WHERE clave = ?').get(clave);
  const vigente = f && Date.now() - new Date(f.desde).getTime() < VENTANA_MS;
  const fallos = vigente ? f.fallos + 1 : 1;
  const bloqueo = fallos >= maximo ? new Date(Date.now() + LIMITES.bloqueoMinutos * 60000).toISOString() : null;
  q(`INSERT INTO intentos_ingreso (clave, fallos, desde, bloqueado_hasta) VALUES (?, ?, ?, ?)
     ON CONFLICT (clave) DO UPDATE SET fallos = excluded.fallos, desde = excluded.desde, bloqueado_hasta = excluded.bloqueado_hasta`)
    .run(clave, fallos, vigente ? f.desde : ahora(), bloqueo);
}

export function olvidarFallos(clave) {
  q('DELETE FROM intentos_ingreso WHERE clave = ?').run(clave);
}

// Limpieza periódica de sesiones vencidas.
setInterval(() => {
  try {
    q('DELETE FROM sesiones WHERE expira_en < ?').run(ahora());
    q('DELETE FROM intentos_ingreso WHERE desde < ?').run(new Date(Date.now() - 86400000).toISOString());
  } catch { /* la limpieza no debe tirar el servidor */ }
}, 3600000).unref();
