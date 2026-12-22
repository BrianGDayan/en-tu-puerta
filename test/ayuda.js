// Utilidades para las pruebas: levantan un servidor real con una base temporal y le hablan por HTTP.
import { spawn } from 'node:child_process';
import net from 'node:net';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

function puertoLibre() {
  return new Promise((ok) => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => ok(port));
    });
  });
}

export async function levantar() {
  const puerto = await puertoLibre();
  const datos = fs.mkdtempSync(path.join(os.tmpdir(), 'entupuerta-prueba-'));
  const proceso = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js'], {
    cwd: path.resolve(import.meta.dirname, '..'),
    env: { ...process.env, PORT: String(puerto), DATOS_DIR: datos, MODO_DEMO: '1', LIMITE_API: '100000' },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const base = `http://127.0.0.1:${puerto}`;
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`${base}/api/inicio`)).ok) break;
    } catch { /* todavía arrancando */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  return {
    base,
    cerrar: async () => {
      proceso.kill();
      await new Promise((r) => proceso.once('exit', r));
      fs.rmSync(datos, { recursive: true, force: true });
    },
  };
}

/** Una "persona" con su propia sesión (guarda la cookie como haría un navegador). */
export function persona(base) {
  let cookie = '';
  const pedir = async (metodo, ruta, cuerpo, cabeceras = {}) => {
    const r = await fetch(base + ruta, {
      method: metodo,
      headers: { ...(metodo === 'GET' ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}), ...cabeceras },
      body: metodo === 'GET' ? undefined : JSON.stringify(cuerpo ?? {}),
    });
    const puesta = r.headers.get('set-cookie');
    if (puesta) cookie = puesta.split(';')[0];
    let dato = null;
    try { dato = await r.json(); } catch { /* sin cuerpo */ }
    return { estado: r.status, dato, cabeceras: r.headers };
  };
  return {
    pedir,
    get: (ruta) => pedir('GET', ruta),
    post: (ruta, cuerpo, cab) => pedir('POST', ruta, cuerpo, cab),
    put: (ruta, cuerpo) => pedir('PUT', ruta, cuerpo),
    ingresar: (celular, clave) => pedir('POST', '/api/ingresar', { celular, clave }),
  };
}

export const DEMO = {
  rosa: ['3885550101', '246810'],      // Ciudad de Nieva (zona inicial)
  hector: ['3885550102', '246810'],    // Centro, con un pedido en compra
  carmen: ['3885550103', '246810'],    // Los Perales, con un pedido en camino
  julio: ['3885550104', '246810'],     // Alto Comedero: todavía sin cobertura
  lucas: ['3885550201', 'entupuerta'], // repartidor
  brenda: ['3885550202', 'entupuerta'],
  romina: ['3885550901', 'entupuerta'], // operaciones
  miguel: ['3885550900', 'entupuerta'],
};

let n = 0;
export const idem = () => `prueba-${Date.now()}-${++n}`;
export const pedidoBase = (extra = {}) => ({
  idem: idem(),
  items: [{ producto_id: 1, cantidad: 2 }, { texto: 'pilas AA', cantidad: 1 }],
  cuando: { tipo: 'ya' }, medio_pago: 'efectivo', si_falta: 'llamar', nota: '', ...extra,
});

/** Ingresa con una cuenta de prueba y devuelve la persona con sesión. */
export async function como(base, quien) {
  const p = persona(base);
  const r = await p.ingresar(...DEMO[quien]);
  if (r.estado !== 200) throw new Error(`No pudo ingresar ${quien}: ${r.estado} ${JSON.stringify(r.dato)}`);
  p.usuario = r.dato.usuario;
  return p;
}
