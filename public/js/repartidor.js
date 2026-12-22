// Pantallas del repartidor independiente (TP, Dilema B: reparto tercerizado, $ 2.000 por entrega, movilidad propia).
import {
  pantalla, definirBarra, repintarBarra, alAvisoGlobal, html, api, estado, ir, icono, plato, encabezado, avisar, confirmar, dialogo,
  en, ocupado, pesos, hora, cuando, telefono, plural, salir, campanita, letra,
} from './nucleo.js';

let ofertas = 0;
definirBarra('repartidor', (activa) => {
  const p = (id, href, ic, texto, globo) => html`
    <a href="${href}" class="pestana ${activa === id ? 'activa' : ''}" ${activa === id ? html`aria-current="page"` : ''}>
      ${icono(ic)}<span>${texto}</span>${globo ? html`<span class="globo">${globo}</span>` : ''}</a>`;
  return html`<div class="pestanas">
    ${p('entregas', '#/', 'moto', 'Entregas', ofertas || '')}
    ${p('ganancias', '#/ganancias', 'billete', 'Ganancias')}
    ${p('cuenta', '#/cuenta', 'persona', 'Mi cuenta')}
  </div>`;
});

alAvisoGlobal((ev) => {
  if (estado.usuario?.rol !== 'repartidor' || ev.tipo !== 'pedido') return;
  if (ev.oferta && ev.repartidor_id === estado.usuario.id) {
    campanita();
    avisar('¡Tenés un pedido nuevo para tomar!');
  } else if (ev.estado === 'cancelado') {
    avisar(`El pedido ${ev.id} se canceló.`);
  }
});

const minutos = (iso) => Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));

function tarjetaPedido(p) {
  if (p.oferta) {
    return html`
      <article class="oferta" data-id="${p.id}">
        <p class="oferta-titulo">${icono('moto')} Pedido nuevo para vos</p>
        <p class="oferta-gana">Ganás ${pesos(2000)}</p>
        <ul class="datos">
          <li>${icono('canasta')}<span>Comprás en <strong>${p.comercio.nombre}</strong> (${p.comercio.barrio})</span></li>
          <li>${icono('pin')}<span>Llevás a <strong>${p.barrio}</strong></span></li>
          <li>${icono('lista')}<span>${plural(p.items.length, 'producto', 'productos')} · aprox. ${pesos(p.compra_estimada)}</span></li>
          ${p.fecha_entrega ? html`<li>${icono('calendario')}<span>Entrega programada: ${p.franja_nombre} hs</span></li>` : ''}
        </ul>
        <div class="fila-botones">
          <button type="button" class="boton boton-principal" data-aceptar>Tomar el pedido</button>
          <button type="button" class="boton boton-claro" data-rechazar>No puedo</button>
        </div>
        <p class="ayuda">Si no respondés en 3 minutos, el sistema se lo ofrece a otro repartidor.</p>
      </article>`;
  }
  const paso = { asignado: 'Ir al comercio', comprando: 'Comprando', en_camino: 'En camino' }[p.estado];
  return html`
    <a class="pedido-tarjeta" href="#/entrega/${p.id}">
      ${plato({ emoji: p.estado === 'comprando' ? '🛒' : '🛵', categoria: 'panaderia' }, 'plato-p')}
      <span class="pedido-texto"><strong>Pedido ${p.id} · ${paso}</strong>
        <span>${p.estado === 'comprando' ? `${p.comprados} de ${p.items.length} productos` : p.estado === 'asignado' ? p.comercio.nombre : `${p.direccion}, ${p.barrio}`}</span></span>
      ${icono('derecha')}
    </a>`;
}

pantalla('/', { rol: 'repartidor', barra: 'entregas' }, async ({ raiz, alAviso, vigente }) => {
  let d;
  async function pintar() {
    d = await api('GET', '/repartidor');
    if (!vigente()) return;
    ofertas = d.pedidos.filter((p) => p.oferta).length;
    repintarBarra();
    const g = d.ganancias;
    raiz.innerHTML = html`
      <header class="cabecera cabecera-fila">
        <div><p class="ayuda">Repartidor independiente</p><h1 tabindex="-1">Hola, ${estado.usuario.nombre.split(' ')[0]}</h1></div>
      </header>
      ${d.activo ? html`
        <button type="button" class="interruptor interruptor-grande" role="switch" aria-checked="${d.disponible}" id="disponible">
          <span class="interruptor-pista"><span class="interruptor-perilla"></span></span>
          <span><strong>${d.disponible ? 'Estoy disponible' : 'No estoy recibiendo pedidos'}</strong>
            <span>${d.disponible ? 'El sistema te ofrece pedidos de tu zona' : 'Tocá para empezar a recibir pedidos'}</span></span>
        </button>` : html`
        <p class="alerta"><strong>Tu cuenta está esperando la aprobación de operaciones.</strong> Te avisamos por WhatsApp cuando puedas empezar a repartir.</p>`}
      <div class="cifras">
        <div class="cifra"><span>Hoy</span><strong>${pesos(g.hoy.monto)}</strong><span>${plural(g.hoy.entregas, 'entrega', 'entregas')}</span></div>
        <div class="cifra cifra-aviso"><span>A cobrar</span><strong>${pesos(g.a_cobrar.monto)}</strong><span>${plural(g.a_cobrar.entregas, 'entrega', 'entregas')}</span></div>
      </div>
      <h2 class="titulo-seccion">Tus pedidos</h2>
      <div class="lista">${d.pedidos.length ? d.pedidos.map(tarjetaPedido) : html`<p class="vacio">${d.disponible ? 'Todavía no hay pedidos. Cuando el sistema te asigne uno, suena un aviso.' : 'Activá "Estoy disponible" para recibir pedidos.'}</p>`}</div>`.s;
  }
  await pintar();
  en(raiz, 'click', '#disponible', (_, b) => ocupado(b, async () => {
    await api('POST', '/repartidor/disponible', { disponible: !d.disponible });
    await pintar();
  }));
  en(raiz, 'click', '[data-aceptar]', (_, b) => ocupado(b, async () => {
    const id = b.closest('[data-id]').dataset.id;
    try {
      await api('POST', `/pedidos/${id}/aceptar`, {});
      ir(`#/entrega/${id}`);
    } catch (e) { await pintar(); throw e; }
  }));
  en(raiz, 'click', '[data-rechazar]', (_, b) => ocupado(b, async () => {
    await api('POST', `/pedidos/${b.closest('[data-id]').dataset.id}/rechazar`, {});
    avisar('Listo, se lo ofrecemos a otro repartidor.');
    await pintar();
  }));
  alAviso(() => pintar().catch(() => {}));
});

const SI_FALTA_CORTO = { llamar: 'Si falta algo: llamá al cliente antes de decidir', reemplazar: 'Si falta algo: reemplazalo por uno parecido', no_traer: 'Si falta algo: no lo traigas' };

pantalla('/entrega/:id', { rol: 'repartidor', barra: 'entregas' }, async ({ raiz, params, alAviso, vigente }) => {
  let p = (await api('GET', `/pedidos/${encodeURIComponent(params.id)}`)).pedido;
  let cobrado = false;

  function pintar() {
    const pendientes = p.items.filter((i) => i.estado === 'pendiente').length;
    const pasoActual = { recibido: 0, asignado: 1, comprando: 2, en_camino: 3, entregado: 4 }[p.estado] ?? 0;
    const etapas = ['Ir al comercio', 'Comprar', 'Entregar'];
    raiz.innerHTML = html`
      ${encabezado(`Pedido ${p.id}`, '#/')}
      ${p.estado !== 'cancelado' && p.estado !== 'entregado' ? html`
        <ol class="progreso" aria-label="Pasos de la entrega">${etapas.map((e, i) => html`<li class="${i + 1 < pasoActual ? 'hecho' : ''} ${i + 1 === pasoActual ? 'actual' : ''}"><span>${i + 1}</span>${e}</li>`)}</ol>` : ''}

      ${p.estado === 'asignado' ? html`
        <section class="tarjeta destino">
          <p class="titulo-chico">${icono('canasta')} Andá a comprar a</p>
          <p class="destino-grande">${p.comercio.nombre}</p>
          <p>${p.comercio.direccion}, ${p.comercio.barrio}</p>
          <p class="ayuda">Comercio adherido. Pedí el ticket: con eso se calcula lo que paga el cliente.</p>
        </section>
        <section class="tarjeta"><p class="titulo-chico">${plural(p.items.length, 'producto', 'productos')} para comprar</p>
          <ul class="items-seguimiento">${p.items.map((i) => html`<li><span class="item-marca">${i.emoji}</span><span><strong>${i.cantidad} × ${i.texto}</strong></span></li>`)}</ul></section>
        <div class="barra-accion"><button type="button" class="boton boton-principal boton-accion" id="empezar"><span>Llegué al comercio</span>${icono('derecha')}</button></div>` : ''}

      ${p.estado === 'comprando' ? html`
        <p class="nota">${icono('chat')}<span>${SI_FALTA_CORTO[p.si_falta]}${p.nota ? html`. Aclaración: <strong>${p.nota}</strong>` : ''}</span></p>
        ${p.si_falta === 'llamar' ? html`<a class="boton boton-claro" href="tel:+549${p.cliente.celular}">${icono('telefono')}<span>Llamar a ${p.cliente.nombre} (${telefono(p.cliente.celular)})</span></a>` : ''}
        <ul class="checklist">
          ${p.items.map((i) => html`
            <li class="item-${i.estado}" data-item="${i.id}">
              <span class="checklist-texto"><strong>${i.cantidad} × ${i.texto}</strong>
                ${i.precio_ref ? html`<span>aprox. ${pesos(i.precio_ref * i.cantidad)}</span>` : html`<span>Lo escribió el cliente</span>`}
                ${i.nota ? html`<span class="reemplazo">Reemplazo: ${i.nota}</span>` : ''}</span>
              <span class="checklist-botones" role="group" aria-label="${i.texto}">
                <button type="button" class="chip" data-marcar="comprado" aria-pressed="${i.estado === 'comprado'}">✓ Lo tengo</button>
                <button type="button" class="chip" data-marcar="falta" aria-pressed="${i.estado === 'falta'}">✗ No hay</button>
                <button type="button" class="chip" data-marcar="reemplazo" aria-pressed="${i.estado === 'reemplazo'}">↔ Otro</button>
              </span>
            </li>`)}
        </ul>
        <form class="tarjeta formulario" id="f-ticket" novalidate>
          <div class="campo"><label for="total">Total del ticket del comercio</label>
            <p class="ayuda">${pendientes ? `Te ${pendientes === 1 ? 'falta marcar 1 producto' : `faltan marcar ${pendientes} productos`}.` : `El cliente paga esto más ${pesos(p.envio)} de envío y el 6% de servicio.`}</p>
            <input id="total" name="total" inputmode="numeric" placeholder="$" autocomplete="off"></div>
          <button class="boton boton-principal boton-grande" type="submit" ${pendientes ? html`disabled` : ''}>Cargar ticket y salir a entregar</button>
        </form>` : ''}

      ${p.estado === 'en_camino' ? html`
        <section class="tarjeta destino">
          <p class="titulo-chico">${icono('pin')} Llevar a</p>
          <p class="destino-grande">${p.direccion}</p>
          <p>${p.barrio}${p.referencia ? `. ${p.referencia}` : ''}</p>
          <p>Recibe <strong>${p.cliente.nombre}</strong></p>
          <div class="fila-botones">
            <a class="boton boton-claro" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.direccion}, ${p.barrio}, ${estado.ciudad}`)}">${icono('pin')}<span>Ver en el mapa</span></a>
            <a class="boton boton-claro" href="tel:+549${p.cliente.celular}">${icono('telefono')}<span>Llamar</span></a>
          </div>
        </section>
        ${['efectivo', 'tarjeta'].includes(p.medio_pago) ? html`
          <label class="opcion opcion-cobro"><input type="checkbox" id="cobrado" ${cobrado ? html`checked` : ''}>
            <span><strong>Cobré ${pesos(p.total)} ${p.medio_pago === 'efectivo' ? 'en efectivo' : 'con tarjeta (posnet)'}</strong>
              <span>Ticket ${pesos(p.compra_real)} + envío ${pesos(p.envio)} + servicio ${pesos(p.cargo_servicio)}</span></span></label>`
        : html`<p class="pago ${p.pago_estado === 'cobrado' ? 'pago-ok' : ''}">${icono(p.pago_estado === 'cobrado' ? 'check' : 'reloj')}<span><strong>No cobres nada</strong>
            <span>Paga por ${p.medio_pago === 'billetera' ? 'billetera virtual' : 'transferencia'} a En Tu Puerta${p.pago_estado === 'cobrado' ? ': ya está pagado' : ''}.</span></span></p>`}
        <div class="barra-accion"><button type="button" class="boton boton-principal boton-accion" id="entregar"><span>Entregué el pedido</span>${icono('check')}</button></div>` : ''}

      ${p.estado === 'entregado' ? html`
        <section class="estado estado-hecho"><span class="estado-dibujo" aria-hidden="true">🎉</span><h2>¡Entrega lista!</h2>
          <p>Ganaste ${pesos(p.pago_repartidor || 2000)}. Operaciones te lo paga con la liquidación semanal.</p></section>
        <a class="boton boton-principal boton-grande" href="#/">Volver a mis pedidos</a>` : ''}
      ${p.estado === 'cancelado' ? html`<section class="estado estado-no"><span class="estado-dibujo" aria-hidden="true">✖️</span><h2>Este pedido se canceló</h2><p>${p.motivo}</p></section>
        <a class="boton boton-principal boton-grande" href="#/">Volver</a>` : ''}`.s;
  }
  pintar();
  const actualizar = (nuevo) => { p = nuevo; pintar(); };
  alAviso(async (ev) => {
    if (ev.id !== p.id && ev.tipo !== 'despertar') return;
    try { const r = await api('GET', `/pedidos/${p.id}`); if (vigente()) actualizar(r.pedido); } catch { ir('#/'); }
  });
  en(raiz, 'click', '#empezar', (_, b) => ocupado(b, async () => actualizar((await api('POST', `/pedidos/${p.id}/empezar`, {})).pedido)));
  en(raiz, 'click', '[data-marcar]', async (_, b) => {
    const fila = b.closest('[data-item]');
    const item = p.items.find((i) => String(i.id) === fila.dataset.item);
    let nuevo = b.dataset.marcar;
    let nota = '';
    if (item.estado === nuevo) nuevo = 'pendiente';
    if (nuevo === 'reemplazo') {
      nota = await dialogo({
        titulo: `¿Por qué lo reemplazaste?`,
        cuerpo: html`<p>${item.texto}</p><div class="campo"><label for="reemplazo">Producto que llevás</label><input id="reemplazo" maxlength="80" placeholder="Por ejemplo: otra marca, 1 L"></div>`,
        botones: [{ texto: 'Guardar', clase: 'boton-principal', antes: (d) => d.querySelector('#reemplazo').value.trim() || false }, { texto: 'Volver', valor: null }],
      });
      if (!nota) return;
    }
    ocupado(b, async () => actualizar((await api('POST', `/pedidos/${p.id}/items/${item.id}`, { estado: nuevo, nota })).pedido));
  });
  raiz.addEventListener('submit', (e) => {
    if (e.target.id !== 'f-ticket') return;
    e.preventDefault();
    const total = e.target.total.value.replace(/\D/g, '');
    ocupado(e.target.querySelector('[type=submit]'), async () => {
      if (!total) throw new Error('Escribí el total que dice el ticket.');
      actualizar((await api('POST', `/pedidos/${p.id}/ticket`, { total: Number(total) })).pedido);
      avisar(`Listo. El cliente paga ${pesos(p.total)} en total.`);
    });
  });
  en(raiz, 'change', '#cobrado', (_, c) => { cobrado = c.checked; });
  en(raiz, 'click', '#entregar', async (_, b) => {
    if (['efectivo', 'tarjeta'].includes(p.medio_pago) && !cobrado) {
      avisar(`Marcá que cobraste ${pesos(p.total)} antes de cerrar la entrega.`, 'error');
      raiz.querySelector('#cobrado')?.focus();
      return;
    }
    if (!await confirmar({ titulo: '¿Entregaste el pedido?', texto: `A ${p.cliente.nombre}, en ${p.direccion}.`, si: 'Sí, lo entregué', no: 'Todavía no' })) return;
    ocupado(b, async () => actualizar((await api('POST', `/pedidos/${p.id}/entregar`, { cobrado })).pedido));
  });
});

const fmtDia = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', timeZone: 'UTC' });
pantalla('/ganancias', { rol: 'repartidor', barra: 'ganancias' }, async ({ raiz }) => {
  const { pedidos, ganancias: g } = await api('GET', '/repartidor/historial');
  raiz.innerHTML = html`
    ${encabezado('Mis ganancias')}
    <p class="bajada">Cobrás ${pesos(2000)} por cada entrega. Operaciones liquida lo pendiente una vez por semana.</p>
    <div class="cifras cifras-3">
      <div class="cifra"><span>Hoy</span><strong>${pesos(g.hoy.monto)}</strong><span>${plural(g.hoy.entregas, 'entrega', 'entregas')}</span></div>
      <div class="cifra"><span>Últimos 7 días</span><strong>${pesos(g.semana.monto)}</strong><span>${plural(g.semana.entregas, 'entrega', 'entregas')}</span></div>
      <div class="cifra"><span>Este mes</span><strong>${pesos(g.mes.monto)}</strong><span>${plural(g.mes.entregas, 'entrega', 'entregas')}</span></div>
    </div>
    <div class="cifra cifra-aviso"><span>Te falta cobrar</span><strong>${pesos(g.a_cobrar.monto)}</strong><span>${plural(g.a_cobrar.entregas, 'entrega', 'entregas')} sin liquidar</span></div>
    <section class="tarjeta"><h2 class="titulo-chico">Por día</h2>
      <ul class="por-cobrar">${g.por_dia.map((d) => html`<li><span>${fmtDia.format(new Date(`${d.dia}T12:00:00Z`))}</span><span>${plural(d.entregas, 'entrega', 'entregas')} · <strong>${pesos(d.monto)}</strong></span></li>`)}</ul></section>
    <section class="tarjeta"><h2 class="titulo-chico">Últimas entregas</h2>
      <ul class="por-cobrar">${pedidos.map((p) => html`<li><span>Pedido ${p.id} · ${p.barrio}<br><span class="ayuda">${cuando(p.entregado_en || p.actualizado_en)}</span></span>
        <span>${p.estado === 'entregado' ? html`<strong>${pesos(p.pago_repartidor)}</strong> ${p.pago_repartidor_estado === 'pagado' ? html`<span class="sello sello-ok">Cobrado</span>` : html`<span class="sello sello-aviso">A cobrar</span>`}` : html`<span class="sello sello-gris">Cancelado</span>`}</span></li>`)}</ul></section>`.s;
});

pantalla('/cuenta', { rol: 'repartidor', barra: 'cuenta' }, ({ raiz }) => {
  const u = estado.usuario;
  const nivel = letra();
  raiz.innerHTML = html`
    ${encabezado('Mi cuenta')}
    <div class="perfil"><span class="perfil-inicial" aria-hidden="true">${u.nombre.charAt(0)}</span>
      <span><strong>${u.nombre}</strong><span>${telefono(u.celular)} · ${u.vehiculo}</span></span></div>
    <form class="tarjeta formulario" id="f-cuenta" novalidate>
      <div class="campo"><label for="nombre">Nombre y apellido</label><input id="nombre" name="nombre" maxlength="60" value="${u.nombre}"></div>
      <fieldset class="eleccion eleccion-fila"><legend>¿Con qué repartís?</legend>
        ${estado.vehiculos.map((veh) => html`<label class="opcion"><input type="radio" name="vehiculo" value="${veh}" ${u.vehiculo === veh ? html`checked` : ''}><span><strong>${veh}</strong></span></label>`)}</fieldset>
      <button class="boton boton-principal" type="submit">Guardar</button>
    </form>
    <section class="tarjeta"><h2 class="titulo-chico">Tamaño de la letra</h2>
      <div class="letras" role="group">${[['1', 'Normal'], ['2', 'Grande'], ['3', 'Muy grande']].map(([n, t]) => html`<button type="button" class="boton boton-claro" data-letra="${n}" aria-pressed="${nivel === n}">${t}</button>`)}</div></section>
    <button type="button" class="boton boton-claro boton-grande" id="salir">Cerrar sesión</button>`.s;
  raiz.querySelector('#f-cuenta').addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    try { estado.usuario = (await api('PUT', '/cuenta', d)).usuario; avisar('Guardamos tus datos.'); } catch (err) { avisar(err.message, 'error'); }
  });
  en(raiz, 'click', '[data-letra]', (_, b) => { letra(b.dataset.letra); raiz.querySelectorAll('[data-letra]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); });
  raiz.querySelector('#salir').addEventListener('click', async () => {
    if (await confirmar({ titulo: '¿Cerrar sesión?', texto: 'Mientras estés afuera no te van a llegar pedidos.', si: 'Sí, cerrar sesión', no: 'No, quedarme' })) salir();
  });
});
