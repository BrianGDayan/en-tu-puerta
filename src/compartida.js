// En Vercel cada copia del servidor tiene su propia base SQLite en /tmp. Para que todas vean lo mismo,
// la base completa se guarda en Postgres (Neon): se trae antes de atender si otra copia la cambió,
// y se sube después de cualquier cambio. Pensado para el tráfico de una demo, no para miles de usuarios.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { db } from './db.js';
import { DATOS } from './config.js';

const URL_BASE = process.env.DATABASE_URL || '';
export const HAY_BASE_COMPARTIDA = Boolean(URL_BASE);
const host = HAY_BASE_COMPARTIDA ? new URL(URL_BASE).hostname : '';
let versionLocal = 0;

async function sql(query, params = []) {
  const r = await fetch(`https://${host}/sql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Neon-Connection-String': URL_BASE },
    body: JSON.stringify({ query, params }),
  });
  if (!r.ok) throw new Error(`Neon ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

function tablasCopiables() {
  return db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'productos_fts%'`)
    .all().map((t) => t.name);
}

function cargar(base64) {
  const archivo = path.join(DATOS, 'traida.db');
  fs.writeFileSync(archivo, zlib.gunzipSync(Buffer.from(base64, 'base64')));
  db.exec('PRAGMA foreign_keys = OFF');
  db.exec(`ATTACH DATABASE '${archivo}' AS traida`);
  try {
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const t of tablasCopiables()) {
        db.exec(`DELETE FROM main."${t}"`);
        db.exec(`INSERT INTO main."${t}" SELECT * FROM traida."${t}"`);
      }
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  } finally {
    db.exec('DETACH DATABASE traida');
    db.exec('PRAGMA foreign_keys = ON');
    fs.rmSync(archivo, { force: true });
  }
}

function empaquetar() {
  const archivo = path.join(DATOS, 'para-subir.db');
  fs.rmSync(archivo, { force: true });
  db.exec(`VACUUM INTO '${archivo}'`);
  const datos = zlib.gzipSync(fs.readFileSync(archivo), { level: 6 }).toString('base64');
  fs.rmSync(archivo, { force: true });
  return datos;
}

/** Trae la base compartida si otra copia del servidor la cambió. */
export async function traer() {
  const r = await sql('SELECT version FROM estado WHERE id = 1');
  if (!r.rows.length) return false;
  const version = Number(r.rows[0].version);
  if (version > versionLocal) {
    const d = await sql('SELECT version, datos FROM estado WHERE id = 1');
    cargar(d.rows[0].datos);
    versionLocal = Number(d.rows[0].version);
  }
  return true;
}

/** Sube la base después de un cambio. Si otra copia subió antes, gana la primera y esta se pone al día. */
export async function subir() {
  const r = await sql('UPDATE estado SET version = version + 1, datos = $1, actualizado = now() WHERE id = 1 AND version = $2 RETURNING version', [empaquetar(), versionLocal]);
  if (r.rows.length) versionLocal = Number(r.rows[0].version);
  else {
    console.warn('[base compartida] otra copia guardó antes; se trae la versión nueva');
    await traer();
  }
}

/** Al arrancar: si ya hay base compartida se usa; si no, se sube la recién sembrada. */
export async function arrancar() {
  if (await traer()) return;
  const r = await sql('INSERT INTO estado (id, version, datos) VALUES (1, 1, $1) ON CONFLICT (id) DO NOTHING RETURNING version', [empaquetar()]);
  if (r.rows.length) versionLocal = 1;
  else await traer();
}

export const cambiosTotales = () => db.prepare('SELECT total_changes() AS n').get().n;
