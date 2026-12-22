// Base de datos SQLite (módulo nativo de Node, sin dependencias externas).
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DATOS } from './config.js';

export const RUTA_DB = path.join(DATOS, 'entupuerta.db');
export const db = new DatabaseSync(RUTA_DB);

// WAL: los lectores no bloquean al escritor. busy_timeout: si otro proceso está
// escribiendo, se espera en vez de fallar. foreign_keys: integridad referencial real.
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;
`);

db.exec(`
CREATE TABLE IF NOT EXISTS comercios (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL,
  rubro TEXT NOT NULL DEFAULT '',
  barrio_id INTEGER,
  direccion TEXT NOT NULL DEFAULT '',
  telefono TEXT NOT NULL DEFAULT '',
  comision REAL NOT NULL DEFAULT 0.06 CHECK (comision >= 0 AND comision <= 0.3),
  activo INTEGER NOT NULL DEFAULT 1,
  creado_en TEXT NOT NULL
);

-- Cada barrio tiene una etapa de cobertura y el comercio adherido más cercano.
CREATE TABLE IF NOT EXISTS barrios (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL UNIQUE,
  etapa INTEGER NOT NULL DEFAULT 3 CHECK (etapa BETWEEN 1 AND 3),
  comercio_id INTEGER REFERENCES comercios(id)
);

CREATE TABLE IF NOT EXISTS usuarios (
  id INTEGER PRIMARY KEY,
  rol TEXT NOT NULL CHECK (rol IN ('cliente','repartidor','operador')),
  nombre TEXT NOT NULL,
  celular TEXT NOT NULL UNIQUE,
  clave_hash TEXT NOT NULL,
  barrio_id INTEGER REFERENCES barrios(id),
  direccion TEXT NOT NULL DEFAULT '',
  referencia TEXT NOT NULL DEFAULT '',
  activo INTEGER NOT NULL DEFAULT 1,      -- repartidor aprobado por operaciones
  disponible INTEGER NOT NULL DEFAULT 0,  -- repartidor conectado y listo para recibir pedidos
  vehiculo TEXT NOT NULL DEFAULT '',
  puesto TEXT NOT NULL DEFAULT '',        -- operador: administración u operaciones
  es_demo INTEGER NOT NULL DEFAULT 0,
  creado_en TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sesiones (
  token_hash TEXT PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  creado_en TEXT NOT NULL,
  expira_en TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS intentos_ingreso (
  clave TEXT PRIMARY KEY,
  fallos INTEGER NOT NULL,
  desde TEXT NOT NULL,
  bloqueado_hasta TEXT
);

-- Catálogo de referencia: el precio final sale del ticket del comercio.
CREATE TABLE IF NOT EXISTS productos (
  id INTEGER PRIMARY KEY,
  nombre TEXT NOT NULL,
  presentacion TEXT NOT NULL DEFAULT '',
  categoria TEXT NOT NULL,
  precio_ref INTEGER NOT NULL CHECK (precio_ref > 0),
  emoji TEXT NOT NULL DEFAULT '🛒',
  palabras TEXT NOT NULL DEFAULT '',      -- sinónimos para el buscador
  activo INTEGER NOT NULL DEFAULT 1
);
CREATE VIRTUAL TABLE IF NOT EXISTS productos_fts USING fts5(
  nombre, palabras, categoria,
  tokenize = 'unicode61 remove_diacritics 2'
);

-- Listas personalizadas del cliente ("Compra de la semana", "Limpieza del mes").
CREATE TABLE IF NOT EXISTS listas (
  id INTEGER PRIMARY KEY,
  cliente_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  nombre TEXT NOT NULL,
  creado_en TEXT NOT NULL,
  usado_en TEXT
);
CREATE TABLE IF NOT EXISTS lista_items (
  id INTEGER PRIMARY KEY,
  lista_id INTEGER NOT NULL REFERENCES listas(id) ON DELETE CASCADE,
  producto_id INTEGER REFERENCES productos(id),
  texto TEXT NOT NULL DEFAULT '',          -- producto escrito a mano, sin catálogo
  cantidad INTEGER NOT NULL CHECK (cantidad > 0)
);

-- Entregas programadas que se repiten (semanal o quincenal).
CREATE TABLE IF NOT EXISTS programaciones (
  id INTEGER PRIMARY KEY,
  cliente_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  frecuencia TEXT NOT NULL CHECK (frecuencia IN ('semanal','quincenal')),
  franja TEXT NOT NULL,
  proxima_fecha TEXT NOT NULL,             -- AAAA-MM-DD
  medio_pago TEXT NOT NULL,
  si_falta TEXT NOT NULL,
  nota TEXT NOT NULL DEFAULT '',
  activa INTEGER NOT NULL DEFAULT 1,
  creado_en TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS programacion_items (
  id INTEGER PRIMARY KEY,
  programacion_id INTEGER NOT NULL REFERENCES programaciones(id) ON DELETE CASCADE,
  producto_id INTEGER REFERENCES productos(id),
  texto TEXT NOT NULL DEFAULT '',
  cantidad INTEGER NOT NULL CHECK (cantidad > 0)
);

CREATE TABLE IF NOT EXISTS pedidos (
  id INTEGER PRIMARY KEY,
  cliente_id INTEGER NOT NULL REFERENCES usuarios(id),
  comercio_id INTEGER NOT NULL REFERENCES comercios(id),
  repartidor_id INTEGER REFERENCES usuarios(id),
  estado TEXT NOT NULL CHECK (estado IN
    ('programado','recibido','asignado','comprando','en_camino','entregado','cancelado')),
  oferta_en TEXT,                          -- cuándo se le ofreció al repartidor actual (sin aceptar)
  rechazado_por TEXT NOT NULL DEFAULT ',', -- repartidores que no pudieron tomarlo
  origen TEXT NOT NULL DEFAULT 'app' CHECK (origen IN ('app','whatsapp','programado')),
  programacion_id INTEGER REFERENCES programaciones(id) ON DELETE SET NULL,
  barrio_id INTEGER NOT NULL REFERENCES barrios(id),
  direccion TEXT NOT NULL,
  referencia TEXT NOT NULL DEFAULT '',
  nota TEXT NOT NULL DEFAULT '',
  si_falta TEXT NOT NULL CHECK (si_falta IN ('llamar','reemplazar','no_traer')),
  fecha_entrega TEXT,                      -- AAAA-MM-DD si eligió día; NULL = lo antes posible
  franja TEXT,
  compra_estimada INTEGER NOT NULL,
  compra_real INTEGER,                     -- total del ticket del comercio
  envio INTEGER NOT NULL,
  cargo_servicio INTEGER NOT NULL,
  comision_comercio INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL,
  medio_pago TEXT NOT NULL CHECK (medio_pago IN ('efectivo','transferencia','billetera','tarjeta')),
  pago_estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (pago_estado IN ('pendiente','informado','cobrado')),
  pago_repartidor INTEGER NOT NULL DEFAULT 0,
  pago_repartidor_estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (pago_repartidor_estado IN ('pendiente','pagado')),
  motivo TEXT NOT NULL DEFAULT '',
  idem TEXT NOT NULL,
  dia TEXT NOT NULL,                       -- fecha local de entrega o de creación, para los resúmenes
  creado_en TEXT NOT NULL,
  actualizado_en TEXT NOT NULL,
  entregado_en TEXT,
  UNIQUE (cliente_id, idem)
);
CREATE INDEX IF NOT EXISTS pedidos_estado ON pedidos (estado);
CREATE INDEX IF NOT EXISTS pedidos_cliente ON pedidos (cliente_id, id);
CREATE INDEX IF NOT EXISTS pedidos_repartidor ON pedidos (repartidor_id, estado);
CREATE INDEX IF NOT EXISTS pedidos_dia ON pedidos (dia);

CREATE TABLE IF NOT EXISTS pedido_items (
  id INTEGER PRIMARY KEY,
  pedido_id INTEGER NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
  producto_id INTEGER REFERENCES productos(id),
  texto TEXT NOT NULL,                     -- lo que se muestra: "Leche entera 1 L" o lo que escribió el cliente
  emoji TEXT NOT NULL DEFAULT '🛒',
  cantidad INTEGER NOT NULL CHECK (cantidad > 0),
  precio_ref INTEGER,                      -- NULL si lo escribió a mano
  estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente','comprado','falta','reemplazo')),
  nota TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS items_pedido ON pedido_items (pedido_id);

-- Historial inalterable de cada pedido: quién hizo qué y cuándo.
CREATE TABLE IF NOT EXISTS pedido_eventos (
  id INTEGER PRIMARY KEY,
  pedido_id INTEGER NOT NULL REFERENCES pedidos(id) ON DELETE CASCADE,
  estado TEXT NOT NULL,
  actor TEXT NOT NULL,
  detalle TEXT NOT NULL DEFAULT '',
  creado_en TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS eventos_pedido ON pedido_eventos (pedido_id);
`);

// Sentencias preparadas con caché: siempre con parámetros, nunca concatenando texto del usuario.
const cache = new Map();
export function q(sql) {
  let s = cache.get(sql);
  if (!s) {
    s = db.prepare(sql);
    cache.set(sql, s);
  }
  return s;
}

// Transacción atómica. BEGIN IMMEDIATE toma el bloqueo de escritura al empezar,
// así dos operaciones que compiten por el mismo stock nunca se pisan.
let enTransaccion = false;
export function tx(fn) {
  if (enTransaccion) return fn();
  db.exec('BEGIN IMMEDIATE');
  enTransaccion = true;
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  } finally {
    enTransaccion = false;
  }
}

export const ahora = () => new Date().toISOString();

// Fecha y día de la semana en hora argentina (el servidor puede estar en otra zona).
const fmtDia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });
/** Suma días a una fecha AAAA-MM-DD (sin problemas de zona horaria). */
export function sumarDias(fecha, dias) {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

const fmtSemana = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Argentina/Buenos_Aires', weekday: 'short' });
export function diaLocal(fecha = new Date()) {
  return fmtDia.format(fecha); // AAAA-MM-DD
}
export function diaSemana(fecha = new Date()) {
  return { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[fmtSemana.format(fecha)];
}
