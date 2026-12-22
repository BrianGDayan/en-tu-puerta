// Ingreso y creación de cuenta.
import { pantalla, html, api, estado, ir, icono, encabezado, opcionesBarrio, mostrarErrorDeCampo, conectarAvisos, telefono, en, logotipo, plato, crudo } from './nucleo.js';

function entrar(usuario) {
  estado.usuario = usuario;
  conectarAvisos();
  ir('#/');
}

const campoClave = (rol, nueva) => html`
  <div class="campo">
    <label for="clave">${rol === 'cliente' ? 'Clave' : rol === 'repartidor' ? 'Contraseña' : 'Clave o contraseña'}</label>
    ${nueva ? html`<p class="ayuda">${rol === 'cliente'
      ? 'Elegí 6 números que te acuerdes, como la clave del cajero. No uses 123456.'
      : 'Al menos 8 letras o números.'}</p>` : ''}
    <div class="con-boton">
      <input id="clave" name="clave" type="password" required autocomplete="${nueva ? 'new-password' : 'current-password'}"
        ${rol === 'cliente' ? html`inputmode="numeric" maxlength="6"` : html`maxlength="72"`}>
      <button type="button" class="boton boton-claro boton-chico" id="ver-clave" aria-pressed="false">Mostrar</button>
    </div>
  </div>`;

function activarVerClave(raiz) {
  const b = raiz.querySelector('#ver-clave');
  b?.addEventListener('click', () => {
    const i = raiz.querySelector('#clave');
    const ver = i.type === 'password';
    i.type = ver ? 'text' : 'password';
    b.textContent = ver ? 'Ocultar' : 'Mostrar';
    b.setAttribute('aria-pressed', String(ver));
  });
}

const QUIEN = { cliente: 'Clientes', repartidor: 'Repartidores', operador: 'Equipo En Tu Puerta' };
const botonDemo = (d) => html`
  <button type="button" class="boton boton-claro demo-boton" data-demo="${d.celular}" data-clave="${d.clave}">
    <strong>${d.nombre}</strong><span>${d.puesto || telefono(d.celular)}</span>
  </button>`;

pantalla('/ingresar', { rol: 'publica', soloSinSesion: true }, ({ raiz }) => {
  raiz.innerHTML = html`
    <div class="portada">
      ${logotipo()}
      <p class="portada-eslogan">${estado.eslogan}</p>
      <p class="portada-bajada">Compramos tus víveres en los comercios de tu barrio y te los llevamos a tu casa.</p>
    </div>
    <form class="tarjeta formulario" id="f-ingreso" novalidate>
      <h1 class="titulo-chico" tabindex="-1">Ingresá con tu celular</h1>
      <div class="campo">
        <label for="celular">Tu número de celular</label>
        <p class="ayuda">Con el código de área. Por ejemplo: 388 555 0101</p>
        <input id="celular" name="celular" type="tel" inputmode="numeric" autocomplete="tel-national" required>
      </div>
      ${campoClave('equipo', false)}
      <p class="error-form" role="alert" hidden></p>
      <button class="boton boton-principal boton-grande" type="submit">Ingresar</button>
    </form>
    <a class="boton boton-claro boton-grande" href="#/registro">Crear una cuenta nueva</a>
    ${estado.demo.length ? html`
      <section class="tarjeta demo" aria-labelledby="t-demo">
        <h2 id="t-demo">Cuentas de prueba</h2>
        <p class="ayuda">Este prototipo trae datos de ejemplo. Tocá una cuenta para entrar sin escribir nada.</p>
        ${['cliente', 'repartidor', 'operador'].map((rol) => html`
          <h3>${QUIEN[rol]}</h3>
          <div class="demo-lista">${estado.demo.filter((d) => d.rol === rol).map(botonDemo)}</div>`)}
      </section>` : ''}
    <a class="boton boton-texto" href="#/celular">${icono('qr')}<span>Abrir esta app en un celular</span></a>`.s;
  activarVerClave(raiz);
  const form = raiz.querySelector('#f-ingreso');
  const ingresar = async (celular, clave, boton) => {
    boton.disabled = true;
    try {
      const d = await api('POST', '/ingresar', { celular, clave });
      entrar(d.usuario);
    } catch (e) {
      mostrarErrorDeCampo(form, e);
      boton.disabled = false;
    }
  };
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    ingresar(form.celular.value, form.clave.value, form.querySelector('[type=submit]'));
  });
  en(raiz, 'click', '[data-demo]', (_, b) => ingresar(b.dataset.demo, b.dataset.clave, b));
});

pantalla('/registro', { rol: 'publica', soloSinSesion: true }, ({ raiz }) => {
  raiz.innerHTML = html`
    ${encabezado('Crear una cuenta', '#/ingresar')}
    <p class="bajada">¿Cómo vas a usar ${estado.app}?</p>
    <a class="opcion-grande" href="#/registro/cliente">
      ${plato({ emoji: '🛒', categoria: 'lacteos' }, 'plato-m')}
      <span><strong>Quiero hacer mis compras</strong><span>Armo mi lista y me traen los víveres a casa.</span></span>
    </a>
    <a class="opcion-grande" href="#/registro/repartidor">
      ${plato({ emoji: '🛵', categoria: 'panaderia' }, 'plato-m')}
      <span><strong>Quiero repartir</strong><span>Con mi moto, bici o auto. Cobro $ 2.000 por cada entrega.</span></span>
    </a>`.s;
});

pantalla('/registro/:rol', { rol: 'publica', soloSinSesion: true }, ({ raiz, params }) => {
  const rol = params.rol === 'repartidor' ? 'repartidor' : 'cliente';
  raiz.innerHTML = html`
    ${encabezado(rol === 'cliente' ? 'Tus datos' : 'Tus datos para repartir', '#/registro')}
    <form class="tarjeta formulario" id="f-registro" novalidate>
      <div class="campo">
        <label for="nombre">Tu nombre y apellido</label>
        <input id="nombre" name="nombre" required autocomplete="name" maxlength="60">
      </div>
      <div class="campo">
        <label for="celular">Tu número de celular</label>
        <p class="ayuda">Con el código de área. Por ejemplo: 388 555 0101</p>
        <input id="celular" name="celular" type="tel" inputmode="numeric" required autocomplete="tel-national">
      </div>
      ${campoClave(rol, true)}
      <div class="campo">
        <label for="barrio_id">${rol === 'cliente' ? 'Tu barrio' : 'Barrio donde vivís'}</label>
        ${rol === 'cliente' ? html`<p class="ayuda">Empezamos por algunos barrios y vamos sumando. Si todavía no llegamos al tuyo, te anotamos y te avisamos.</p>` : ''}
        <select id="barrio_id" name="barrio_id" required>${opcionesBarrio(null)}</select>
      </div>
      ${rol === 'cliente' ? html`
        <div class="campo">
          <label for="direccion">Tu dirección</label>
          <p class="ayuda">Calle y número. Si es un departamento, piso y letra.</p>
          <input id="direccion" name="direccion" required autocomplete="street-address" maxlength="120">
        </div>
        <div class="campo">
          <label for="referencia">Una seña para encontrar tu casa (si querés)</label>
          <input id="referencia" name="referencia" maxlength="160" placeholder="Por ejemplo: rejas verdes, al lado del kiosco">
        </div>` : html`
        <fieldset class="eleccion eleccion-fila">
          <legend>¿Con qué repartís?</legend>
          ${estado.vehiculos.map((veh, i) => html`<label class="opcion"><input type="radio" name="vehiculo" value="${veh}" ${i === 0 ? html`checked` : ''}><span><strong>${veh}</strong></span></label>`)}
        </fieldset>
        <p class="nota">${icono('moto')}<span>Trabajás con tu propia movilidad y cobrás $ 2.000 por entrega. Operaciones revisa tus datos y te habilita.</span></p>`}
      <p class="error-form" role="alert" hidden></p>
      <button class="boton boton-principal boton-grande" type="submit">Crear mi cuenta</button>
    </form>`.s;
  activarVerClave(raiz);
  const form = raiz.querySelector('#f-registro');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const boton = form.querySelector('[type=submit]');
    boton.disabled = true;
    const datos = Object.fromEntries(new FormData(form));
    try {
      const d = await api('POST', '/registro', { ...datos, rol, barrio_id: datos.barrio_id ? Number(datos.barrio_id) : undefined });
      entrar(d.usuario);
    } catch (err) {
      mostrarErrorDeCampo(form, err);
      boton.disabled = false;
    }
  });
});

// Código QR para abrir la app en un celular conectado a la misma red (útil para mostrarla en la mesa de examen).
pantalla('/celular', { rol: 'publica' }, async ({ raiz }) => {
  const { direcciones } = await api('GET', '/celular');
  raiz.innerHTML = html`
    ${encabezado('Abrir en un celular', estado.usuario ? '#/' : '#/ingresar')}
    ${direcciones.length ? html`
      <p class="bajada">Apuntá la cámara del celular a este código. El celular tiene que estar en la misma red wifi que esta computadora.</p>
      ${direcciones.map((d) => html`
        <figure class="tarjeta qr">
          <span class="qr-imagen">${crudo(d.svg)}</span>
          <figcaption>${d.url}</figcaption>
        </figure>`)}` : html`<p class="vacio">Esta computadora no está conectada a ninguna red. Conectala al wifi o al punto de acceso del celular.</p>`}
    <section class="tarjeta">
      <h2 class="titulo-chico">Si no hay wifi</h2>
      <ol class="ayuda-pasos">
        <li>En el celular, prendé el <strong>punto de acceso</strong> (compartir internet).</li>
        <li>Conectá la computadora a esa red.</li>
        <li>Volvé a abrir esta pantalla y escaneá el código nuevo.</li>
      </ol>
    </section>`.s;
});
