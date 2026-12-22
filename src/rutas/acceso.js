// Registro, ingreso, sesión, datos de la cuenta y avisos en vivo.
import os from 'node:os';
import { ruta, ErrorHttp } from '../http.js';
import { q, tx, ahora } from '../db.js';
import * as v from '../validar.js';
import { LIMITES, MODO_DEMO, NOMBRE_APP, ESLOGAN, CIUDAD, ETAPA_ACTUAL, WHATSAPP_ATENCION, PUERTO, EN_VERCEL } from '../config.js';
import {
  derivarClave, claveCoincide, gastarTiempo, abrirSesion, cerrarSesion,
  exigirSinBloqueo, anotarFallo, olvidarFallos,
} from '../auth.js';
import { suscribir } from '../eventos.js';
import { CATEGORIAS } from '../catalogo.js';
import { FRANJAS, MEDIOS, SI_FALTA } from '../pedidos.js';
import { PLAN } from '../plan.js';
import qrcode from '../vendor/qrcode.mjs';

export const VEHICULOS = ['Moto', 'Bicicleta', 'Auto'];

function validarClave(clave, rol) {
  if (typeof clave !== 'string') throw new ErrorHttp(400, 'Falta la clave.', { campo: 'clave' });
  if (rol === 'cliente') {
    // Para quien compra: clave numérica de 6 dígitos, como la del cajero o el homebanking.
    if (!/^\d{6}$/.test(clave)) throw new ErrorHttp(400, 'La clave tiene que tener 6 números.', { campo: 'clave' });
    if (/^(\d)\1{5}$/.test(clave) || '0123456789876543210'.includes(clave)) {
      throw new ErrorHttp(400, 'Esa clave es muy fácil de adivinar. Elegí otros 6 números.', { campo: 'clave' });
    }
  } else if (clave.length < 8 || clave.length > 72) {
    throw new ErrorHttp(400, 'La contraseña tiene que tener al menos 8 letras o números.', { campo: 'clave' });
  }
  return clave;
}

export function barrioValido(id, campo = 'barrio_id') {
  const n = v.entero(id, { campo, nombre: 'el barrio', min: 1 });
  if (!q('SELECT 1 FROM barrios WHERE id = ?').get(n)) throw new ErrorHttp(400, 'Elegí un barrio de la lista.', { campo });
  return n;
}

export function datosDeCuenta(u) {
  const b = u.barrio_id ? q('SELECT nombre, etapa FROM barrios WHERE id = ?').get(u.barrio_id) : null;
  return {
    id: u.id, rol: u.rol, nombre: u.nombre, celular: u.celular, barrio_id: u.barrio_id, barrio: b?.nombre ?? null,
    cubierto: b ? b.etapa <= ETAPA_ACTUAL : false, direccion: u.direccion, referencia: u.referencia,
    activo: !!u.activo, disponible: !!u.disponible, vehiculo: u.vehiculo, puesto: u.puesto,
  };
}

ruta('GET', '/api/inicio', { publica: true }, ({ usuario }) => ({
  app: NOMBRE_APP,
  eslogan: ESLOGAN,
  ciudad: CIUDAD,
  etapa_actual: ETAPA_ACTUAL,
  sondeo: EN_VERCEL, // en Vercel las pantallas de pedidos se refrescan solas cada pocos segundos
  whatsapp: WHATSAPP_ATENCION,
  usuario: usuario ? datosDeCuenta(q('SELECT * FROM usuarios WHERE id = ?').get(usuario.id)) : null,
  barrios: q('SELECT id, nombre, etapa FROM barrios ORDER BY nombre').all().map((b) => ({ ...b, cubierto: b.etapa <= ETAPA_ACTUAL })),
  categorias: CATEGORIAS,
  franjas: Object.entries(FRANJAS).map(([id, f]) => ({ id, nombre: f.nombre })),
  medios: Object.entries(MEDIOS).map(([id, nombre]) => ({ id, nombre })),
  si_falta: Object.entries(SI_FALTA).map(([id, nombre]) => ({ id, nombre })),
  vehiculos: VEHICULOS,
  cobro: { envio: PLAN.envio, cargo: PLAN.cargoServicio },
  // Solo en modo demo: cuentas de ejemplo para mostrar el prototipo.
  demo: MODO_DEMO
    ? q(`SELECT nombre, celular, rol, puesto FROM usuarios WHERE es_demo = 1 ORDER BY CASE rol WHEN 'cliente' THEN 1 WHEN 'repartidor' THEN 2 ELSE 3 END, id`).all()
        .map((d) => ({ ...d, clave: d.rol === 'cliente' ? '246810' : 'entupuerta' }))
    : [],
}));

ruta('POST', '/api/registro', { publica: true }, async ({ cuerpo, res, ip }) => {
  exigirSinBloqueo([`ip:${ip}`]);
  const rol = v.uno(cuerpo.rol, ['cliente', 'repartidor'], { campo: 'rol', nombre: 'el tipo de cuenta' });
  const nombre = v.texto(cuerpo.nombre, { campo: 'nombre', nombre: 'tu nombre', min: 2, max: 60 });
  const celular = v.celular(cuerpo.celular);
  const clave = validarClave(cuerpo.clave, rol);
  const barrioId = barrioValido(cuerpo.barrio_id);
  let direccion = '', referencia = '', vehiculo = '';
  if (rol === 'cliente') {
    direccion = v.texto(cuerpo.direccion, { campo: 'direccion', nombre: 'tu dirección', min: 4, max: 120 });
    referencia = v.texto(cuerpo.referencia, { campo: 'referencia', nombre: 'la referencia', max: 160 });
  } else {
    vehiculo = v.uno(cuerpo.vehiculo, VEHICULOS, { campo: 'vehiculo', nombre: 'con qué repartís' });
  }
  const hash = await derivarClave(clave);
  let id;
  try {
    id = tx(() => Number(q(`INSERT INTO usuarios (rol, nombre, celular, clave_hash, barrio_id, direccion, referencia, vehiculo, activo, creado_en)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(rol, nombre, celular, hash, barrioId, direccion, referencia, vehiculo, rol === 'cliente' ? 1 : 0, ahora()).lastInsertRowid));
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) {
      anotarFallo(`ip:${ip}`, LIMITES.fallosPorIp); // frena a quien prueba números para ver cuáles existen
      throw new ErrorHttp(409, 'Ya hay una cuenta con ese número de celular. Probá ingresar.', { campo: 'celular' });
    }
    throw e;
  }
  abrirSesion(res, id);
  return { usuario: datosDeCuenta(q('SELECT * FROM usuarios WHERE id = ?').get(id)) };
});

ruta('POST', '/api/ingresar', { publica: true }, async ({ cuerpo, res, ip }) => {
  const celular = v.celular(cuerpo.celular);
  const clave = typeof cuerpo.clave === 'string' ? cuerpo.clave.slice(0, 72) : '';
  const claves = [`cel:${celular}`, `ip:${ip}`];
  exigirSinBloqueo(claves);
  const u = q('SELECT * FROM usuarios WHERE celular = ?').get(celular);
  const ok = u ? await claveCoincide(clave, u.clave_hash) : (await gastarTiempo(clave), false);
  if (!ok) {
    anotarFallo(claves[0], LIMITES.fallosAntesDeBloqueo);
    anotarFallo(claves[1], LIMITES.fallosPorIp);
    // Mismo mensaje exista o no la cuenta: no se revela qué números están registrados.
    throw new ErrorHttp(401, 'El celular o la clave no coinciden. Revisalos y probá de nuevo.');
  }
  olvidarFallos(claves[0]);
  abrirSesion(res, u.id);
  return { usuario: datosDeCuenta(u) };
});

ruta('POST', '/api/salir', { publica: true }, ({ req, res, usuario }) => {
  // Un repartidor que cierra sesión deja de recibir pedidos.
  if (usuario?.rol === 'repartidor') q('UPDATE usuarios SET disponible = 0 WHERE id = ?').run(usuario.id);
  cerrarSesion(req, res);
  return { ok: true };
});

ruta('PUT', '/api/cuenta', ({ cuerpo, usuario }) => {
  const nombre = v.texto(cuerpo.nombre, { campo: 'nombre', nombre: 'tu nombre', min: 2, max: 60 });
  if (usuario.rol === 'cliente') {
    const barrioId = barrioValido(cuerpo.barrio_id);
    const direccion = v.texto(cuerpo.direccion, { campo: 'direccion', nombre: 'tu dirección', min: 4, max: 120 });
    const referencia = v.texto(cuerpo.referencia, { campo: 'referencia', nombre: 'la referencia', max: 160 });
    q('UPDATE usuarios SET nombre = ?, barrio_id = ?, direccion = ?, referencia = ? WHERE id = ?').run(nombre, barrioId, direccion, referencia, usuario.id);
  } else if (usuario.rol === 'repartidor') {
    const vehiculo = v.uno(cuerpo.vehiculo, VEHICULOS, { campo: 'vehiculo', nombre: 'con qué repartís' });
    q('UPDATE usuarios SET nombre = ?, vehiculo = ? WHERE id = ?').run(nombre, vehiculo, usuario.id);
  } else {
    q('UPDATE usuarios SET nombre = ? WHERE id = ?').run(nombre, usuario.id);
  }
  return { usuario: datosDeCuenta(q('SELECT * FROM usuarios WHERE id = ?').get(usuario.id)) };
});

// Canal de avisos en vivo.
ruta('GET', '/api/avisos', ({ req, res, usuario }) => {
  suscribir(req, res, usuario.id);
});

// Direcciones para abrir la app desde un celular conectado a la misma red (con un código QR).
ruta('GET', '/api/celular', { publica: true }, ({ req }) => {
  const host = String(req.headers.host || '');
  const direcciones = [];
  for (const lista of EN_VERCEL ? [] : Object.values(os.networkInterfaces())) {
    for (const red of lista || []) {
      if (red.family === 'IPv4' && !red.internal) direcciones.push(`http://${red.address}:${PUERTO}`);
    }
  }
  // Si la página ya se abrió desde una dirección pública (por ejemplo, publicada en internet), esa va primero.
  if (host && !/^(localhost|127\.)/.test(host)) direcciones.unshift(`${req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'}://${host}`);
  return {
    direcciones: [...new Set(direcciones)].slice(0, 4).map((url) => {
      const qr = qrcode(0, 'M');
      qr.addData(url);
      qr.make();
      return { url, svg: qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true }) };
    }),
  };
});
