// Piezas compartidas por todas las pantallas: plantillas seguras, llamadas al servidor,
// navegación, avisos en vivo, diálogos y formatos.

// ---------- Plantillas con escape automático (defensa contra XSS) ----------
// Todo lo que se interpola en html`...` se escapa, salvo lo que ya es otra plantilla.
class Crudo {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}
const MAPA = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v).replace(/[&<>"']/g, (c) => MAPA[c]);
function valor(v) {
  if (v === null || v === undefined || v === false) return '';
  if (v instanceof Crudo) return v.s;
  if (Array.isArray(v)) return v.map(valor).join('');
  return esc(v);
}
export function html(partes, ...vals) {
  let s = partes[0];
  vals.forEach((v, i) => { s += valor(v) + partes[i + 1]; });
  return new Crudo(s);
}

// ---------- Estado de la sesión ----------
export const estado = { usuario: null, barrios: [], categorias: [], franjas: [], medios: [], si_falta: [], vehiculos: [], demo: [], app: 'En Tu Puerta', eslogan: '', ciudad: '', whatsapp: '', cobro: { envio: 2000, cargo: 0.06 } };

// ---------- Servidor ----------
export async function api(metodo, ruta, cuerpo) {
  let r;
  try {
    r = await fetch('/api' + ruta, {
      method: metodo,
      credentials: 'same-origin',
      headers: metodo === 'GET' ? {} : { 'Content-Type': 'application/json' },
      body: metodo === 'GET' ? undefined : JSON.stringify(cuerpo ?? {}),
    });
  } catch {
    const e = new Error('No hay conexión. Revisá tu internet y probá de nuevo.');
    e.estado = 0;
    throw e;
  }
  let dato = null;
  try { dato = await r.json(); } catch { /* respuesta sin cuerpo */ }
  if (!r.ok) {
    const e = new Error(dato?.error || 'Algo salió mal. Probá de nuevo en un momento.');
    e.estado = r.status;
    e.datos = dato || {};
    if (r.status === 401 && estado.usuario) {
      estado.usuario = null;
      location.hash = '#/ingresar';
    }
    throw e;
  }
  return dato;
}

// ---------- Formatos ----------
const fmtPesos = new Intl.NumberFormat('es-AR');
// Espacio duro entre el signo y el número (no se separan al cortar el renglón); negativos como "−$ 2.000".
export const pesos = (n) => `${n < 0 ? '−' : ''}$\u00a0${fmtPesos.format(Math.abs(n))}`;
const fmtHora = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
export const hora = (iso) => fmtHora.format(new Date(iso));
const fmtDia = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
const claveDia = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
export function cuando(iso) {
  const d = new Date(iso);
  const hoy = new Date();
  const ayer = new Date(Date.now() - 86400000);
  if (claveDia(d) === claveDia(hoy)) return `hoy a las ${hora(iso)}`;
  if (claveDia(d) === claveDia(ayer)) return `ayer a las ${hora(iso)}`;
  return `el ${fmtDia.format(d)}`;
}
export const telefono = (c) => (c && c.length === 10 ? `${c.slice(0, 3)} ${c.slice(3, 6)}-${c.slice(6)}` : c || '');
export const enlaceWhatsapp = (cel, texto = '') => `https://wa.me/549${cel}${texto ? `?text=${encodeURIComponent(texto)}` : ''}`;
export const DIAS_CORTOS = ['', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
export function diasEnPalabras(dias) {
  if (dias === '1234567') return 'todos los días';
  if (dias === '12345') return 'de lunes a viernes';
  if (dias === '123456') return 'de lunes a sábado';
  if (dias === '67') return 'sábados y domingos';
  return [...dias].map((d) => DIAS_CORTOS[d]).join(', ');
}
export function idNuevo() {
  // crypto.randomUUID no existe sin HTTPS; getRandomValues sí.
  const b = crypto.getRandomValues(new Uint8Array(16));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}
export const plural = (n, uno, muchos) => `${n} ${n === 1 ? uno : muchos}`;

// ---------- Íconos (trazos simples, siempre acompañados de texto) ----------
const TRAZOS = {
  volver: '<path d="M15 5l-7 7 7 7"/>',
  lupa: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>',
  persona: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
  bolsa: '<path d="M5 8h14l-1 12H6L5 8z"/><path d="M9 8V6a3 3 0 016 0v2"/>',
  plato: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/>',
  telefono: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a1 1 0 01-1 1A16 16 0 014 5a1 1 0 011-1z"/>',
  chat: '<path d="M4 5h16v11H9l-5 4V5z"/>',
  mas: '<path d="M12 5v14M5 12h14"/>',
  menos: '<path d="M5 12h14"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  reparto: '<path d="M3 6h11v10H3zM14 9h4l3 3v4h-7z"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
  tienda: '<path d="M4 10l1-5h14l1 5M5 10v9h14v-9M9 19v-5h6v5"/>',
  reloj: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pin: '<path d="M12 21s7-6.2 7-11a7 7 0 10-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  abajo: '<path d="M6 9l6 6 6-6"/>',
  derecha: '<path d="M9 5l7 7-7 7"/>',
  casa: '<path d="M4 11l8-7 8 7v9H4z"/><path d="M10 20v-6h4v6"/>',
  parlante: '<path d="M4 10v4h4l5 4V6L8 10H4z"/><path d="M16 9a4 4 0 010 6"/>',
  cerrar: '<path d="M6 6l12 12M18 6L6 18"/>',
  lapiz: '<path d="M4 20l4-1L19 8l-3-3L5 16l-1 4z"/>',
  camara: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  barras: '<path d="M5 20V10M12 20V4M19 20v-7"/>',
  copiar: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 00-1-1H5a1 1 0 00-1 1v10a1 1 0 001 1h3"/>',
  olla: '<path d="M4 10h16v6a4 4 0 01-4 4H8a4 4 0 01-4-4v-6zM2 10h20M9 6c0-1.5 1-1.5 1-3M14 6c0-1.5 1-1.5 1-3"/>',
  billete: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>',
  lista: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.2"/><circle cx="4.5" cy="12" r="1.2"/><circle cx="4.5" cy="18" r="1.2"/>',
  calendario: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  repetir: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 013-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 01-3 3H3"/>',
  canasta: '<path d="M3 10h18l-2 10H5z"/><path d="M7 10l4-6M17 10l-4-6"/>',
  grafico: '<path d="M4 20V4M4 20h16"/><path d="M8 16v-5M12 16V8M16 16v-3"/>',
  ajustes: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  equipo: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14c2.5 0 5 1.3 5 4.5"/>',
  moto: '<circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M6 17l4-7h5l3 7M13 10l-1-4h-3M15 10h3"/>',
  qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3M21 14v7h-7"/>',
  whatsapp: '<path d="M4 20l1.3-3.9A8 8 0 1112 20a8 8 0 01-3.9-1z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 .8a4 4 0 01-1.8-1.8l.8-1-1-2z"/>',
};
export const icono = (nombre) => new Crudo(
  `<svg class="icono" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${TRAZOS[nombre] || ''}</svg>`
);

// Imagen de un producto: el dibujo sobre un fondo de color suave (el color sale de la categoría o del id).
const TONO_CATEGORIA = { almacen: 1, lacteos: 4, panaderia: 0, verduleria: 2, carniceria: 3, bebidas: 4, limpieza: 5, higiene: 5 };
export function tono(v) {
  if (v.categoria && TONO_CATEGORIA[v.categoria] !== undefined) return TONO_CATEGORIA[v.categoria];
  const base = v.id ?? [...(v.emoji || '🛒')].reduce((a, c) => a + c.codePointAt(0), 0);
  return Math.abs(Number(base)) % 6;
}
export function plato(v, clase = '') {
  return html`<span class="plato ${clase} tono-${tono(v)}"><span class="plato-emoji" aria-hidden="true">${v.emoji || '🛒'}</span></span>`;
}
/** Solo para marcado generado por el servidor o por esta app (por ejemplo, el SVG de un código QR). */
export const crudo = (s) => new Crudo(String(s));

/** Isotipo de En Tu Puerta: canasta de compras con un marcador de ubicación (del TP). */
export const isotipo = (clase = '') => new Crudo(`
  <svg class="isotipo ${clase}" viewBox="0 0 120 120" aria-hidden="true">
    <rect x="4" y="14" width="96" height="96" rx="24" fill="#2E6FD8"/>
    <path d="M36 50l12-17M68 50L56 33" stroke="#fff" stroke-width="8" stroke-linecap="round"/>
    <path d="M24 53h56" stroke="#fff" stroke-width="10" stroke-linecap="round"/>
    <path d="M30 60h44l-6 28a6 6 0 01-6 5H42a6 6 0 01-6-5z" fill="#fff"/>
    <path d="M44 67v16M52 67v16M60 67v16" stroke="#2E6FD8" stroke-width="5" stroke-linecap="round"/>
    <circle cx="96" cy="22" r="20" fill="#F26B3A" stroke="#fff" stroke-width="5"/>
    <path d="M96 33s-8-7.5-8-13a8 8 0 0116 0c0 5.5-8 13-8 13z" fill="#fff"/>
    <circle cx="96" cy="20" r="3" fill="#F26B3A"/>
  </svg>`);
export const logotipo = () => html`<span class="logotipo">${isotipo()}<span class="logotipo-texto"><span>En Tu </span><span class="naranja">Puerta</span></span></span>`;

// ---------- Avisos breves en pantalla ----------
export function avisar(texto, tipo = 'ok') {
  const zona = document.getElementById('avisos');
  const el = document.createElement('div');
  el.className = `aviso aviso-${tipo}`;
  el.textContent = texto;
  zona.replaceChildren(el);
  // Los avisos duran lo suficiente para leerlos con calma.
  setTimeout(() => el.remove(), tipo === 'error' ? 9000 : 6000);
}

// ---------- Diálogos (reemplazan a alert/confirm con botones grandes) ----------
export function dialogo({ titulo, cuerpo = '', botones, alMontar }) {
  return new Promise((resolver) => {
    const d = document.createElement('dialog');
    d.className = 'dialogo';
    d.innerHTML = html`
      <h2>${titulo}</h2>
      <div class="dialogo-cuerpo">${cuerpo}</div>
      <div class="dialogo-botones">
        ${botones.map((b, i) => html`<button type="button" class="boton ${b.clase || 'boton-claro'}" data-i="${i}">${b.texto}</button>`)}
      </div>`.s;
    document.body.append(d);
    const cerrar = (v) => { d.close(); d.remove(); resolver(v); };
    d.addEventListener('cancel', (e) => { e.preventDefault(); cerrar(null); });
    d.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-i]');
      if (!b) return;
      const boton = botones[Number(b.dataset.i)];
      if (boton.antes) {
        const r = await boton.antes(d);
        if (r === false) return;
        return cerrar(r ?? boton.valor);
      }
      cerrar(boton.valor);
    });
    alMontar?.(d);
    d.showModal();
  });
}
export const confirmar = ({ titulo, texto = '', si = 'Sí', no = 'No, volver', peligro = false }) => dialogo({
  titulo,
  cuerpo: html`<p>${texto}</p>`,
  botones: [{ texto: si, valor: true, clase: peligro ? 'boton-peligro' : 'boton-principal' }, { texto: no, valor: false }],
});

// ---------- Utilidades de pantalla ----------
export function en(raiz, evento, selector, fn) {
  raiz.addEventListener(evento, (e) => {
    const el = e.target.closest(selector);
    if (el && raiz.contains(el)) fn(e, el);
  });
}

/** Evita el doble toque: el botón queda ocupado hasta que termina la acción. */
export async function ocupado(boton, fn) {
  if (boton.disabled) return;
  boton.disabled = true;
  boton.classList.add('ocupado');
  try {
    return await fn();
  } catch (e) {
    avisar(e.message, 'error');
  } finally {
    boton.disabled = false;
    boton.classList.remove('ocupado');
  }
}

export function mostrarErrorDeCampo(form, e) {
  form.querySelectorAll('.campo-error').forEach((x) => x.classList.remove('campo-error'));
  const caja = form.querySelector('.error-form');
  if (caja) { caja.textContent = e.message; caja.hidden = false; }
  const campo = e.datos?.campo && form.querySelector(`[name="${CSS.escape(e.datos.campo)}"]`);
  if (campo) {
    campo.closest('.campo')?.classList.add('campo-error');
    campo.focus();
  } else caja?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  if (!caja) avisar(e.message, 'error');
}

export const encabezado = (titulo, volver) => html`
  <header class="cabecera ${volver ? 'cabecera-con-volver' : ''}">
    ${volver ? html`<a class="boton-volver" href="${volver}">${icono('volver')}<span>Volver</span></a>` : ''}
    <h1 tabindex="-1">${titulo}</h1>
  </header>`;

// Los barrios se agrupan por cobertura: el servicio crece por etapas (TP, Actividad 3).
export const opcionesBarrio = (elegido) => {
  const op = (b) => html`<option value="${b.id}" ${b.id === elegido ? new Crudo('selected') : ''}>${b.nombre}</option>`;
  return html`
    <option value="">Elegí tu barrio</option>
    <optgroup label="Ya llegamos">${estado.barrios.filter((b) => b.cubierto).map(op)}</optgroup>
    <optgroup label="Próximamente">${estado.barrios.filter((b) => !b.cubierto).map(op)}</optgroup>`;
};

// ---------- Tamaño de letra (se recuerda en el dispositivo) ----------
export function letra(nivel) {
  if (nivel) { try { localStorage.setItem('vv_letra', nivel); } catch { /* sin almacenamiento */ } }
  let actual = '1';
  try { actual = localStorage.getItem('vv_letra') || '1'; } catch { /* idem */ }
  document.documentElement.dataset.letra = actual;
  return actual;
}

// ---------- Navegación ----------
const pantallas = [];
/** rol: 'cliente' | 'vendedor' | 'publica'. barra: pestaña activa de la barra inferior. */
export function pantalla(patron, opciones, pintar) {
  const nombres = [];
  const regex = new RegExp('^' + patron.replace(/:([a-z]+)/g, (_, n) => (nombres.push(n), '([^/]+)')) + '$');
  pantallas.push({ regex, nombres, pintar, ...opciones });
}

let turno = 0;
let barraActual = null;
let limpiezas = [];
let oyentes = [];
let barras = {};
export function definirBarra(rol, pintarBarra) { barras[rol] = pintarBarra; }

export function repintarBarra() {
  const rol = estado.usuario?.rol;
  const barra = document.getElementById('barra');
  barra.innerHTML = barraActual && barras[rol] ? barras[rol](barraActual).s : '';
  document.body.classList.toggle('con-barra', !!barra.innerHTML);
}

export function ir(hash) {
  if (location.hash === hash) pintarRuta();
  else location.hash = hash;
}

export async function pintarRuta() {
  const camino = location.hash.replace(/^#/, '') || '/';
  const rol = estado.usuario?.rol;
  let hallada = null, params = {};
  for (const p of pantallas) {
    const m = p.regex.exec(camino);
    if (!m || (p.rol !== 'publica' && p.rol !== rol)) continue;
    hallada = p;
    p.nombres.forEach((n, i) => { params[n] = decodeURIComponent(m[i + 1]); });
    break;
  }
  if (!hallada) return ir(rol ? '#/' : '#/ingresar');
  if (hallada.soloSinSesion && rol) return ir('#/');

  const mio = ++turno;
  limpiezas.forEach((f) => f());
  limpiezas = [];
  oyentes = [];
  const raiz = document.getElementById('pantalla');
  barraActual = hallada.barra || null;
  repintarBarra();
  document.body.dataset.rol = hallada.rol === 'publica' ? 'publica' : rol;

  const nueva = document.createElement('main');
  nueva.className = 'pantalla';
  nueva.innerHTML = '<p class="cargando" role="status">Cargando…</p>';
  const ctx = {
    params,
    raiz: nueva,
    vigente: () => mio === turno,
    alSalir: (f) => limpiezas.push(f),
    alAviso: (f) => oyentes.push(f),
  };
  raiz.replaceChildren(nueva);
  window.scrollTo(0, 0);
  try {
    await hallada.pintar(ctx);
    if (mio !== turno) return;
    nueva.querySelector('h1')?.focus({ preventScroll: true });
  } catch (e) {
    if (mio !== turno) return;
    nueva.innerHTML = html`
      <div class="vacio">
        <p class="vacio-titulo">No pudimos mostrar esta pantalla</p>
        <p>${e.message}</p>
        <button type="button" class="boton boton-principal" id="reintentar">Probar de nuevo</button>
        <a class="boton boton-claro" href="#/">Ir al inicio</a>
      </div>`.s;
    nueva.querySelector('#reintentar').addEventListener('click', pintarRuta);
  }
}

// ---------- Avisos en vivo desde el servidor ----------
let canal = null;
const oyentesGlobales = [];
export function alAvisoGlobal(f) { oyentesGlobales.push(f); }
function repartir(ev) {
  oyentesGlobales.forEach((f) => f(ev));
  oyentes.forEach((f) => f(ev));
}
export function conectarAvisos() {
  canal?.close();
  canal = null;
  if (!estado.usuario) return;
  canal = new EventSource('/api/avisos');
  canal.addEventListener('pedido', (e) => repartir({ tipo: 'pedido', ...JSON.parse(e.data) }));
  // Si la conexión se cortó y volvió (en internet pasa cada tanto), las listas se ponen al día.
  let seCorto = false;
  canal.addEventListener('error', () => { seCorto = true; });
  canal.addEventListener('open', () => { if (seCorto) repartir({ tipo: 'reconectado' }); seCorto = false; });
}
// En internet (Vercel) los avisos en vivo pueden no llegar desde otra copia del servidor:
// las pantallas de pedidos se ponen al día solas cada 8 segundos.
setInterval(() => {
  if (estado.sondeo && estado.usuario && document.visibilityState === 'visible') repartir({ tipo: 'sondeo' });
}, 8000);
// Al volver a la app (pantalla desbloqueada, otra pestaña) se refresca por si se perdió algún aviso.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && estado.usuario) {
    if (canal?.readyState === EventSource.CLOSED) conectarAvisos();
    repartir({ tipo: 'despertar' });
  }
});

export async function cargarInicio() {
  const d = await api('GET', '/inicio');
  const { usuario, ...resto } = d;
  Object.assign(estado, resto, { usuario });
  conectarAvisos();
}

export async function salir() {
  try { await api('POST', '/salir'); } catch { /* se sale igual */ }
  estado.usuario = null;
  conectarAvisos();
  ir('#/ingresar');
}

// Sonido corto para avisar de un pedido nuevo (sin archivos de audio).
export function campanita() {
  try {
    const C = window.AudioContext || window.webkitAudioContext;
    const ctx = new C();
    [880, 1175].forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f;
      o.connect(g); g.connect(ctx.destination);
      const t = ctx.currentTime + i * 0.18;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      o.start(t); o.stop(t + 0.4);
    });
    navigator.vibrate?.([120, 80, 120]);
  } catch { /* si el navegador no deja sonar, no pasa nada */ }
}
