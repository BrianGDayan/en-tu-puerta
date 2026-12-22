// Service worker mínimo: permite instalar la app en el celular ("Agregar a pantalla de inicio").
// No guarda nada en caché a propósito: siempre se muestran los datos actuales del servidor.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
