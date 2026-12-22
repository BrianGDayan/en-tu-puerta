// Catálogo de productos de referencia y buscador.
// También interpreta una lista escrita "como en un papelito" (o dictada): "2 leches, yerba, 1 kg de papa".
import { q } from './db.js';

export const CATEGORIAS = [
  { id: 'almacen', nombre: 'Almacén', emoji: '🥫' },
  { id: 'lacteos', nombre: 'Lácteos y huevos', emoji: '🥛' },
  { id: 'panaderia', nombre: 'Panadería', emoji: '🍞' },
  { id: 'verduleria', nombre: 'Frutas y verduras', emoji: '🥬' },
  { id: 'carniceria', nombre: 'Carnes', emoji: '🥩' },
  { id: 'bebidas', nombre: 'Bebidas', emoji: '🥤' },
  { id: 'limpieza', nombre: 'Limpieza', emoji: '🧴' },
  { id: 'higiene', nombre: 'Higiene personal', emoji: '🧼' },
];
export const ID_CATEGORIAS = CATEGORIAS.map((c) => c.id);

export function normalizar(t) {
  return String(t ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

// Raíz liviana para español: "fideos" y "fideo", "galletitas" y "galletita" buscan lo mismo.
export function raiz(palabra) {
  let p = palabra;
  if (p.length > 4 && p.endsWith('ces')) p = p.slice(0, -3) + 'z';
  // "limones" → "limon", "panes" → "pan"; pero "leches" → "leche" y "tomates" → "tomate".
  else if (p.length > 4 && /[lnrdjy]es$/.test(p)) p = p.slice(0, -2);
  else if (p.length > 3 && p.endsWith('s')) p = p.slice(0, -1);
  if (p.length > 5 && /[aoe]$/.test(p)) p = p.slice(0, -1);
  return p;
}

const VACIAS = new Set(('de del la las el los un una unos unas y o con para por que me mi quiero necesito traer traeme ' +
  'comprar compra paquete paquetes kilo kilos kg gr g gramos litro litros lt l cc ml unidad unidades u x medio media ' +
  'botella bolsa caja lata sachet docena').split(' '));

export function terminosDe(texto) {
  return [...new Set(normalizar(texto).split(' ').filter((p) => p.length >= 2 && !VACIAS.has(p) && !/^\d+$/.test(p)).map(raiz))].slice(0, 6);
}

const COLUMNAS = 'p.id, p.nombre, p.presentacion, p.categoria, p.precio_ref, p.emoji';

/** Busca productos del catálogo por texto (y opcionalmente por categoría). */
export function buscarProductos({ consulta = '', categoria = null, limite = 60 } = {}) {
  const terminos = terminosDe(consulta);
  const cat = ID_CATEGORIAS.includes(categoria) ? categoria : null;
  if (!terminos.length) {
    return cat
      ? q(`SELECT ${COLUMNAS} FROM productos p WHERE p.activo = 1 AND p.categoria = ? ORDER BY p.nombre LIMIT ?`).all(cat, limite)
      : [];
  }
  const ejecutar = (operador) => {
    // Cada término va entre comillas y como prefijo: el texto del usuario nunca se interpreta como operador.
    const match = terminos.map((t) => `"${t}"*`).join(` ${operador} `);
    return q(`SELECT ${COLUMNAS}, bm25(productos_fts, 10.0, 4.0, 1.0) AS puntaje
              FROM productos_fts JOIN productos p ON p.id = productos_fts.rowid
              WHERE productos_fts MATCH ? AND p.activo = 1 ${cat ? 'AND p.categoria = ?' : ''}
              ORDER BY puntaje, p.id LIMIT ?`).all(...[match, ...(cat ? [cat] : []), Math.max(limite, 30)]);
  };
  // Primero los productos cuyo nombre empieza con lo buscado: "leche" trae "Leche entera" antes que "Dulce de leche".
  const ordenar = (filas) => filas
    .map((f, i) => ({ f, i, empieza: normalizar(f.nombre).startsWith(terminos[0]) ? 0 : 1 }))
    .sort((a, b) => a.empieza - b.empieza || a.i - b.i)
    .map((x) => x.f);
  const todas = ejecutar('AND');
  if (todas.length || terminos.length === 1) return ordenar(todas).slice(0, limite);
  return ordenar(ejecutar('OR')).slice(0, limite);
}

const NUMEROS = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, doce: 12 };

/** Separa una lista escrita a mano en renglones con cantidad y, si se puede, el producto del catálogo. */
export function interpretarLista(texto) {
  const renglones = String(texto ?? '')
    .split(/\n|,|;| y (?=\d)|\. /)
    .map((r) => r.replace(/^[\s\-•*·]+/, '').trim())
    .filter(Boolean)
    .slice(0, 40);
  return renglones.map((original) => {
    let resto = original.slice(0, 80);
    let cantidad = 1;
    const n = normalizar(resto);
    let m = /^(\d{1,2})\s*(?:x\s*)?(.*)$/.exec(n);
    if (m) {
      cantidad = Number(m[1]);
      resto = m[2];
    } else if ((m = /^(un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce)\s+(.*)$/.exec(n))) {
      cantidad = NUMEROS[m[1]];
      resto = m[2];
    } else if ((m = /^(.*?)\s*x\s*(\d{1,2})$/.exec(n))) {
      cantidad = Number(m[2]);
      resto = m[1];
    }
    cantidad = Math.min(Math.max(cantidad, 1), 20);
    const encontrados = terminosDe(resto).length ? buscarProductos({ consulta: resto, limite: 1 }) : [];
    return { texto: original.slice(0, 80), cantidad, producto: encontrados[0] || null };
  });
}

export function indexarProducto(id) {
  q('DELETE FROM productos_fts WHERE rowid = ?').run(id);
  const p = q('SELECT id, nombre, presentacion, palabras, categoria, activo FROM productos WHERE id = ?').get(id);
  if (!p || !p.activo) return;
  const cat = CATEGORIAS.find((c) => c.id === p.categoria)?.nombre || '';
  q('INSERT INTO productos_fts (rowid, nombre, palabras, categoria) VALUES (?, ?, ?, ?)').run(p.id, p.nombre, p.palabras, cat);
}
