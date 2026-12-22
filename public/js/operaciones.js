// Panel de los socios: operaciones (pedidos, repartidores, comercios) y administración (números del proyecto).
import {
  pantalla, definirBarra, repintarBarra, alAvisoGlobal, html, api, estado, ir, icono, plato, encabezado, avisar, confirmar, dialogo,
  en, ocupado, pesos, hora, cuando, telefono, plural, idNuevo, salir, campanita, letra,
} from './nucleo.js';

let sinRepartidor = 0;
definirBarra('operador', (activa) => {
  const p = (id, href, ic, texto, globo) => html`
    <a href="${href}" class="pestana ${activa === id ? 'activa' : ''}" ${activa === id ? html`aria-current="page"` : ''}>
      ${icono(ic)}<span>${texto}</span>${globo ? html`<span class="globo">${globo}</span>` : ''}</a>`;
  return html`<div class="pestanas">
    ${p('pedidos', '#/', 'bolsa', 'Pedidos', sinRepartidor || '')}
    ${p('numeros', '#/numeros', 'grafico', 'Números')}
    ${p('simulador', '#/simulador', 'ajustes', 'Simulador')}
    ${p('equipo', '#/equipo', 'equipo', 'Equipo')}
  </div>`;
});

alAvisoGlobal((ev) => {
  if (estado.usuario?.rol !== 'operador' || ev.tipo !== 'pedido') return;
  if (ev.nuevo && ev.estado === 'recibido') { campanita(); avisar(`Entró el pedido ${ev.id}.`); }
});

const pct = (x, dec = 0) => `${(x * 100).toLocaleString('es-AR', { maximumFractionDigits: dec, minimumFractionDigits: dec })}%`;
const num = (n) => Number(n).toLocaleString('es-AR');
const NOMBRE_ESTADO = { programado: 'Programado', recibido: 'Buscando repartidor', asignado: 'Va al comercio', comprando: 'Comprando', en_camino: 'En camino', entregado: 'Entregado', cancelado: 'Cancelado' };
const TONO_ESTADO = { programado: 'gris', recibido: 'aviso', asignado: 'marcha', comprando: 'marcha', en_camino: 'marcha', entregado: 'ok', cancelado: 'no' };
const MEDIO = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia', billetera: 'Billetera virtual' };
const ORIGEN = { app: 'App', whatsapp: 'WhatsApp / teléfono', programado: 'Programado' };
const fmtFecha = new Intl.DateTimeFormat('es-AR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

// ---------- Pedidos ----------
function tarjetaPedido(p) {
  const rep = p.repartidor_asignado;
  return html`
    <article class="encargo encargo-${p.estado}" data-id="${p.id}">
      <header>
        <a href="#/pedido/${p.id}"><h3>Pedido ${p.id}</h3></a>
        <span class="sello sello-${TONO_ESTADO[p.estado]}">${NOMBRE_ESTADO[p.estado]}</span>
        ${p.origen !== 'app' ? html`<span class="sello sello-gris">${ORIGEN[p.origen]}</span>` : ''}
        <span class="encargo-hora">${p.estado === 'programado' ? `${fmtFecha.format(new Date(`${p.fecha_entrega}T12:00:00Z`))} · ${p.franja_nombre}` : hora(p.creado_en)}</span>
      </header>
      <p class="dato">${icono('persona')}<span><strong>${p.cliente.nombre}</strong> · ${p.barrio}</span></p>
      <p class="dato">${icono('canasta')}<span>${plural(p.items.length, 'producto', 'productos')} en ${p.comercio.nombre}${p.estado === 'comprando' ? ` · ${p.comprados} de ${p.items.length} listos` : ''}</span></p>
      <p class="dato">${icono('moto')}<span>${rep ? (rep.acepto ? html`<strong>${rep.nombre}</strong>` : html`Ofrecido a <strong>${rep.nombre}</strong>, esperando respuesta`) : p.estado === 'programado' ? 'Se asigna solo cuando se acerque el horario' : html`<strong class="rojo">Sin repartidor</strong>${p.rechazos ? ` (${plural(p.rechazos, 'rechazo', 'rechazos')})` : ''}`}</span></p>
      <p class="dato">${icono('billete')}<span>${p.compra_real != null ? `${pesos(p.total)} final` : `aprox. ${pesos(p.total)}`} · ${MEDIO[p.medio_pago]}${p.pago_estado === 'informado' ? html` · <span class="sello sello-aviso">Avisó que pagó</span>` : p.pago_estado === 'cobrado' ? ' · cobrado' : ''}</span></p>
      <div class="encargo-acciones">
        ${['recibido', 'asignado'].includes(p.estado) ? html`<button type="button" class="boton boton-claro boton-chico" data-accion="asignar" data-visto="${p.actualizado_en}">${rep ? 'Reasignar' : 'Asignar a…'}</button>` : ''}
        ${p.pago_estado === 'informado' ? html`<button type="button" class="boton boton-principal boton-chico" data-accion="cobrar">Confirmar pago</button>` : ''}
        <a class="boton boton-texto boton-chico" href="#/pedido/${p.id}">Ver detalle</a>
      </div>
    </article>`;
}

async function elegirRepartidor() {
  const { repartidores } = await api('GET', '/op/repartidores');
  const activos = repartidores.filter((r) => r.activo);
  return dialogo({
    titulo: '¿A quién se lo ofrecemos?',
    cuerpo: html`<fieldset class="eleccion eleccion-compacta"><legend class="oculto">Repartidor</legend>
      ${activos.map((r, i) => html`<label class="opcion"><input type="radio" name="rep" value="${r.id}" ${i === 0 ? html`checked` : ''}>
        <span><strong>${r.nombre}</strong><span>${r.disponible ? 'Disponible' : 'No disponible'} · ${plural(r.en_curso, 'pedido', 'pedidos')} en curso · ${r.vehiculo}</span></span></label>`)}</fieldset>`,
    botones: [{ texto: 'Ofrecer el pedido', clase: 'boton-principal', antes: (d) => Number(d.querySelector('input[name=rep]:checked').value) }, { texto: 'Volver', valor: null }],
  });
}

async function accionPedido(b, id, alTerminar) {
  const accion = b.dataset.accion;
  if (accion === 'asignar') {
    const rep = await elegirRepartidor();
    if (rep) ocupado(b, async () => { await api('POST', `/pedidos/${id}/asignar`, { repartidor_id: rep, visto: b.dataset.visto }); avisar('Se lo ofrecimos. Le llega un aviso al celular.'); alTerminar(); });
  } else if (accion === 'cobrar') {
    if (await confirmar({ titulo: '¿Ya entró la plata?', texto: 'Confirmá solo si viste la transferencia en la cuenta de En Tu Puerta.', si: 'Sí, ya está', no: 'Todavía no' })) {
      ocupado(b, async () => { await api('POST', `/pedidos/${id}/pago`, {}); alTerminar(); });
    }
  } else if (accion === 'cancelar') {
    const motivo = await dialogo({
      titulo: '¿Por qué se cancela?', cuerpo: html`<p>El cliente ve este mensaje.</p><div class="campo"><label for="motivo">Motivo</label><input id="motivo" maxlength="160" value="Lo pidió el cliente por teléfono"></div>`,
      botones: [{ texto: 'Cancelar el pedido', clase: 'boton-peligro', antes: (d) => d.querySelector('#motivo').value.trim() || false }, { texto: 'Volver', valor: null }],
    });
    if (motivo) ocupado(b, async () => { await api('POST', `/pedidos/${id}/cancelar`, { motivo }); alTerminar(); });
  }
}

let solapa = 'activos';
pantalla('/', { rol: 'operador', barra: 'pedidos' }, async ({ raiz, alAviso, vigente }) => {
  async function pintar() {
    const { pedidos, conteo } = await api('GET', `/op/pedidos?filtro=${solapa}`);
    if (!vigente()) return;
    sinRepartidor = pedidos.filter((p) => p.estado === 'recibido' && !p.repartidor_asignado).length || (solapa === 'activos' ? 0 : sinRepartidor);
    repintarBarra();
    const c = (e) => conteo[e] || 0;
    raiz.innerHTML = html`
      <header class="cabecera cabecera-fila">
        <div><p class="ayuda">${estado.usuario.puesto}</p><h1 tabindex="-1">Pedidos de hoy</h1></div>
        <a class="boton boton-principal boton-chico" href="#/nuevo">${icono('whatsapp')}<span>Cargar pedido</span></a>
      </header>
      <div class="contadores">
        <div class="contador ${c('recibido') ? 'contador-aviso' : ''}"><strong>${c('recibido')}</strong><span>Buscando repartidor</span></div>
        <div class="contador"><strong>${c('asignado') + c('comprando')}</strong><span>Comprando</span></div>
        <div class="contador"><strong>${c('en_camino')}</strong><span>En camino</span></div>
        <div class="contador contador-ok"><strong>${c('entregado')}</strong><span>Entregados hoy</span></div>
      </div>
      <div class="solapas" role="tablist">
        ${[['activos', 'En curso'], ['programados', `Programados (${c('programado')})`], ['hoy', 'Terminados hoy']].map(([id, t]) => html`
          <button type="button" role="tab" aria-selected="${solapa === id}" data-solapa="${id}">${t}</button>`)}
      </div>
      <div class="lista">${pedidos.length ? pedidos.map(tarjetaPedido) : html`<p class="vacio">${{ activos: 'No hay pedidos en curso. Los nuevos aparecen acá solos.', programados: 'No hay entregas programadas.', hoy: 'Todavía no se terminó ningún pedido hoy.' }[solapa]}</p>`}</div>`.s;
  }
  await pintar();
  en(raiz, 'click', '[data-solapa]', (_, b) => { solapa = b.dataset.solapa; pintar(); });
  en(raiz, 'click', '[data-accion]', (_, b) => accionPedido(b, b.closest('[data-id]').dataset.id, pintar));
  alAviso(() => pintar().catch(() => {}));
});

pantalla('/pedido/:id', { rol: 'operador', barra: 'pedidos' }, async ({ raiz, params, alAviso, vigente }) => {
  async function pintar() {
    const { pedido: p } = await api('GET', `/pedidos/${encodeURIComponent(params.id)}`);
    if (!vigente()) return;
    const ACTOR = { cliente: 'Cliente', repartidor: 'Repartidor', operador: 'Operaciones', sistema: 'Sistema' };
    const EVENTO = { ...NOMBRE_ESTADO, recibido: 'Pedido recibido', oferta: 'Ofrecido a un repartidor', oferta_rechazada: 'El repartidor no pudo', oferta_vencida: 'Sin respuesta, se ofrece a otro', asignado: 'Repartidor aceptó', comprando: 'Llegó al comercio', en_camino: 'Ticket cargado, sale a entregar', pago_informado: 'Cliente avisó que pagó', pago_cobrado: 'Pago confirmado' };
    raiz.innerHTML = html`
      ${encabezado(`Pedido ${p.id}`, '#/')}
      <div class="lista">${tarjetaPedido(p)}</div>
      <section class="tarjeta"><h2 class="titulo-chico">Cliente</h2>
        <p><strong>${p.cliente.nombre}</strong> · ${telefono(p.cliente.celular)}</p><p>${p.direccion}, ${p.barrio}${p.referencia ? `. ${p.referencia}` : ''}</p>
        ${p.nota ? html`<p class="dato">${icono('chat')}<span>${p.nota}</span></p>` : ''}
        <div class="fila-botones"><a class="boton boton-claro boton-chico" href="tel:+549${p.cliente.celular}">${icono('telefono')}<span>Llamar</span></a></div></section>
      <section class="tarjeta"><h2 class="titulo-chico">Productos</h2>
        <ul class="items-seguimiento">${p.items.map((i) => html`<li class="item-${i.estado}"><span class="item-marca">${i.emoji}</span><span><strong>${i.cantidad} × ${i.texto}</strong>
          <span>${i.precio_ref ? `aprox. ${pesos(i.precio_ref * i.cantidad)}` : 'Escrito por el cliente'}${i.estado !== 'pendiente' ? ` · ${{ comprado: 'comprado', falta: 'no había', reemplazo: `reemplazo: ${i.nota}` }[i.estado]}` : ''}</span></span></li>`)}</ul></section>
      <section class="tarjeta"><h2 class="titulo-chico">Cobro (modelo del TP)</h2>
        <dl class="cuenta cuenta-plana">
          <div><dt>${p.compra_real != null ? 'Ticket del comercio' : 'Compra estimada'}</dt><dd>${pesos(p.compra_real ?? p.compra_estimada)}</dd></div>
          <div><dt>Envío (lo paga el cliente)</dt><dd>${pesos(p.envio)}</dd></div>
          <div><dt>Cargo por servicio 6% (cliente)</dt><dd>${pesos(p.cargo_servicio)}</dd></div>
          <div><dt>Comisión del comercio 6%</dt><dd>${p.compra_real != null ? pesos(p.comision_comercio) : 'al cargar el ticket'}</dd></div>
          <div class="cuenta-total"><dt>Ingreso de En Tu Puerta</dt><dd>${pesos(p.envio + p.cargo_servicio + (p.comision_comercio || 0))}</dd></div>
          <div><dt>Pago al repartidor</dt><dd>${p.pago_repartidor ? `${pesos(p.pago_repartidor)} (${p.pago_repartidor_estado})` : pesos(2000)}</dd></div>
        </dl></section>
      <section class="tarjeta"><h2 class="titulo-chico">Historial</h2>
        <ol class="historial">${p.eventos.map((e) => html`<li><span class="paso-hora">${hora(e.creado_en)}</span><span><strong>${EVENTO[e.estado] || e.estado}</strong> · ${ACTOR[e.actor] || e.actor}${e.detalle ? html`<br><span class="ayuda">${e.detalle}</span>` : ''}</span></li>`)}</ol></section>
      ${['programado', 'recibido', 'asignado', 'comprando'].includes(p.estado) ? html`<button type="button" class="boton boton-texto boton-texto-peligro" data-accion="cancelar">Cancelar el pedido</button>` : ''}`.s;
  }
  await pintar();
  en(raiz, 'click', '[data-accion]', (_, b) => accionPedido(b, params.id, pintar));
  alAviso((ev) => { if (ev.tipo === 'sondeo' || String(ev.id) === params.id) pintar().catch(() => {}); });
});

// ---------- Cargar un pedido que llegó por WhatsApp o por teléfono ----------
pantalla('/nuevo', { rol: 'operador', barra: 'pedidos' }, ({ raiz }) => {
  let cliente = null, listas = [], renglones = [];
  const op = { cuando: 'ya', fecha: '', franja: 'manana', medio: 'efectivo', si_falta: 'llamar', idem: idNuevo() };
  function pintar() {
    raiz.innerHTML = html`
      ${encabezado('Cargar pedido de WhatsApp', '#/')}
      <p class="bajada">Para clientes que prefieren escribir o llamar: elegís al cliente y pegás su mensaje.</p>
      ${!cliente ? html`
        <form class="tarjeta formulario" id="f-cliente"><div class="campo"><label for="buscar-cliente">Nombre o celular del cliente</label>
          <div class="con-boton"><input id="buscar-cliente" autocomplete="off" placeholder="Rosa, 3885550101…"><button class="boton boton-principal" type="submit">Buscar</button></div></div></form>
        <ul class="lista" id="clientes"></ul>` : html`
        <section class="tarjeta"><p class="titulo-chico">${icono('persona')} Cliente</p><p><strong>${cliente.nombre}</strong> · ${telefono(cliente.celular)}</p><p>${cliente.direccion}, ${cliente.barrio}</p>
          ${cliente.cubierto ? '' : html`<p class="error-form">Su barrio todavía no tiene cobertura (está en la lista de espera).</p>`}
          <button type="button" class="boton boton-texto" id="otro-cliente">Elegir otro cliente</button></section>
        ${listas.length ? html`<div class="fila-botones">${listas.map((l) => html`<button type="button" class="boton boton-claro boton-chico" data-lista="${l.id}">${icono('lista')}<span>Usar "${l.nombre}"</span></button>`)}</div>` : ''}
        <form class="formulario" id="f-texto"><div class="campo"><label for="mensaje">Mensaje del cliente</label>
          <textarea id="mensaje" rows="5" class="papelito" placeholder="Hola, mandame 2 leches, pan, yerba y un kilo de papa"></textarea></div>
          <button class="boton boton-claro" type="submit">Interpretar el mensaje</button></form>
        ${renglones.length ? html`
          <ul class="items-seguimiento">${renglones.map((r, i) => html`<li><span class="item-marca">${r.producto ? r.producto.emoji : '📝'}</span>
            <span><strong>${r.cantidad} × ${r.producto ? `${r.producto.nombre} ${r.producto.presentacion}` : r.texto}</strong><span>${r.producto ? `aprox. ${pesos(r.producto.precio_ref * r.cantidad)}` : 'Lo busca el repartidor'}</span></span>
            <button type="button" class="boton boton-texto" data-quitar="${i}">Quitar</button></li>`)}</ul>
          <fieldset class="eleccion eleccion-fila"><legend>Cuándo</legend>
            <label class="opcion"><input type="radio" name="cuando" value="ya" ${op.cuando === 'ya' ? html`checked` : ''}><span><strong>Lo antes posible</strong></span></label>
            <label class="opcion"><input type="radio" name="cuando" value="dia" ${op.cuando === 'dia' ? html`checked` : ''}><span><strong>Programado</strong></span></label></fieldset>
          ${op.cuando === 'dia' ? html`<div class="fila-botones"><input type="date" id="fecha" value="${op.fecha}" aria-label="Fecha">
            <select id="franja" aria-label="Horario">${estado.franjas.map((f) => html`<option value="${f.id}" ${op.franja === f.id ? html`selected` : ''}>${f.nombre} hs</option>`)}</select></div>` : ''}
          <div class="fila-botones">
            <select id="medio" aria-label="Medio de pago">${estado.medios.map((m) => html`<option value="${m.id}" ${op.medio === m.id ? html`selected` : ''}>${MEDIO[m.id]}</option>`)}</select>
            <select id="si_falta" aria-label="Si falta algo">${estado.si_falta.map((s) => html`<option value="${s.id}" ${op.si_falta === s.id ? html`selected` : ''}>${s.nombre}</option>`)}</select>
          </div>
          <p class="error-form" role="alert" hidden></p>
          <button type="button" class="boton boton-principal boton-grande" id="crear">Crear el pedido</button>` : ''}`}`.s;
  }
  pintar();
  async function buscarClientes(t) {
    const { clientes } = await api('GET', `/op/clientes?q=${encodeURIComponent(t)}`);
    raiz.querySelector('#clientes').innerHTML = html`${clientes.map((c) => html`<li><button type="button" class="pedido-tarjeta boton-fila" data-cliente='${JSON.stringify(c)}'>
      <span class="pedido-texto"><strong>${c.nombre}</strong><span>${telefono(c.celular)} · ${c.barrio}${c.cubierto ? '' : ' (sin cobertura)'} · ${plural(c.pedidos, 'pedido', 'pedidos')}</span></span>${icono('derecha')}</button></li>`)}`.s
      || html`<li class="vacio">No encontramos clientes con ese nombre o celular.</li>`.s;
  }
  raiz.addEventListener('submit', (e) => {
    e.preventDefault();
    if (e.target.id === 'f-cliente') buscarClientes(e.target.querySelector('input').value.trim()).catch((err) => avisar(err.message, 'error'));
    if (e.target.id === 'f-texto') {
      const texto = raiz.querySelector('#mensaje').value;
      ocupado(e.target.querySelector('button'), async () => {
        const r = await api('POST', '/lista/interpretar', { texto: texto.replace(/^(hola|buen[oa]s?( d[ií]as| tardes)?)[,!.\s]*/i, '').replace(/\b(mandame|traeme|necesito|quiero)\b/gi, '') });
        renglones = renglones.concat(r.renglones);
        pintar();
      });
    }
  });
  en(raiz, 'click', '[data-cliente]', async (_, b) => {
    cliente = JSON.parse(b.dataset.cliente);
    listas = (await api('POST', `/op/interpretar-para/${cliente.id}`, {})).listas;
    pintar();
  });
  en(raiz, 'click', '#otro-cliente', () => { cliente = null; listas = []; renglones = []; pintar(); });
  en(raiz, 'click', '[data-lista]', (_, b) => {
    const l = listas.find((x) => String(x.id) === b.dataset.lista);
    renglones = renglones.concat(l.items.map((i) => ({ cantidad: i.cantidad, texto: i.texto, producto: i.producto_id ? { id: i.producto_id, nombre: i.nombre, presentacion: i.presentacion, precio_ref: i.precio_ref, emoji: i.emoji } : null })));
    pintar();
  });
  en(raiz, 'click', '[data-quitar]', (_, b) => { renglones.splice(Number(b.dataset.quitar), 1); pintar(); });
  en(raiz, 'change', 'input[name=cuando]', (_, i) => { op.cuando = i.value; pintar(); });
  en(raiz, 'change', '#fecha, #franja, #medio, #si_falta', (_, s) => { op[s.id] = s.value; });
  en(raiz, 'click', '#crear', (_, b) => ocupado(b, async () => {
    try {
      const { pedido } = await api('POST', '/op/pedidos', {
        cliente_id: cliente.id, idem: op.idem, medio_pago: op.medio, si_falta: op.si_falta, nota: '',
        cuando: op.cuando === 'ya' ? { tipo: 'ya' } : { tipo: 'dia', fecha: op.fecha, franja: op.franja },
        items: renglones.map((r) => (r.producto ? { producto_id: r.producto.id, cantidad: r.cantidad } : { texto: r.texto, cantidad: r.cantidad })),
      });
      avisar(`Pedido ${pedido.id} creado para ${cliente.nombre}.`);
      ir(`#/pedido/${pedido.id}`);
    } catch (e) {
      const caja = raiz.querySelector('.error-form');
      caja.textContent = e.message;
      caja.hidden = false;
    }
  }));
});

// ---------- Números: la operación comparada con el plan del TP ----------
function barra(valor, max, clase = '') {
  return html`<span class="medidor ${clase}"><span data-ancho="${Math.max(0, Math.min(100, (valor / max) * 100)).toFixed(1)}"></span></span>`;
}
const aplicarMedidas = (raiz) => {
  // Anchos y altos por código: la política de seguridad no admite estilos escritos en el HTML.
  raiz.querySelectorAll('[data-ancho]').forEach((e) => { e.style.width = `${e.dataset.ancho}%`; });
  raiz.querySelectorAll('[data-alto]').forEach((e) => { e.style.height = `${e.dataset.alto}%`; });
  raiz.querySelectorAll('[data-abajo]').forEach((e) => { e.style.bottom = `${e.dataset.abajo}%`; });
};

pantalla('/numeros', { rol: 'operador', barra: 'numeros' }, async ({ raiz, alAviso, vigente }) => {
  async function pintar() {
    const d = await api('GET', '/op/indicadores');
    if (!vigente()) return;
    const r = d.real, p = d.plan, e = d.etapa;
    const tope = Math.max(...d.serie.map((s) => s.pedidos), e.meta[1] || 0) * 1.25;
    const fuentes = [['Envío', r.envio, 'azul'], ['Servicio 6%', r.cargo, 'celeste'], ['Comisión comercios 6%', r.comision, 'naranja']];
    const totalFuentes = fuentes.reduce((s, f) => s + f[1], 0) || 1;
    const totalMedios = Object.values(d.medios).reduce((s, n) => s + n, 0) || 1;
    raiz.innerHTML = html`
      <header class="cabecera"><p class="ayuda">Administración · datos de prueba</p><h1 tabindex="-1">El proyecto en números</h1>
        <p class="bajada">${d.mes.nombre.charAt(0).toUpperCase() + d.mes.nombre.slice(1)}, día ${d.mes.dia} de ${d.mes.dias}. Lo que pasa en la app, comparado con el plan del trabajo.</p></header>

      <section class="tarjeta destacada">
        <p class="titulo-chico">Pedidos del mes</p>
        <p class="numero-grande">${num(r.pedidos)} <span>entregados · proyección del mes: <strong>${num(r.proyeccion)}</strong></span></p>
        <div class="meta"><span>Punto de equilibrio: <strong>${num(p.equilibrio)}</strong> por mes</span><span>${pct(r.proyeccion / p.equilibrio)}</span></div>
        ${barra(r.proyeccion, p.equilibrio)}
        <div class="meta"><span>Capacidad efectiva: <strong>${num(p.capacidad)}</strong> por mes</span><span>${pct(r.proyeccion / p.capacidad)} usada</span></div>
        ${barra(r.proyeccion, p.capacidad, 'medidor-gris')}
        <p class="nota">${icono('check')}<span><strong>Etapa ${e.actual}: ${e.nombre}.</strong> Meta del plan: ${num(e.meta[0])} a ${num(e.meta[1])} pedidos por mes (${e.meses}). ${r.proyeccion >= e.meta[0] ? 'La proyección está dentro de la meta.' : 'Todavía por debajo de la meta.'} El equilibrio llega al ampliar la cobertura.</span></p>
      </section>

      <div class="comparar">
        ${[
          ['Ticket promedio', r.ticket, p.ticket, 'Lo que compra cada cliente'],
          ['Ingreso por pedido', r.ingreso_por_pedido, p.ingreso, 'Envío + 6% servicio + 6% comisión'],
          ['Margen por pedido', r.margen_por_pedido, p.margen, `Ingreso − costo variable (${pesos(p.variable)})`],
        ].map(([t, real, plan, ayuda]) => html`
          <div class="comparacion"><span class="titulo-chico">${t}</span><strong>${pesos(real)}</strong>
            <span>Plan: ${pesos(plan)} <span class="${real >= plan ? 'verde' : 'rojo'}">${real >= plan ? '▲' : '▼'} ${pct(Math.abs(real - plan) / plan)}</span></span>
            <span class="ayuda">${ayuda}</span></div>`)}
        <div class="comparacion"><span class="titulo-chico">Resultado del mes (proyectado)</span><strong class="${d.resultado_proyectado >= 0 ? 'verde' : 'rojo'}">${pesos(d.resultado_proyectado)}</strong>
          <span>Costos fijos: ${pesos(p.fijos)}</span><span class="ayuda">Con el ticket real, el equilibrio es de ${num(d.equilibrio_con_ticket_real)} pedidos</span></div>
      </div>

      <section class="tarjeta" aria-labelledby="t-evol">
        <h2 id="t-evol" class="titulo-chico">Pedidos por mes desde el lanzamiento</h2>
        <div class="grafico" role="img" aria-label="${d.serie.map((s) => `${s.nombre}: ${s.pedidos} pedidos${s.proyectado ? ' (proyectado)' : ''}`).join('; ')}">
          <span class="grafico-linea" data-abajo="${((e.meta[1] / tope) * 100).toFixed(1)}"><span>Meta etapa ${e.actual}: ${num(e.meta[1])}</span></span>
          ${d.serie.map((s) => html`<span class="grafico-col ${s.proyectado ? 'proyectado' : ''}">
            <span class="grafico-valor">${num(s.pedidos)}</span><span class="grafico-barra" data-alto="${((s.pedidos / tope) * 100).toFixed(1)}"></span>
            <span class="grafico-mes">${s.nombre.slice(0, 3)}${s.proyectado ? '*' : ''}</span></span>`)}
        </div>
        <p class="ayuda">* Proyección del mes en curso. El punto de equilibrio (${num(p.equilibrio)}) queda muy por encima: por eso el plan crece por etapas.</p>
        <ul class="por-cobrar">${d.serie.map((s) => html`<li><span>${s.nombre}${s.proyectado ? ' (proyectado)' : ''}</span><span class="${s.resultado >= 0 ? 'verde' : 'rojo'}">${pesos(s.resultado)}</span></li>`)}</ul>
      </section>

      <section class="tarjeta" aria-labelledby="t-fuentes">
        <h2 id="t-fuentes" class="titulo-chico">De dónde sale el ingreso (este mes)</h2>
        <p class="ayuda">En Tu Puerta no gana sobre la mercadería: ${pesos(r.compras)} de compras pasaron directo a los comercios.</p>
        <div class="apilado">${fuentes.map(([, v, c]) => html`<span class="apilado-${c}" data-ancho="${((v / totalFuentes) * 100).toFixed(1)}"></span>`)}</div>
        <ul class="leyenda">${fuentes.map(([t, v, c]) => html`<li><span class="punto punto-${c}"></span><span>${t}</span><strong>${pesos(v)}</strong><span class="ayuda">${pct(v / totalFuentes)}</span></li>`)}</ul>
      </section>

      <section class="tarjeta" aria-labelledby="t-auto">
        <h2 id="t-auto" class="titulo-chico">Sistema automático (Dilema A)</h2>
        <p class="numero-mediano">${num(d.automatizacion.asignados_por_el_sistema)} de ${num(r.pedidos)}</p>
        <p>pedidos del mes los asignó el sistema solo, sin un operador que los reparta a mano. ${d.automatizacion.minutos_promedio ? `Demora promedio desde el pedido hasta la entrega: ${d.automatizacion.minutos_promedio} minutos.` : ''}</p>
        <ul class="leyenda">${Object.entries(d.origen).map(([o, n]) => html`<li><span class="punto punto-${o === 'whatsapp' ? 'naranja' : 'azul'}"></span><span>Pedidos por ${ORIGEN[o]}</span><strong>${num(n)}</strong></li>`)}</ul>
      </section>

      <section class="tarjeta" aria-labelledby="t-medios">
        <h2 id="t-medios" class="titulo-chico">Medios de pago</h2>
        <ul class="barras-h">${Object.entries(d.medios).sort((a, b) => b[1] - a[1]).map(([m, n]) => html`<li><span>${MEDIO[m]}</span>${barra(n, totalMedios)}<strong>${pct(n / totalMedios)}</strong></li>`)}</ul>
      </section>

      <section class="tarjeta" aria-labelledby="t-espera">
        <h2 id="t-espera" class="titulo-chico">Vecinos esperando la próxima etapa</h2>
        <p class="ayuda">Se registraron pero su barrio todavía no tiene cobertura. Es demanda concreta para ampliar la zona.</p>
        <ul class="barras-h">${d.clientes.lista_espera.map((b) => html`<li><span>${b.barrio} <span class="ayuda">(etapa ${b.etapa})</span></span>${barra(b.clientes, d.clientes.lista_espera[0]?.clientes || 1, 'medidor-naranja')}<strong>${b.clientes}</strong></li>`)}</ul>
        <p>${num(d.clientes.activos)} clientes compraron en los últimos 60 días · ${plural(d.clientes.programaciones, 'compra programada activa', 'compras programadas activas')}.</p>
      </section>`.s;
    aplicarMedidas(raiz);
  }
  await pintar();
  alAviso((ev) => { if (ev.estado === 'entregado') pintar().catch(() => {}); });
});

// ---------- Simulador del punto de equilibrio ----------
const ESCENARIOS = [
  ['Plan del TP', { ticket: 25000, pedidos: 1332, comision: true, contratados: false }],
  ['Lanzamiento', { ticket: 25000, pedidos: 100, comision: true, contratados: false }],
  ['Capacidad completa', { ticket: 25000, pedidos: 2210, comision: true, contratados: false }],
  ['Sin comisión', { ticket: 25000, pedidos: 1332, comision: false, contratados: false }],
  ['Ticket $50.000', { ticket: 50000, pedidos: 1332, comision: true, contratados: false }],
  ['Con empleados', { ticket: 25000, pedidos: 1332, comision: true, contratados: true }],
];
let escenario = { ...ESCENARIOS[0][1] };

pantalla('/simulador', { rol: 'operador', barra: 'simulador' }, async ({ raiz, vigente }) => {
  raiz.innerHTML = html`
    <header class="cabecera"><p class="ayuda">Administración</p><h1 tabindex="-1">¿Y si…? Simulador</h1>
      <p class="bajada">La misma cuenta del punto de equilibrio del trabajo. Mové los supuestos y mirá qué pasa.</p></header>
    <div class="dias escenarios" role="group" aria-label="Escenarios del TP">
      ${ESCENARIOS.map(([t], i) => html`<button type="button" class="chip" data-escenario="${i}">${t}</button>`)}
    </div>
    <section class="tarjeta formulario">
      <div class="campo"><label for="ticket">Ticket promedio: <strong id="v-ticket"></strong></label>
        <input type="range" id="ticket" min="10000" max="60000" step="1000"></div>
      <div class="campo"><label for="pedidos">Pedidos por mes: <strong id="v-pedidos"></strong></label>
        <input type="range" id="pedidos" min="0" max="3000" step="1"></div>
      <label class="opcion"><input type="checkbox" id="comision"><span><strong>Los comercios pagan el 6% de comisión</strong><span>Si no aceptan, ese ingreso desaparece</span></span></label>
      <label class="opcion"><input type="checkbox" id="contratados"><span><strong>Los dos puestos fijos son empleados</strong><span>En vez del retiro de los socios: $ 1.765.000 cada uno con cargas sociales</span></span></label>
    </section>
    <div id="salida" aria-live="polite"></div>`.s;
  const $ = (id) => raiz.querySelector(`#${id}`);
  let pedido = 0;
  async function calcular() {
    $('v-ticket').textContent = pesos(Number($('ticket').value));
    $('v-pedidos').textContent = num($('pedidos').value);
    escenario = { ticket: Number($('ticket').value), pedidos: Number($('pedidos').value), comision: $('comision').checked, contratados: $('contratados').checked };
    raiz.querySelectorAll('[data-escenario]').forEach((b) => b.setAttribute('aria-pressed', String(JSON.stringify(ESCENARIOS[b.dataset.escenario][1]) === JSON.stringify(escenario))));
    const mio = ++pedido;
    const { resultado: s, plan } = await api('GET', `/op/simular?ticket=${escenario.ticket}&pedidos=${escenario.pedidos}&comision=${escenario.comision ? 1 : 0}&contratados=${escenario.contratados ? 1 : 0}`);
    if (mio !== pedido || !vigente()) return;
    $('salida').innerHTML = html`
      <section class="tarjeta destacada">
        <div class="resultado-sim"><span>Resultado mensual</span><strong class="${s.resultado >= 0 ? 'verde' : 'rojo'}">${pesos(s.resultado)}</strong></div>
        <div class="resultado-sim"><span>Punto de equilibrio</span><strong>${s.equilibrio ? `${num(s.equilibrio)} pedidos` : 'No se alcanza'}</strong></div>
        ${s.equilibrio ? html`<div class="meta"><span>${num(s.pedidos)} de ${num(s.equilibrio)} pedidos</span><span>${pct(s.pedidos / s.equilibrio)}</span></div>${barra(s.pedidos, s.equilibrio)}` : ''}
        <div class="meta"><span>Capacidad efectiva usada (${num(plan.capacidad)})</span><span>${pct(s.capacidad)}</span></div>${barra(s.pedidos, plan.capacidad, s.capacidad > 1 ? 'medidor-rojo' : 'medidor-gris')}
        ${s.equilibrio > plan.capacidad ? html`<p class="error-form">El equilibrio queda por encima de la capacidad efectiva: así el proyecto no cierra.</p>` : ''}
      </section>
      <section class="tarjeta"><h2 class="titulo-chico">Por pedido</h2>
        <dl class="cuenta cuenta-plana">
          <div><dt>Envío</dt><dd>${pesos(s.envio)}</dd></div>
          <div><dt>Cargo por servicio (6%)</dt><dd>${pesos(s.cargo)}</dd></div>
          <div><dt>Comisión del comercio (6%)</dt><dd>${pesos(s.comision)}</dd></div>
          <div class="cuenta-total"><dt>Ingreso</dt><dd>${pesos(s.ingreso)}</dd></div>
          <div><dt>Costo variable (balance de insumos)</dt><dd>− ${pesos(s.variable)}</dd></div>
          <div class="cuenta-total"><dt>Margen de contribución</dt><dd>${pesos(s.margen)}</dd></div>
        </dl>
        <p class="formula">PE = ${pesos(s.fijos)} ÷ ${pesos(s.margen)} = <strong>${s.equilibrio ? num(s.equilibrio) : '—'}</strong> pedidos por mes</p>
      </section>
      <section class="tarjeta"><h2 class="titulo-chico">¿Qué parte de la demanda hay que captar?</h2>
        <p class="ayuda">Pedidos del equilibrio sobre la demanda aparente de cada etapa (Actividad 3).</p>
        <ul class="barras-h">${plan.etapas.map((et, i) => html`<li><span>Etapa ${et.numero}: ${et.nombre}<br><span class="ayuda">${num(et.demanda)} pedidos por mes</span></span>
          ${barra(s.cuotaPorEtapa[i] || 0, 1, (s.cuotaPorEtapa[i] || 0) > 0.5 ? 'medidor-rojo' : '')}<strong>${s.cuotaPorEtapa[i] ? pct(s.cuotaPorEtapa[i], 1) : '—'}</strong></li>`)}</ul>
      </section>
      <section class="tarjeta"><h2 class="titulo-chico">Costos fijos por mes: ${pesos(s.fijos)}</h2>
        <ul class="por-cobrar">${plan.costosFijos.map(([t, v]) => html`<li><span>${t}</span><span>${pesos(escenario.contratados && /socio/.test(t) ? 1765000 : v)}</span></li>`)}</ul></section>`.s;
    aplicarMedidas($('salida'));
  }
  const cargar = (e) => {
    $('ticket').value = e.ticket; $('pedidos').value = e.pedidos; $('comision').checked = e.comision; $('contratados').checked = e.contratados;
    calcular();
  };
  let espera;
  raiz.addEventListener('input', (e) => { if (e.target.type === 'range') { clearTimeout(espera); espera = setTimeout(calcular, 120); } });
  raiz.addEventListener('change', (e) => { if (e.target.type === 'checkbox') calcular(); });
  en(raiz, 'click', '[data-escenario]', (_, b) => cargar(ESCENARIOS[b.dataset.escenario][1]));
  cargar(escenario);
});

// ---------- Equipo: repartidores y comercios adheridos ----------
pantalla('/equipo', { rol: 'operador', barra: 'equipo' }, async ({ raiz }) => {
  async function pintar() {
    const [{ repartidores, pago_por_entrega }, { comercios }] = await Promise.all([api('GET', '/op/repartidores'), api('GET', '/op/comercios')]);
    const pendientes = repartidores.filter((r) => !r.activo);
    raiz.innerHTML = html`
      <header class="cabecera cabecera-fila"><div><p class="ayuda">${estado.usuario.nombre} · ${estado.usuario.puesto}</p><h1 tabindex="-1">Equipo</h1></div>
        <button type="button" class="boton boton-texto" id="salir">Cerrar sesión</button></header>
      <h2 class="titulo-seccion">Repartidores independientes</h2>
      <p class="ayuda">Movilidad propia, ${pesos(pago_por_entrega)} por entrega (Dilema B). Se liquidan una vez por semana.</p>
      ${pendientes.map((r) => html`<article class="encargo encargo-recibido" data-rep="${r.id}"><header><h3>${r.nombre}</h3><span class="sello sello-aviso">Quiere repartir</span></header>
        <p>${r.vehiculo} · ${r.barrio} · ${telefono(r.celular)}</p><div class="encargo-acciones"><button type="button" class="boton boton-principal boton-chico" data-aprobar>Habilitar</button></div></article>`)}
      <ul class="lista">${repartidores.filter((r) => r.activo).map((r) => html`
        <li class="encargo" data-rep="${r.id}"><header><h3>${r.nombre}</h3>
          <span class="sello sello-${r.en_curso ? 'marcha' : r.disponible ? 'ok' : 'gris'}">${r.en_curso ? `${plural(r.en_curso, 'pedido', 'pedidos')} en curso` : r.disponible ? 'Disponible' : 'No disponible'}</span></header>
          <p>${r.vehiculo} · ${r.barrio} · ${num(r.entregas_mes)} entregas este mes</p>
          <div class="encargo-acciones"><span>A pagar: <strong>${pesos(r.a_pagar)}</strong></span>
            ${r.a_pagar ? html`<button type="button" class="boton boton-claro boton-chico" data-pagar>Marcar pagado</button>` : ''}</div></li>`)}</ul>
      <h2 class="titulo-seccion">Comercios adheridos</h2>
      <p class="ayuda">Comisión del ${pct(0.06)} sobre lo que compran nuestros repartidores. Sin estos convenios el equilibrio sube a 3.910 pedidos.</p>
      <ul class="lista">${comercios.map((c) => html`
        <li class="encargo"><header><h3>${c.nombre}</h3><span class="sello sello-gris">${c.rubro}</span></header>
          <p>${c.direccion}, ${c.barrio}${c.atiende ? html` · atiende: ${c.atiende}` : ' · para la etapa 3'}</p>
          <div class="encargo-acciones"><span>${num(c.pedidos_mes)} pedidos · compras ${pesos(c.compras_mes)}</span><span>Comisión: <strong>${pesos(c.comision_mes)}</strong></span></div></li>`)}</ul>
      <section class="tarjeta"><h2 class="titulo-chico">Mostrar la app en un celular</h2>
        <a class="boton boton-claro" href="#/celular">${icono('qr')}<span>Ver el código QR</span></a></section>`.s;
  }
  await pintar();
  en(raiz, 'click', '[data-aprobar]', (_, b) => ocupado(b, async () => { await api('POST', `/op/repartidores/${b.closest('[data-rep]').dataset.rep}/aprobar`, {}); avisar('Repartidor habilitado.'); pintar(); }));
  en(raiz, 'click', '[data-pagar]', async (_, b) => {
    if (!await confirmar({ titulo: '¿Marcar como pagado?', texto: 'Hacelo cuando le hayas transferido lo pendiente.', si: 'Sí, ya le pagué', no: 'Volver' })) return;
    ocupado(b, async () => { const r = await api('POST', `/op/repartidores/${b.closest('[data-rep]').dataset.rep}/pagar`, {}); avisar(`Liquidadas ${plural(r.pagados, 'entrega', 'entregas')}.`); pintar(); });
  });
  en(raiz, 'click', '#salir', async () => { if (await confirmar({ titulo: '¿Cerrar sesión?', si: 'Sí, cerrar', no: 'Volver' })) salir(); });
});
