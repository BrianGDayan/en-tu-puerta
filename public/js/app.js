// Arranque de la aplicación.
import { cargarInicio, pintarRuta, letra, html } from './nucleo.js';
import './acceso.js';
import './cliente.js';
import './repartidor.js';
import './operaciones.js';

letra();
try {
  await cargarInicio();
  window.addEventListener('hashchange', pintarRuta);
  pintarRuta();
} catch (e) {
  document.getElementById('pantalla').innerHTML = html`
    <div class="vacio"><p class="vacio-titulo">No pudimos conectar</p><p>${e.message}</p>
    <a class="boton boton-principal" href="/">Probar de nuevo</a></div>`.s;
}
if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('/sw.js').catch(() => {});
