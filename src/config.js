// Configuración central. Todo se puede cambiar con variables de entorno.
import path from 'node:path';
import fs from 'node:fs';

export const RAIZ = path.resolve(import.meta.dirname, '..');
export const PUBLICO = path.join(RAIZ, 'public');
// En Vercel solo se puede escribir en /tmp: la base vive ahí mientras dure la copia del servidor.
export const EN_VERCEL = Boolean(process.env.VERCEL);
export const DATOS = path.resolve(process.env.DATOS_DIR || (EN_VERCEL ? '/tmp/entupuerta' : path.join(RAIZ, 'datos')));
export const PUERTO = Number(process.env.PORT) || 3000;
export const PRODUCCION = process.env.NODE_ENV === 'production';
// En modo demo se cargan datos de prueba y la pantalla de ingreso muestra las cuentas de ejemplo.
export const MODO_DEMO = process.env.MODO_DEMO !== '0';
// Activar solo si la app corre detrás de un proxy de confianza (Render, Railway, nginx).
export const CONFIAR_PROXY = process.env.CONFIAR_PROXY === '1' || EN_VERCEL;
export const NOMBRE_APP = 'En Tu Puerta';
export const ESLOGAN = 'Tus compras siempre a disposición';
export const CIUDAD = 'San Salvador de Jujuy';

// Etapa de cobertura vigente (1 = zona inicial, 2 = 100.000 personas, 3 = toda la ciudad).
export const ETAPA_ACTUAL = Number(process.env.ETAPA) || 1;
// WhatsApp de atención al cliente (encargado de operaciones). Número de prueba.
export const WHATSAPP_ATENCION = process.env.WHATSAPP_ATENCION || '3885550900';
// Alias para cobros por transferencia o billetera virtual. De prueba.
export const ALIAS_COBRO = process.env.ALIAS_COBRO || 'entupuerta.pagos';

export const LIMITES = {
  sesionDias: 30,
  fallosAntesDeBloqueo: 5,
  bloqueoMinutos: 15,
  fallosPorIp: 40,
  pedidosPorMinutoIp: Number(process.env.LIMITE_API) || 600,
  pedidosActivosPorCliente: 4,
  pedidosPorRepartidor: 2,       // pedidos simultáneos que puede llevar un repartidor
  minutosParaAceptar: 3,         // si el repartidor no acepta en ese tiempo, se ofrece a otro
  cuerpoJson: 32 * 1024,
};

fs.mkdirSync(DATOS, { recursive: true });
