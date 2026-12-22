// Punto de entrada. Uso:  npm start   →   http://localhost:3000
import http from 'node:http';
import os from 'node:os';
import { atender } from './src/http.js';
import { PUERTO, NOMBRE_APP } from './src/config.js';
import { preparar } from './src/app.js';
import { iniciarTareas } from './src/pedidos.js';
import qrcode from './src/vendor/qrcode.mjs';

if (await preparar()) console.log('Base nueva: se cargaron los datos de prueba.');
iniciarTareas(); // libera entregas programadas y reasigna pedidos sin respuesta

const servidor = http.createServer(atender);
servidor.headersTimeout = 15000;   // corta conexiones que no terminan de mandar el pedido
servidor.requestTimeout = 0;       // los avisos en vivo mantienen la conexión abierta
servidor.listen(PUERTO, '0.0.0.0', () => {
  console.log(`\n${NOMBRE_APP} está funcionando.\n`);
  console.log(`  En esta computadora:  http://localhost:${PUERTO}`);
  const redes = [];
  for (const lista of Object.values(os.networkInterfaces())) {
    for (const red of lista || []) if (red.family === 'IPv4' && !red.internal) redes.push(`http://${red.address}:${PUERTO}`);
  }
  for (const url of redes) console.log(`  Desde un celular en la misma red:  ${url}`);
  if (redes[0] && process.stdout.isTTY) {
    // Código QR en la terminal: se escanea con la cámara del celular y abre la app.
    const qr = qrcode(0, 'L');
    qr.addData(redes[0]);
    qr.make();
    console.log(`\nEscaneá este código con el celular para abrir ${redes[0]}:\n`);
    console.log(qr.createASCII(1, 2));
  }
  console.log('\nPara apagar: Ctrl + C\n');
});

for (const senal of ['SIGINT', 'SIGTERM']) {
  process.on(senal, () => {
    servidor.close(() => process.exit(0));
    servidor.closeAllConnections();
  });
}
