// Pantallas de quien compra. Pensadas también para adultos mayores (TP: "atención personalizada"):
// letra grande, botones con texto, una tarea por pantalla, y la opción de escribir o dictar la lista como en un papelito.
import {
  pantalla, definirBarra, repintarBarra, alAvisoGlobal, html, api, estado, ir, icono, plato, encabezado, avisar, confirmar, dialogo,
  en, ocupado, pesos, hora, cuando, telefono, enlaceWhatsapp, plural, idNuevo, opcionesBarrio, mostrarErrorDeCampo, letra, salir, campanita,
} from './nucleo.js';

const ACTIVOS = ['recibido', 'asignado', 'comprando', 'en_camino'];
const Voz = window.SpeechRecognition || window.webkitSpeechRecognition;
let enCursoCantidad = 0;

// ---------- El pedido que se está armando (queda guardado en el celular hasta confirmarlo) ----------
const clave = () => `etp_pedido_${estado.usuario.id}`;
let memoria = null;
function leer() {
  if (memoria) return memoria;
  try {
    const c = JSON.parse(localStorage.getItem(clave()));
    memoria = c && Array.isArray(c.items) ? c : null;
  } catch { memoria = null; }
  return memoria || (memoria = { items: [], idem: idNuevo() });
}
function guardar(c) {
  memoria = c;
  try { localStorage.setItem(clave(), JSON.stringify(c)); } catch { /* sin almacenamiento: vive mientras la pantalla esté abierta */ }
  repintarBarra();
}
function vaciar() {
  memoria = { items: [], idem: idNuevo() };
  try { localStorage.removeItem(clave()); } catch { /* idem */ }
  repintarBarra();
}
const unidades = (c) => c.items.reduce((s, i) => s + i.cantidad, 0);
const estimado = (c) => c.items.reduce((s, i) => s + (i.precio_ref || 0) * i.cantidad, 0);
const llave = (it) => (it.producto_id ? `p${it.producto_id}` : `t${it.texto.toLowerCase()}`);
const nombreProducto = (p) => `${p.nombre}${p.presentacion ? ` ${p.presentacion}` : ''}`;

function sumar(it, delta) {
  const c = leer();
  const k = llave(it);
  const ya = c.items.find((x) => llave(x) === k);
  if (ya) ya.cantidad = Math.max(0, Math.min(20, ya.cantidad + delta));
  else if (delta > 0) c.items.push({ ...it, cantidad: Math.min(20, delta) });
  c.items = c.items.filter((x) => x.cantidad > 0);
  c.idem = idNuevo(); // el pedido cambió: es una confirmación nueva
  guardar(c);
  return c.items.find((x) => llave(x) === k)?.cantidad || 0;
}
const cantidadDe = (it) => leer().items.find((x) => llave(x) === llave(it))?.cantidad || 0;
const desdeProducto = (p) => ({ producto_id: p.id, texto: nombreProducto(p), emoji: p.emoji, precio_ref: p.precio_ref, categoria: p.categoria });

// ---------- Barra inferior: cuatro secciones con su nombre escrito, y el pedido flotando arriba ----------
definirBarra('cliente', (activa) => {
  const c = leer();
  const n = unidades(c);
  const pestana = (id, href, ic, texto, globo) => html`
    <a href="${href}" class="pestana ${activa === id ? 'activa' : ''}" ${activa === id ? html`aria-current="page"` : ''}>
      ${icono(ic)}<span>${texto}</span>
      ${globo ? html`<span class="globo">${globo}<span class="oculto"> en curso</span></span>` : ''}
    </a>`;
  return html`
    ${n && activa !== 'pedido' ? html`<a class="flotante-pedido" href="#/mi-pedido">
      <span class="flotante-cant">${n}</span>
      <span class="flotante-texto">Ver mi pedido</span>
      <span class="flotante-total">aprox. ${pesos(estimado(c))}</span></a>` : ''}
    <div class="pestanas">
      ${pestana('inicio', '#/', 'casa', 'Inicio')}
      ${pestana('listas', '#/listas', 'lista', 'Mis listas')}
      ${pestana('pedidos', '#/pedidos', 'bolsa', 'Mis pedidos', enCursoCantidad || '')}
      ${pestana('cuenta', '#/cuenta', 'persona', 'Mi cuenta')}
    </div>`;
});

async function traerPedidos() {
  const { pedidos } = await api('GET', '/mis-pedidos');
  enCursoCantidad = pedidos.filter((p) => ACTIVOS.includes(p.estado)).length;
  repintarBarra();
  return pedidos;
}

// ---------- Textos de estado ----------
const fmtFecha = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const fechaLarga = (f) => fmtFecha.format(new Date(`${f}T12:00:00Z`));
function titular(p) {
  const rep = p.repartidor?.nombre?.split(' ')[0];
  switch (p.estado) {
    case 'programado': return { tono: 'espera', dibujo: '📅', corto: `Programado: ${fechaLarga(p.fecha_entrega)}`, titulo: 'Tu compra está programada', detalle: `Te la llevamos el ${fechaLarga(p.fecha_entrega)}, ${p.franja_nombre.toLowerCase()} hs.` };
    case 'recibido': return { tono: 'espera', dibujo: '🕐', corto: 'Buscando repartidor', titulo: 'Recibimos tu pedido', detalle: 'El sistema le está avisando a un repartidor de tu zona. No hace falta que hagas nada.' };
    case 'asignado': return { tono: 'marcha', dibujo: '🛵', corto: `${rep} va al comercio`, titulo: `${rep} tomó tu pedido`, detalle: `Va a comprar a ${p.comercio.nombre}.` };
    case 'comprando': return { tono: 'marcha', dibujo: '🛒', corto: `${rep} está comprando`, titulo: `${rep} está comprando tus cosas`, detalle: `En ${p.comercio.nombre}. Ya tiene ${p.comprados} de ${p.items.length} productos.` };
    case 'en_camino': return { tono: 'marcha', dibujo: '🛵', corto: 'Tu pedido está en camino', titulo: 'Tu pedido está en camino', detalle: `${rep} ya salió para tu casa.` };
    case 'entregado': return { tono: 'hecho', dibujo: '🏠', corto: 'Entregado', titulo: '¡Pedido entregado!', detalle: `Lo recibiste ${cuando(p.entregado_en)}.` };
    default: return { tono: 'no', dibujo: '✖️', corto: 'Cancelado', titulo: 'Este pedido se canceló', detalle: p.motivo || 'No se te cobró nada.' };
  }
}
const AVISO_ESTADO = {
  asignado: 'Un repartidor tomó tu pedido.',
  comprando: 'El repartidor llegó al comercio y está comprando.',
  en_camino: 'Tu pedido está en camino.',
  entregado: 'Tu pedido fue entregado. ¡Gracias por comprar con nosotros!',
  cancelado: 'Tu pedido se canceló.',
};
let ultimoPropio = null;
alAvisoGlobal((ev) => {
  if (estado.usuario?.rol !== 'cliente' || ev.tipo !== 'pedido') return;
  if (AVISO_ESTADO[ev.estado] && !ev.progreso && !ev.oferta && ev.estado !== ultimoPropio) {
    avisar(AVISO_ESTADO[ev.estado]);
    campanita();
  }
  ultimoPropio = null;
  traerPedidos().catch(() => {});
});

// ---------- Fila de producto con botón Agregar / cantidad ----------
function control(it) {
  const n = cantidadDe(it);
  const k = llave(it);
  return n
    ? html`<div class="cantidad cantidad-chica" role="group" aria-label="Cantidad de ${it.texto}" data-llave="${k}">
        <button type="button" class="boton-redondo" data-menos aria-label="Uno menos">${icono('menos')}</button>
        <strong aria-live="polite">${n}</strong>
        <button type="button" class="boton-redondo" data-mas aria-label="Uno más" ${n >= 20 ? html`disabled` : ''}>${icono('mas')}</button>
      </div>`
    : html`<button type="button" class="boton boton-agregar" data-mas data-llave="${k}">${icono('mas')}<span>Agregar</span></button>`;
}
const catalogo = new Map(); // productos vistos en pantalla, por llave
function filaProducto(p) {
  const it = desdeProducto(p);
  catalogo.set(llave(it), it);
  return html`
    <li class="producto" data-fila="${llave(it)}">
      ${plato(p, 'plato-p')}
      <span class="producto-texto"><strong>${p.nombre}</strong><span>${p.presentacion}</span></span>
      <span class="producto-precio">aprox. ${pesos(p.precio_ref)}</span>
      <span class="producto-control">${control(it)}</span>
    </li>`;
}
/** Botones Agregar / + / − de cualquier lista de productos en pantalla. */
function activarControles(raiz, alCambiar) {
  en(raiz, 'click', '[data-mas], [data-menos]', (_, b) => {
    const k = b.closest('[data-llave]').dataset.llave;
    const it = catalogo.get(k) || leer().items.find((x) => llave(x) === k);
    if (!it) return;
    sumar(it, 'mas' in b.dataset ? 1 : -1);
    const fila = raiz.querySelector(`[data-fila="${CSS.escape(k)}"] .producto-control`);
    if (fila) {
      fila.innerHTML = control(it).s;
      fila.querySelector('button')?.focus();
    }
    alCambiar?.();
  });
}

// ---------- Inicio ----------
pantalla('/', { rol: 'cliente', barra: 'inicio' }, async ({ raiz, vigente, alAviso }) => {
  const u = estado.usuario;
  const [pedidos, { listas }, { productos: frecuentes }] = await Promise.all([
    traerPedidos(), api('GET', '/listas'), api('GET', '/productos/frecuentes'),
  ]);
  if (!vigente()) return;
  function pintar(pedidosActuales) {
    const activos = pedidosActuales.filter((p) => ACTIVOS.includes(p.estado));
    const proximo = pedidosActuales.filter((p) => p.estado === 'programado').sort((a, b) => a.fecha_entrega.localeCompare(b.fecha_entrega))[0];
    raiz.innerHTML = html`
      <header class="portada-inicio">
        <a class="direccion-pill" href="#/cuenta">
          ${icono('pin')}<span><small>Entregar en</small><strong>${u.direccion}</strong></span>${icono('abajo')}
        </a>
        <h1 tabindex="-1">Hola, ${u.nombre.split(' ')[0]}. ¿Qué necesitás?</h1>
        <form class="buscador" role="search" id="f-buscar">
          <label for="q" class="oculto">Buscá un producto</label>
          <div class="buscador-caja">${icono('lupa')}<input id="q" type="search" enterkeyhint="search" autocomplete="off" maxlength="80" placeholder="Leche, yerba, papas…"></div>
          <button type="submit" class="boton boton-naranja">Buscar</button>
        </form>
      </header>
      ${u.cubierto ? '' : html`
        <section class="aviso-cobertura">
          <strong>Todavía no llegamos a ${u.barrio}</strong>
          <p>${estado.app} crece por etapas: empezamos por la zona inicial y vamos sumando barrios. Ya quedaste en la lista y te avisamos cuando lleguemos.</p>
        </section>`}
      ${activos.map((p) => {
        const t = titular(p);
        return html`<a class="en-curso" href="#/pedido/${p.id}">
          <span class="en-curso-dibujo" aria-hidden="true">${t.dibujo}</span>
          <span><strong>${t.corto}</strong><span>Pedido ${p.id}. Tocá para ver cómo viene</span></span>${icono('derecha')}</a>`;
      })}
      ${proximo ? html`<a class="proxima" href="#/pedido/${proximo.id}">${icono('calendario')}
        <span><strong>Próxima entrega programada</strong><span>${fechaLarga(proximo.fecha_entrega)}, ${proximo.franja_nombre.toLowerCase()} hs</span></span>${icono('derecha')}</a>` : ''}

      <a class="accion-grande" href="#/escribir">
        <span class="accion-dibujo" aria-hidden="true">📝</span>
        <span><strong>Escribí o dictá tu lista</strong><span>Como en un papelito: "2 leches, yerba, 1 kg de papa".</span></span>
        ${icono('derecha')}
      </a>

      ${listas.length ? html`
        <section class="seccion" aria-labelledby="t-listas">
          <h2 id="t-listas" class="titulo-seccion">Tus listas</h2>
          ${listas.slice(0, 2).map((l) => html`
            <article class="lista-tarjeta">
              <div><strong>${l.nombre}</strong><span>${plural(l.items.length, 'producto', 'productos')} · aprox. ${pesos(l.estimado)}</span>
                <span class="lista-emojis" aria-hidden="true">${l.items.slice(0, 8).map((i) => i.emoji).join(' ')}</span></div>
              <button type="button" class="boton boton-principal" data-pedir-lista="${l.id}">Pedir esta lista</button>
            </article>`)}
          ${listas.length > 2 ? html`<a class="enlace-accion" href="#/listas">Ver todas mis listas ${icono('derecha')}</a>` : ''}
        </section>` : ''}

      ${frecuentes.length ? html`
        <section class="seccion" aria-labelledby="t-siempre">
          <h2 id="t-siempre" class="titulo-seccion">Lo que comprás siempre</h2>
          <ul class="productos">${frecuentes.slice(0, 6).map(filaProducto)}</ul>
        </section>` : ''}

      <section class="seccion" aria-labelledby="t-cat">
        <h2 id="t-cat" class="titulo-seccion">Buscá por sección</h2>
        <div class="categorias">
          ${estado.categorias.map((c) => html`<a class="categoria" href="#/seccion/${c.id}">
            ${plato({ emoji: c.emoji, categoria: c.id }, 'categoria-dibujo')}<span>${c.nombre}</span></a>`)}
        </div>
      </section>`.s;
  }
  pintar(pedidos);
  activarControles(raiz);
  raiz.addEventListener('submit', (e) => {
    if (e.target.id !== 'f-buscar') return;
    e.preventDefault();
    const t = raiz.querySelector('#q').value.trim();
    if (t) ir(`#/buscar/${encodeURIComponent(t)}`);
  });
  en(raiz, 'click', '[data-pedir-lista]', (_, b) => pedirLista(listas.find((l) => String(l.id) === b.dataset.pedirLista)));
  alAviso(async (ev) => { if (ev.tipo === 'sondeo') return; try { const p = await traerPedidos(); if (vigente()) pintar(p); } catch { /* se reintenta */ } });
});

async function pedirLista(l) {
  const c = leer();
  if (c.items.length && !await confirmar({ titulo: 'Ya tenés productos en tu pedido', texto: `¿Querés sumar los de "${l.nombre}" a los que ya elegiste?`, si: 'Sí, sumarlos', no: 'No, volver' })) return;
  for (const i of l.items) {
    if (i.producto_id && i.activo === false) continue;
    sumar(i.producto_id ? { producto_id: i.producto_id, texto: `${i.nombre} ${i.presentacion}`.trim(), emoji: i.emoji, precio_ref: i.precio_ref } : { texto: i.texto, emoji: '📝' }, i.cantidad);
  }
  const actual = leer();
  actual.lista_id = l.id;
  guardar(actual);
  avisar(`Agregamos "${l.nombre}" a tu pedido.`);
  ir('#/mi-pedido');
}

// ---------- Secciones y búsqueda ----------
pantalla('/seccion/:id', { rol: 'cliente', barra: 'inicio' }, async ({ raiz, params }) => {
  const c = estado.categorias.find((x) => x.id === params.id);
  if (!c) return ir('#/');
  const { productos } = await api('GET', `/productos?categoria=${encodeURIComponent(c.id)}`);
  raiz.innerHTML = html`${encabezado(`${c.emoji} ${c.nombre}`, '#/')}
    <ul class="productos">${productos.map(filaProducto)}</ul>`.s;
  activarControles(raiz);
});

pantalla('/buscar/:q', { rol: 'cliente', barra: 'inicio' }, async ({ raiz, params }) => {
  const t = params.q.slice(0, 80);
  const { productos } = await api('GET', `/productos?q=${encodeURIComponent(t)}`);
  raiz.innerHTML = html`${encabezado(`Buscaste «${t}»`, '#/')}
    ${productos.length ? html`<ul class="productos">${productos.map(filaProducto)}</ul>` : ''}
    <section class="tarjeta">
      <p>${productos.length ? '¿No es lo que buscabas?' : 'No lo tenemos en la lista de productos.'} Igual lo podés pedir: el repartidor lo busca en el comercio.</p>
      <button type="button" class="boton boton-claro" id="agregar-texto">${icono('mas')}<span>Agregar «${t}» escrito así</span></button>
    </section>`.s;
  activarControles(raiz);
  raiz.querySelector('#agregar-texto').addEventListener('click', () => {
    sumar({ texto: t.charAt(0).toUpperCase() + t.slice(1), emoji: '📝' }, 1);
    avisar(`Agregamos «${t}» a tu pedido.`);
  });
});

// ---------- Escribir o dictar la lista ----------
let borrador = '';
pantalla('/escribir', { rol: 'cliente', barra: 'inicio' }, ({ raiz, alSalir }) => {
  raiz.innerHTML = html`
    ${encabezado('Escribí tu lista', '#/')}
    <p class="bajada">Escribí un producto por renglón, como en un papelito. También podés dictarla.</p>
    <form class="formulario" id="f-lista">
      <label for="texto" class="oculto">Tu lista</label>
      <textarea id="texto" rows="8" maxlength="2000" class="papelito" placeholder="2 leches&#10;yerba&#10;1 kg de papa&#10;pan&#10;remedio para la presión">${borrador}</textarea>
      <div class="fila-botones">
        ${Voz ? html`<button type="button" class="boton boton-claro" id="dictar">${icono('mic')}<span>Dictar mi lista</span></button>` : ''}
        <button type="submit" class="boton boton-principal">Revisar mi lista</button>
      </div>
    </form>
    <div id="resultado" aria-live="polite"></div>`.s;
  const area = raiz.querySelector('#texto');
  area.addEventListener('input', () => { borrador = area.value; });
  const resultado = raiz.querySelector('#resultado');
  let renglones = [];

  function pintar() {
    resultado.innerHTML = html`
      <section class="seccion">
        <h2 class="titulo-seccion">Así entendimos tu lista</h2>
        <ul class="renglones-lista">
          ${renglones.map((r, i) => html`
            <li class="${r.usar ? 'encontrado' : 'a-mano'}">
              ${r.usar ? plato(r.producto, 'plato-p') : plato({ emoji: '📝', categoria: 'almacen' }, 'plato-p')}
              <span class="producto-texto">
                <strong>${r.cantidad} × ${r.usar ? nombreProducto(r.producto) : r.texto}</strong>
                <span>${r.usar ? `Escribiste: «${r.texto}» · aprox. ${pesos(r.producto.precio_ref)}` : 'Lo busca el repartidor en el comercio'}</span>
              </span>
              ${r.producto ? html`<button type="button" class="boton boton-texto" data-alternar="${i}">${r.usar ? 'No es esto' : 'Usar sugerencia'}</button>` : ''}
            </li>`)}
        </ul>
        <button type="button" class="boton boton-principal boton-grande" id="agregar-todo">Agregar todo a mi pedido</button>
      </section>`.s;
  }
  raiz.querySelector('#f-lista').addEventListener('submit', async (e) => {
    e.preventDefault();
    const boton = e.target.querySelector('[type=submit]');
    await ocupado(boton, async () => {
      if (area.value.trim().length < 2) throw new Error('Escribí al menos un producto.');
      renglones = (await api('POST', '/lista/interpretar', { texto: area.value })).renglones.map((r) => ({ ...r, usar: !!r.producto }));
      pintar();
      resultado.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });
  en(resultado, 'click', '[data-alternar]', (_, b) => { const r = renglones[Number(b.dataset.alternar)]; r.usar = !r.usar; pintar(); });
  en(resultado, 'click', '#agregar-todo', () => {
    for (const r of renglones) {
      sumar(r.usar ? desdeProducto(r.producto) : { texto: r.texto.charAt(0).toUpperCase() + r.texto.slice(1), emoji: '📝' }, r.cantidad);
    }
    borrador = '';
    avisar(`Agregamos ${plural(renglones.length, 'producto', 'productos')} a tu pedido.`);
    ir('#/mi-pedido');
  });

  const dictar = raiz.querySelector('#dictar');
  if (dictar) {
    let rec = null;
    dictar.addEventListener('click', () => {
      if (rec) { rec.stop(); return; }
      rec = new Voz();
      rec.lang = 'es-AR';
      rec.continuous = true;
      rec.interimResults = false;
      dictar.classList.add('escuchando');
      dictar.querySelector('span').textContent = 'Te escucho… tocá para terminar';
      rec.onresult = (ev) => {
        const nuevo = [...ev.results].slice(ev.resultIndex).map((r) => r[0].transcript.trim()).join('\n');
        area.value = `${area.value.trim()}${area.value.trim() ? '\n' : ''}${nuevo.replace(/,\s*/g, '\n')}`;
        borrador = area.value;
      };
      rec.onerror = () => avisar('No te escuchamos bien. Probá de nuevo o escribí la lista.', 'error');
      rec.onend = () => { rec = null; dictar.classList.remove('escuchando'); dictar.querySelector('span').textContent = 'Dictar mi lista'; };
      rec.start();
    });
    alSalir(() => rec?.abort());
  }
});

// ---------- Mi pedido: revisar los productos ----------
pantalla('/mi-pedido', { rol: 'cliente', barra: 'pedido' }, ({ raiz }) => {
  function pintar() {
    const c = leer();
    if (!c.items.length) {
      raiz.innerHTML = html`${encabezado('Mi pedido', '#/')}
        <div class="vacio"><span class="vacio-dibujo" aria-hidden="true">🛒</span>
          <p class="vacio-titulo">Tu pedido está vacío</p>
          <p>Buscá productos, pedí una de tus listas o escribí lo que necesitás.</p>
          <a class="boton boton-principal boton-grande" href="#/">Empezar a comprar</a></div>`.s;
      return;
    }
    const sinPrecio = c.items.filter((i) => !i.precio_ref).length;
    raiz.innerHTML = html`
      ${encabezado('Mi pedido', '#/')}
      <ul class="productos">
        ${c.items.map((it) => html`
          <li class="producto" data-fila="${llave(it)}">
            ${plato(it, 'plato-p')}
            <span class="producto-texto"><strong>${it.texto}</strong></span>
            <span class="producto-precio">${it.precio_ref ? `aprox. ${pesos(it.precio_ref * it.cantidad)}` : 'Lo busca el repartidor'}</span>
            <span class="producto-control">${control(it)}</span>
          </li>`)}
      </ul>
      <form class="agregar-a-mano" id="f-mano">
        <label for="mano">¿Te falta algo que no está en la lista?</label>
        <div class="con-boton"><input id="mano" maxlength="80" placeholder="Por ejemplo: pilas AA"><button class="boton boton-claro" type="submit">Agregar</button></div>
      </form>
      <dl class="cuenta">
        <div><dt>Productos (aproximado)</dt><dd>${pesos(estimado(c))}</dd></div>
        ${sinPrecio ? html`<div><dt>${plural(sinPrecio, 'producto escrito a mano', 'productos escritos a mano')}</dt><dd>según el ticket</dd></div>` : ''}
      </dl>
      <p class="ayuda">Los precios son de referencia. El total final sale del ticket del comercio donde compra el repartidor.</p>
      <div class="fila-botones">
        <button type="button" class="boton boton-claro" id="guardar-lista">${icono('lista')}<span>Guardar como lista</span></button>
        <button type="button" class="boton boton-texto" id="vaciar">Vaciar el pedido</button>
      </div>
      <div class="barra-accion">
        <a class="boton boton-principal boton-accion" href="#/confirmar"><span>Continuar</span><span>${plural(unidades(c), 'producto', 'productos')}</span></a>
      </div>`.s;
  }
  pintar();
  activarControles(raiz, () => { if (!leer().items.length) pintar(); else raiz.querySelector('.cuenta dd').textContent = pesos(estimado(leer())); });
  raiz.addEventListener('submit', (e) => {
    if (e.target.id !== 'f-mano') return;
    e.preventDefault();
    const t = e.target.mano.value.trim();
    if (t.length < 2) return;
    sumar({ texto: t.charAt(0).toUpperCase() + t.slice(1), emoji: '📝' }, 1);
    pintar();
  });
  en(raiz, 'click', '#vaciar', async () => {
    if (await confirmar({ titulo: '¿Vaciar el pedido?', texto: 'Se quitan todos los productos que elegiste.', si: 'Sí, vaciar', no: 'No, dejarlo', peligro: true })) { vaciar(); pintar(); }
  });
  en(raiz, 'click', '#guardar-lista', async (_, b) => {
    const nombre = await dialogo({
      titulo: 'Guardar como lista',
      cuerpo: html`<p>La próxima vez la pedís con un toque.</p><div class="campo"><label for="nombre-lista">Nombre de la lista</label><input id="nombre-lista" maxlength="40" value="Compra de la semana"></div>`,
      botones: [{ texto: 'Guardar', clase: 'boton-principal', antes: (d) => d.querySelector('#nombre-lista').value.trim() || false }, { texto: 'Volver', valor: null }],
    });
    if (!nombre) return;
    ocupado(b, async () => {
      await api('POST', '/listas', { nombre, items: leer().items.map((i) => (i.producto_id ? { producto_id: i.producto_id, cantidad: i.cantidad } : { texto: i.texto, cantidad: i.cantidad })) });
      avisar(`Guardamos la lista "${nombre}".`);
    });
  });
});

// ---------- Confirmar: cuándo, cómo pagar y qué hacer si falta algo ----------
const fmtDiaCorto = new Intl.DateTimeFormat('es-AR', { weekday: 'short', day: 'numeric', timeZone: 'UTC' });
function proximosDias() {
  const hoy = new Date();
  const base = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(hoy);
  return [...Array(8)].map((_, i) => {
    const d = new Date(`${base}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    const f = d.toISOString().slice(0, 10);
    return { fecha: f, texto: i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : fmtDiaCorto.format(d).replace('.', '') };
  });
}

pantalla('/confirmar', { rol: 'cliente', barra: 'pedido' }, ({ raiz }) => {
  const c = leer();
  if (!c.items.length) return ir('#/mi-pedido');
  const u = estado.usuario;
  c.op = { cuando: 'ya', fecha: proximosDias()[1].fecha, franja: 'manana', repetir: '', medio: 'efectivo', si_falta: 'reemplazar', nota: '', ...(c.op || {}) };
  const op = c.op;
  const guardarOp = () => guardar(c);

  function pintar() {
    const compra = estimado(c);
    const cargo = Math.round(compra * estado.cobro.cargo);
    const total = compra + estado.cobro.envio + cargo;
    raiz.innerHTML = html`
      ${encabezado('Confirmar pedido', '#/mi-pedido')}
      <fieldset class="eleccion">
        <legend>¿Cuándo lo querés?</legend>
        <label class="opcion"><input type="radio" name="cuando" value="ya" ${op.cuando === 'ya' ? html`checked` : ''}>
          <span><strong>Lo antes posible</strong><span>Suele llegar en una hora, más o menos</span></span></label>
        <label class="opcion"><input type="radio" name="cuando" value="dia" ${op.cuando === 'dia' ? html`checked` : ''}>
          <span><strong>Elijo el día y el horario</strong><span>Entregas programadas</span></span></label>
      </fieldset>
      ${op.cuando === 'dia' ? html`
        <section class="tarjeta programar">
          <p class="titulo-chico">Día</p>
          <div class="dias" role="group" aria-label="Día de entrega">
            ${proximosDias().map((d) => html`<button type="button" class="chip" data-fecha="${d.fecha}" aria-pressed="${op.fecha === d.fecha}">${d.texto}</button>`)}
          </div>
          <p class="titulo-chico">Horario</p>
          <div class="dias" role="group" aria-label="Horario">
            ${estado.franjas.map((f) => html`<button type="button" class="chip" data-franja="${f.id}" aria-pressed="${op.franja === f.id}">${f.nombre} hs</button>`)}
          </div>
          <p class="titulo-chico">${icono('repetir')} ¿Querés que se repita?</p>
          <div class="dias" role="group" aria-label="Repetir">
            ${[['', 'Solo esta vez'], ['semanal', 'Cada semana'], ['quincenal', 'Cada 15 días']].map(([v, t]) => html`<button type="button" class="chip" data-repetir="${v}" aria-pressed="${op.repetir === v}">${t}</button>`)}
          </div>
          ${op.repetir ? html`<p class="nota">${icono('calendario')}<span>Te llevamos esta misma compra ${op.repetir === 'semanal' ? 'todas las semanas' : 'cada 15 días'}. La podés pausar cuando quieras desde "Mis listas".</span></p>` : ''}
        </section>` : ''}

      <fieldset class="eleccion">
        <legend>Si no hay algún producto…</legend>
        ${estado.si_falta.map((s) => html`<label class="opcion"><input type="radio" name="si_falta" value="${s.id}" ${op.si_falta === s.id ? html`checked` : ''}><span><strong>${s.nombre}</strong></span></label>`)}
      </fieldset>

      <fieldset class="eleccion">
        <legend>¿Cómo pagás?</legend>
        ${estado.medios.map((m) => html`<label class="opcion"><input type="radio" name="medio" value="${m.id}" ${op.medio === m.id ? html`checked` : ''}><span><strong>${m.nombre}</strong>
          ${['transferencia', 'billetera'].includes(m.id) ? html`<span>Te pasamos el alias cuando sepamos el total del ticket</span>` : ''}</span></label>`)}
      </fieldset>

      <div class="tarjeta direccion">
        <p class="titulo-chico">${icono('pin')} Te lo llevamos a</p>
        <p><strong>${u.direccion}</strong>, ${u.barrio}</p>
        ${u.referencia ? html`<p class="ayuda">${u.referencia}</p>` : ''}
        <a class="boton boton-claro boton-chico" href="#/cuenta">Cambiar la dirección</a>
      </div>
      <div class="campo">
        <label for="nota">¿Querés aclarar algo? (si querés)</label>
        <textarea id="nota" rows="2" maxlength="200" placeholder="Por ejemplo: la leche, que sea en sachet">${op.nota}</textarea>
      </div>

      <dl class="cuenta">
        <div><dt>Productos (aproximado)</dt><dd>${pesos(compra)}</dd></div>
        <div><dt>Envío</dt><dd>${pesos(estado.cobro.envio)}</dd></div>
        <div><dt>Servicio (${Math.round(estado.cobro.cargo * 100)}% de la compra)</dt><dd>${pesos(cargo)}</dd></div>
        <div class="cuenta-total"><dt>Total aproximado</dt><dd>${pesos(total)}</dd></div>
      </dl>
      <p class="ayuda">No ganamos sobre la mercadería: pagás lo que dice el ticket del comercio, más el envío y el servicio.</p>
      <p class="error-form" role="alert" hidden></p>
      <div class="barra-accion">
        <button type="button" class="boton boton-principal boton-accion" id="confirmar"><span>Confirmar pedido</span><span>aprox. ${pesos(total)}</span></button>
      </div>`.s;
  }
  pintar();
  en(raiz, 'change', 'input[name=cuando]', (_, i) => { op.cuando = i.value; guardarOp(); pintar(); });
  en(raiz, 'change', 'input[name=si_falta]', (_, i) => { op.si_falta = i.value; guardarOp(); });
  en(raiz, 'change', 'input[name=medio]', (_, i) => { op.medio = i.value; guardarOp(); });
  en(raiz, 'input', '#nota', (_, t) => { op.nota = t.value; guardarOp(); });
  en(raiz, 'click', '[data-fecha]', (_, b) => { op.fecha = b.dataset.fecha; guardarOp(); pintar(); });
  en(raiz, 'click', '[data-franja]', (_, b) => { op.franja = b.dataset.franja; guardarOp(); pintar(); });
  en(raiz, 'click', '[data-repetir]', (_, b) => { op.repetir = b.dataset.repetir; guardarOp(); pintar(); });
  en(raiz, 'click', '#confirmar', (_, boton) => ocupado(boton, async () => {
    try {
      const { pedido } = await api('POST', '/pedidos', {
        idem: c.idem, lista_id: c.lista_id,
        items: c.items.map((i) => (i.producto_id ? { producto_id: i.producto_id, cantidad: i.cantidad } : { texto: i.texto, cantidad: i.cantidad })),
        cuando: op.cuando === 'ya' ? { tipo: 'ya' } : { tipo: 'dia', fecha: op.fecha, franja: op.franja },
        repetir: op.cuando === 'dia' && op.repetir ? op.repetir : null,
        medio_pago: op.medio, si_falta: op.si_falta, nota: op.nota,
      });
      vaciar();
      recienHecho = pedido.id;
      ir(`#/pedido/${pedido.id}`);
    } catch (e) {
      const caja = raiz.querySelector('.error-form');
      caja.textContent = e.message;
      caja.hidden = false;
      caja.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }));
});
let recienHecho = null;

// ---------- Seguimiento en tiempo real ----------
function pasos(p) {
  const orden = [
    ['recibido', 'Recibimos tu pedido'],
    ['asignado', p.repartidor ? `${p.repartidor.nombre.split(' ')[0]} lo tomó` : 'Un repartidor lo toma'],
    ['comprando', `Compra en ${p.comercio.nombre}`],
    ['en_camino', 'En camino a tu casa'],
    ['entregado', 'Entregado'],
  ];
  const actual = orden.findIndex(([e]) => e === p.estado);
  return orden.map(([e, texto], i) => {
    const ev = [...p.eventos].reverse().find((x) => x.estado === e);
    return { texto, hecho: i <= actual, actual: i === actual, hora: ev && i <= actual ? hora(ev.creado_en) : '' };
  });
}
const ESTADO_ITEM = { comprado: ['✓', 'Comprado'], falta: ['✗', 'No había'], reemplazo: ['↔', 'Reemplazado'], pendiente: ['', ''] };

function bloquePago(p) {
  if (p.estado === 'cancelado' || p.estado === 'programado') return '';
  const medio = estado.medios.find((m) => m.id === p.medio_pago)?.nombre;
  if (p.pago_estado === 'cobrado') return html`<div class="pago pago-ok">${icono('check')}<p><strong>Pago registrado</strong><span>${pesos(p.total)} · ${medio}</span></p></div>`;
  if (['efectivo', 'tarjeta'].includes(p.medio_pago)) {
    return html`<div class="pago">${icono('billete')}<p><strong>${p.compra_real != null ? `Pagás ${pesos(p.total)}` : 'Pagás al recibir'}</strong><span>${medio}${p.compra_real == null ? '. El total sale del ticket del comercio.' : ''}</span></p></div>`;
  }
  if (p.compra_real == null) return html`<div class="pago">${icono('reloj')}<p><strong>Pagás por ${medio.toLowerCase()}</strong><span>Cuando el repartidor tenga el ticket te mostramos el total y el alias.</span></p></div>`;
  if (p.pago_estado === 'informado') return html`<div class="pago">${icono('reloj')}<p><strong>Avisaste que pagaste ${pesos(p.total)}</strong><span>Operaciones lo confirma en un rato.</span></p></div>`;
  return html`
    <div class="pago pago-transferir">
      <p><strong>Transferí ${pesos(p.total)} a este alias</strong></p>
      <p class="alias">${p.alias_cobro}</p>
      <button type="button" class="boton boton-claro" id="copiar-alias">${icono('copiar')}<span>Copiar el alias</span></button>
      <button type="button" class="boton boton-principal" id="ya-pague">Ya pagué</button>
    </div>`;
}

pantalla('/pedido/:id', { rol: 'cliente', barra: 'pedidos' }, async ({ raiz, params, alAviso, alSalir, vigente }) => {
  let p = (await api('GET', `/pedidos/${encodeURIComponent(params.id)}`)).pedido;
  const nuevo = recienHecho === p.id;
  recienHecho = null;

  function pintar() {
    const t = titular(p);
    const activo = ACTIVOS.includes(p.estado);
    const lista = pasos(p);
    const mostrarPasos = !['cancelado', 'programado'].includes(p.estado);
    raiz.innerHTML = html`
      ${encabezado(`Pedido ${p.id}`, '#/pedidos')}
      ${nuevo ? html`<p class="exito">${icono('check')}<span>${p.estado === 'programado' ? '¡Listo! Tu compra quedó programada.' : '¡Listo! Recibimos tu pedido.'}</span></p>` : ''}
      <section class="estado estado-${t.tono}" aria-live="polite">
        <span class="estado-dibujo" aria-hidden="true">${t.dibujo}</span>
        <h2>${t.titulo}</h2>
        <p>${t.detalle}</p>
        ${mostrarPasos ? html`<div class="progreso-barra" aria-hidden="true">${lista.map((s) => html`<span class="${s.hecho ? 'lleno' : ''} ${s.actual && activo ? 'latido' : ''}"></span>`)}</div>` : ''}
      </section>
      ${mostrarPasos ? html`
        <ol class="pasos">${lista.map((s) => html`<li class="${s.hecho ? 'hecho' : ''} ${s.actual ? 'actual' : ''}">
          <span class="paso-marca">${s.hecho ? icono('check') : ''}</span><span class="paso-texto">${s.texto}</span><span class="paso-hora">${s.hora}</span></li>`)}</ol>` : ''}
      ${p.repartidor && activo ? html`
        <div class="repartidor-fila">${plato({ emoji: '🛵', categoria: 'panaderia' }, 'plato-p')}
          <span><strong>${p.repartidor.nombre}</strong><span>Repartidor independiente · ${p.repartidor.vehiculo}</span></span>
          <a class="boton boton-claro boton-chico" href="tel:+549${p.repartidor.celular}">${icono('telefono')}<span>Llamar</span></a></div>` : ''}
      ${bloquePago(p)}
      <section class="tarjeta">
        <h2 class="titulo-chico">${p.estado === 'comprando' ? `Lo que va comprando (${p.comprados} de ${p.items.length})` : 'Tu lista'}</h2>
        <ul class="items-seguimiento">
          ${p.items.map((i) => html`<li class="item-${i.estado}">
            <span class="item-marca" aria-hidden="true">${ESTADO_ITEM[i.estado][0]}</span>
            <span><strong>${i.cantidad} × ${i.texto}</strong>${i.estado !== 'pendiente' ? html`<span>${ESTADO_ITEM[i.estado][1]}${i.nota ? `: ${i.nota}` : ''}</span>` : ''}</span></li>`)}
        </ul>
        <dl class="cuenta cuenta-plana">
          <div><dt>${p.compra_real != null ? 'Ticket del comercio' : 'Productos (aproximado)'}</dt><dd>${pesos(p.compra_real ?? p.compra_estimada)}</dd></div>
          <div><dt>Envío</dt><dd>${pesos(p.envio)}</dd></div>
          <div><dt>Servicio (6%)</dt><dd>${pesos(p.cargo_servicio)}</dd></div>
          <div class="cuenta-total"><dt>${p.compra_real != null ? 'Total' : 'Total aproximado'}</dt><dd>${pesos(p.total)}</dd></div>
        </dl>
        <p class="dato">${icono('pin')}<span>${p.direccion}, ${p.barrio}</span></p>
        <p class="dato">${icono('canasta')}<span>Compra en ${p.comercio.nombre} (comercio adherido)</span></p>
        ${p.nota ? html`<p class="dato">${icono('chat')}<span>${p.nota}</span></p>` : ''}
      </section>
      ${activo || p.estado === 'programado' ? html`
        <a class="boton boton-claro" href="${enlaceWhatsapp(estado.whatsapp, `Hola, soy ${estado.usuario.nombre}. Te escribo por el pedido ${p.id}.`)}" target="_blank" rel="noopener">${icono('whatsapp')}<span>Hablar con una persona</span></a>
        <p class="ayuda centrado">Atención al cliente: ${telefono(estado.whatsapp)}</p>` : ''}
      ${['programado', 'recibido', 'asignado'].includes(p.estado) ? html`<button type="button" class="boton boton-texto boton-texto-peligro" id="cancelar">Cancelar este pedido</button>` : ''}
      ${['entregado', 'cancelado'].includes(p.estado) ? html`<button type="button" class="boton boton-principal boton-grande" id="repetir">Pedir lo mismo otra vez</button>` : ''}`.s;
  }
  pintar();
  const refrescar = async () => {
    try {
      const r = await api('GET', `/pedidos/${p.id}`);
      if (vigente()) { p = r.pedido; pintar(); }
    } catch { /* se reintenta con el próximo aviso */ }
  };
  alAviso((ev) => { if (ev.tipo === 'despertar' || ev.tipo === 'reconectado' || ev.tipo === 'sondeo' || ev.id === p.id) refrescar(); });
  // Respaldo por si se corta el canal de avisos.
  const reloj = setInterval(() => { if (ACTIVOS.includes(p.estado) && document.visibilityState === 'visible') refrescar(); }, 20000);
  alSalir(() => clearInterval(reloj));

  en(raiz, 'click', '#cancelar', async (_, b) => {
    if (!await confirmar({ titulo: '¿Cancelar el pedido?', texto: 'Todavía no se compró nada, así que no se te cobra.', si: 'Sí, cancelarlo', no: 'No, dejarlo', peligro: true })) return;
    ocupado(b, async () => {
      ultimoPropio = 'cancelado';
      p = (await api('POST', `/pedidos/${p.id}/cancelar`, {})).pedido;
      pintar();
    });
  });
  en(raiz, 'click', '#copiar-alias', async () => {
    try { await navigator.clipboard.writeText(p.alias_cobro); avisar('Alias copiado. Pegalo en tu banco o billetera.'); }
    catch { avisar('Mantené apretado el alias para copiarlo.'); }
  });
  en(raiz, 'click', '#ya-pague', (_, b) => ocupado(b, async () => {
    p = (await api('POST', `/pedidos/${p.id}/pago`, {})).pedido;
    pintar();
    avisar('Le avisamos a operaciones que ya pagaste.');
  }));
  en(raiz, 'click', '#repetir', () => {
    vaciar();
    for (const i of p.items) sumar(i.producto_id ? { producto_id: i.producto_id, texto: i.texto, emoji: i.emoji, precio_ref: i.precio_ref } : { texto: i.texto, emoji: '📝' }, i.cantidad);
    ir('#/mi-pedido');
  });
});

// ---------- Mis pedidos ----------
pantalla('/pedidos', { rol: 'cliente', barra: 'pedidos' }, async ({ raiz, alAviso, vigente }) => {
  async function pintar() {
    const pedidos = await traerPedidos();
    if (!vigente()) return;
    const grupos = [
      ['En curso', pedidos.filter((p) => ACTIVOS.includes(p.estado))],
      ['Programados', pedidos.filter((p) => p.estado === 'programado').reverse()],
      ['Anteriores', pedidos.filter((p) => ['entregado', 'cancelado'].includes(p.estado))],
    ];
    const tarjeta = (p) => {
      const t = titular(p);
      return html`<a class="pedido-tarjeta" href="#/pedido/${p.id}">
        <span class="estado-icono estado-${t.tono}" aria-hidden="true">${t.dibujo}</span>
        <span class="pedido-texto"><strong>${t.corto}</strong>
          <span>${plural(p.items.length, 'producto', 'productos')}: ${p.items.slice(0, 3).map((i) => i.texto).join(', ')}${p.items.length > 3 ? '…' : ''}</span>
          <span>Pedido ${p.id} · ${p.estado === 'programado' ? `${p.franja_nombre} hs` : cuando(p.creado_en)} · <strong>${pesos(p.total)}</strong></span></span>
        ${icono('derecha')}</a>`;
    };
    raiz.innerHTML = html`
      ${encabezado('Mis pedidos')}
      ${!pedidos.length ? html`<div class="vacio"><span class="vacio-dibujo" aria-hidden="true">🛒</span><p class="vacio-titulo">Todavía no hiciste ningún pedido</p>
        <a class="boton boton-principal boton-grande" href="#/">Empezar a comprar</a></div>` : ''}
      ${grupos.filter(([, l]) => l.length).map(([titulo, l]) => html`<h2 class="titulo-seccion">${titulo}</h2><div class="lista">${l.slice(0, 15).map(tarjeta)}</div>`)}`.s;
  }
  alAviso(() => pintar().catch(() => {}));
  await pintar();
});

// ---------- Mis listas y compras programadas ----------
pantalla('/listas', { rol: 'cliente', barra: 'listas' }, async ({ raiz }) => {
  let listas = [];
  async function pintar() {
    const [r, { programaciones }] = await Promise.all([api('GET', '/listas'), api('GET', '/programaciones')]);
    listas = r.listas;
    raiz.innerHTML = html`
      ${encabezado('Mis listas')}
      <p class="bajada">Tus compras de siempre, listas para pedir con un toque.</p>
      ${listas.length ? listas.map((l) => html`
        <article class="lista-tarjeta lista-tarjeta-completa">
          <div><strong>${l.nombre}</strong><span>${plural(l.items.length, 'producto', 'productos')} · aprox. ${pesos(l.estimado)}</span>
            <span class="lista-detalle">${l.items.map((i) => `${i.cantidad} ${i.producto_id ? i.nombre : i.texto}`).join(' · ')}</span></div>
          <div class="fila-botones">
            <button type="button" class="boton boton-principal" data-pedir="${l.id}">Pedir esta lista</button>
            <button type="button" class="boton boton-texto boton-texto-peligro" data-borrar="${l.id}">Borrar</button>
          </div>
        </article>`) : html`<div class="vacio"><span class="vacio-dibujo" aria-hidden="true">📋</span><p>Todavía no guardaste listas. Armá un pedido y tocá <strong>Guardar como lista</strong>.</p></div>`}

      <h2 class="titulo-seccion">${icono('repetir')} Compras programadas</h2>
      ${programaciones.length ? programaciones.map((g) => html`
        <article class="lista-tarjeta lista-tarjeta-completa ${g.activa ? '' : 'pausada'}">
          <div><strong>${g.frecuencia === 'semanal' ? 'Todas las semanas' : 'Cada 15 días'}</strong>
            <span>${g.activa ? `Próxima: ${fechaLarga(g.proxima_fecha)}, ${g.franja_nombre.toLowerCase()} hs` : 'En pausa'}</span>
            <span class="lista-detalle">${g.items.map((i) => `${i.cantidad} ${i.texto}`).join(' · ')}</span></div>
          <button type="button" class="boton boton-claro" data-${g.activa ? 'pausar' : 'reanudar'}="${g.id}">${g.activa ? 'Pausar' : 'Volver a activar'}</button>
        </article>`) : html`<p class="ayuda">Cuando confirmes un pedido, elegí "Elijo el día y el horario" y "Cada semana" para que se repita solo.</p>`}`.s;
  }
  await pintar();
  en(raiz, 'click', '[data-pedir]', (_, b) => pedirLista(listas.find((l) => String(l.id) === b.dataset.pedir)));
  en(raiz, 'click', '[data-borrar]', async (_, b) => {
    if (!await confirmar({ titulo: '¿Borrar la lista?', texto: 'Tus pedidos anteriores no se borran.', si: 'Sí, borrarla', no: 'No, dejarla', peligro: true })) return;
    await api('DELETE', `/listas/${b.dataset.borrar}`);
    pintar();
  });
  en(raiz, 'click', '[data-pausar]', async (_, b) => {
    if (!await confirmar({ titulo: '¿Pausar la compra programada?', texto: 'No te vamos a llevar nada hasta que la vuelvas a activar.', si: 'Sí, pausar', no: 'No, seguir' })) return;
    ocupado(b, async () => { await api('POST', `/programaciones/${b.dataset.pausar}/pausar`, {}); avisar('Listo, la pausamos.'); pintar(); });
  });
  en(raiz, 'click', '[data-reanudar]', (_, b) => ocupado(b, async () => { await api('POST', `/programaciones/${b.dataset.reanudar}/reanudar`, {}); avisar('Listo, la volvimos a activar.'); pintar(); }));
});

// ---------- Mi cuenta ----------
pantalla('/cuenta', { rol: 'cliente', barra: 'cuenta' }, ({ raiz }) => {
  const u = estado.usuario;
  const nivel = letra();
  raiz.innerHTML = html`
    ${encabezado('Mi cuenta')}
    <div class="perfil"><span class="perfil-inicial" aria-hidden="true">${u.nombre.charAt(0)}</span>
      <span><strong>${u.nombre}</strong><span>${telefono(u.celular)}</span></span></div>
    <a class="accion-grande" href="${enlaceWhatsapp(estado.whatsapp, `Hola, soy ${u.nombre}. Necesito ayuda con En Tu Puerta.`)}" target="_blank" rel="noopener">
      <span class="accion-dibujo" aria-hidden="true">💬</span>
      <span><strong>Hablar con una persona</strong><span>Por WhatsApp o al ${telefono(estado.whatsapp)}. También te tomamos el pedido por ahí.</span></span>${icono('derecha')}</a>
    <section class="tarjeta" aria-labelledby="t-letra">
      <h2 id="t-letra" class="titulo-chico">Tamaño de la letra</h2>
      <div class="letras" role="group" aria-label="Tamaño de la letra">
        ${[['1', 'Normal'], ['2', 'Grande'], ['3', 'Muy grande']].map(([n, t]) => html`<button type="button" class="boton boton-claro letra-${n}" data-letra="${n}" aria-pressed="${nivel === n}">${t}</button>`)}
      </div>
    </section>
    <form class="tarjeta formulario" id="f-cuenta" novalidate>
      <h2 class="titulo-chico">Mis datos y dirección</h2>
      <div class="campo"><label for="nombre">Nombre y apellido</label><input id="nombre" name="nombre" required maxlength="60" value="${u.nombre}"></div>
      <div class="campo"><label for="barrio_id">Barrio</label><select id="barrio_id" name="barrio_id" required>${opcionesBarrio(u.barrio_id)}</select></div>
      <div class="campo"><label for="direccion">Dirección</label><input id="direccion" name="direccion" required maxlength="120" value="${u.direccion}"></div>
      <div class="campo"><label for="referencia">Una seña para encontrar tu casa</label><input id="referencia" name="referencia" maxlength="160" value="${u.referencia}"></div>
      <p class="error-form" role="alert" hidden></p>
      <button class="boton boton-principal boton-grande" type="submit">Guardar mis datos</button>
    </form>
    <section class="tarjeta">
      <h2 class="titulo-chico">Cómo funciona</h2>
      <ol class="ayuda-pasos">
        <li>Armá tu pedido: buscá productos, pedí una lista guardada o escribí lo que necesitás.</li>
        <li>Elegí cuándo lo querés: lo antes posible, un día y horario, o todas las semanas.</li>
        <li>Un repartidor lo compra en un comercio adherido de tu barrio y te lo lleva. Lo seguís en <strong>Mis pedidos</strong>.</li>
        <li>Pagás lo que dice el ticket, más ${pesos(estado.cobro.envio)} de envío y el ${Math.round(estado.cobro.cargo * 100)}% de servicio.</li>
      </ol>
    </section>
    <button type="button" class="boton boton-claro boton-grande" id="salir">Cerrar sesión</button>`.s;
  en(raiz, 'click', '[data-letra]', (_, b) => { letra(b.dataset.letra); raiz.querySelectorAll('[data-letra]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); });
  const form = raiz.querySelector('#f-cuenta');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const boton = form.querySelector('[type=submit]');
    boton.disabled = true;
    const d = Object.fromEntries(new FormData(form));
    try {
      estado.usuario = (await api('PUT', '/cuenta', { ...d, barrio_id: Number(d.barrio_id) })).usuario;
      avisar('Guardamos tus datos.');
      form.querySelector('.error-form').hidden = true;
    } catch (err) { mostrarErrorDeCampo(form, err); }
    boton.disabled = false;
  });
  raiz.querySelector('#salir').addEventListener('click', async () => {
    if (await confirmar({ titulo: '¿Cerrar sesión?', texto: 'Para volver a entrar vas a necesitar tu celular y tu clave.', si: 'Sí, cerrar sesión', no: 'No, quedarme' })) salir();
  });
});
