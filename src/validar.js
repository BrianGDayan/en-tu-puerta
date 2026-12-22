// Validación del lado del servidor: nada de lo que manda el navegador se da por bueno.
import { ErrorHttp } from './http.js';

function fallo(campo, mensaje) {
  return new ErrorHttp(400, mensaje, { campo });
}

export function texto(v, { campo, nombre = campo, min = 0, max = 200 } = {}) {
  if (v === undefined || v === null) v = '';
  if (typeof v !== 'string') throw fallo(campo, `Revisá ${nombre}.`);
  // Sin caracteres de control; espacios repetidos se reducen a uno.
  const limpio = v.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').replace(/[ \t]+/g, ' ').trim();
  if (limpio.length < min) {
    throw fallo(campo, min === 1 || limpio.length === 0 ? `Falta completar ${nombre}.` : `${cap(nombre)} es muy corto.`);
  }
  if (limpio.length > max) throw fallo(campo, `${cap(nombre)} es muy largo (máximo ${max} letras).`);
  return limpio;
}

export function entero(v, { campo, nombre = campo, min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const n = typeof v === 'string' && /^\d{1,12}$/.test(v.trim()) ? Number(v) : v;
  if (!Number.isInteger(n)) throw fallo(campo, `Revisá ${nombre}: tiene que ser un número.`);
  if (n < min) throw fallo(campo, `${cap(nombre)} no puede ser menor que ${min}.`);
  if (n > max) throw fallo(campo, `${cap(nombre)} no puede ser mayor que ${max}.`);
  return n;
}

export function uno(v, opciones, { campo, nombre = campo } = {}) {
  if (!opciones.includes(v)) throw fallo(campo, `Elegí una opción para ${nombre}.`);
  return v;
}

export const si = (v) => v === true || v === 1 || v === '1';

// Celular argentino: se guarda como 10 dígitos (código de área + número), sin 0 ni 15.
export function celular(v, campo = 'celular') {
  let d = String(v ?? '').replace(/\D/g, '');
  if (d.startsWith('549')) d = d.slice(3);
  else if (d.startsWith('54')) d = d.slice(2);
  if (d.startsWith('0')) d = d.slice(1);
  // Mucha gente escribe el número "a la antigua": 0388 15 444-0002. Se acepta y se quita el 15.
  if (d.length === 12) {
    const area = [2, 3, 4].find((n) => d.slice(n, n + 2) === '15');
    if (area) d = d.slice(0, area) + d.slice(area + 2);
  }
  if (d.length !== 10) {
    throw fallo(campo, 'El número de celular tiene que tener 10 dígitos, con el código de área. Por ejemplo: 388 555 0101.');
  }
  return d;
}

export function lista(v, { campo, max = 50 } = {}) {
  if (!Array.isArray(v) || v.length > max) throw fallo(campo, 'Los datos enviados no son válidos.');
  return v;
}

function cap(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
