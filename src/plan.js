// Números del Trabajo Práctico Integrador de En Tu Puerta (Formulación y Evaluación de Proyectos).
// El sistema usa estas mismas reglas para cobrar cada pedido, y el panel compara la operación con el plan.

export const PLAN = {
  // Lo que paga el cliente y el comercio (Actividad 1 y "Margen por pedido")
  envio: 2000,                // envío fijo por pedido
  cargoServicio: 0.06,        // 6% de la compra, lo paga el cliente
  comisionComercio: 0.06,     // 6% de la compra, lo paga el comercio adherido
  ticketPromedio: 25000,      // p de la Actividad 3

  // Balance de insumos: costo variable por pedido
  insumos: {
    repartidor: 2000,         // pago al repartidor independiente
    bolsas: 150,
    medioDePago: 0.015,       // 1,5% sobre lo que paga el cliente
    datos: 20,
    merma: 0.005,             // 0,5% de la compra
  },

  // Costos fijos mensuales
  costosFijos: [
    ['Administrador general (socio)', 1000000],
    ['Encargado de operaciones (socio)', 1000000],
    ['Soporte técnico del sistema', 300000],
    ['Contador', 150000],
    ['Alquiler y servicios de la oficina', 350000],
    ['Internet, telefonía, hosting y dominio', 80000],
    ['Publicidad en redes sociales (mínima)', 50000],
    ['Seguros, librería y varios', 100000],
  ],
  // Sensibilidad: si los dos puestos fijos fueran empleados de convenio con cargas sociales
  costoPuestoContratado: 1765000,

  inversionInicial: 14050000,
  capacidadTeorica: 3000,
  capacidadEfectiva: 2210,

  // Crecimiento por etapas (Actividad 3)
  etapas: [
    { numero: 1, nombre: 'Zona inicial', personas: 20000, demanda: 1900, meta: [100, 300], meses: 'Meses 1 a 3' },
    { numero: 2, nombre: '100.000 personas', personas: 100000, demanda: 9500, meta: [1400, 1400], meses: 'Meses 4 a 12' },
    { numero: 3, nombre: 'Toda la ciudad', personas: 320990, demanda: 30494, meta: [2000, null], meses: 'Año 2' },
  ],
};

export const totalCostosFijos = (contratados = false) =>
  PLAN.costosFijos.reduce((s, [, v]) => s + v, 0) + (contratados ? 2 * (PLAN.costoPuestoContratado - 1000000) : 0);

const redondear10 = (n) => Math.round(n / 10) * 10;

/** Lo que se cobra en un pedido según el monto de la compra. */
export function cobroDelPedido(compra, { conComision = true } = {}) {
  const cargo = Math.round(compra * PLAN.cargoServicio);
  const comision = conComision ? Math.round(compra * PLAN.comisionComercio) : 0;
  return { compra, envio: PLAN.envio, cargo, comision, totalCliente: compra + PLAN.envio + cargo, ingreso: PLAN.envio + cargo + comision };
}

/** Costo variable de un pedido (balance de insumos). Con la compra de $25.000 da $2.725, como en el TP. */
export function costoVariable(compra) {
  const i = PLAN.insumos;
  const totalCliente = compra + PLAN.envio + Math.round(compra * PLAN.cargoServicio);
  return i.repartidor + i.bolsas + i.datos + redondear10(totalCliente * i.medioDePago) + Math.round(compra * i.merma);
}

/** Simulación del punto de equilibrio: la misma cuenta del TP, con los supuestos que se elijan. */
export function simular({ ticket = PLAN.ticketPromedio, pedidos = 1332, conComision = true, contratados = false } = {}) {
  const c = cobroDelPedido(ticket, { conComision });
  const variable = costoVariable(ticket);
  const margen = c.ingreso - variable;
  const fijos = totalCostosFijos(contratados);
  // Pedidos necesarios para cubrir los costos fijos, redondeado para arriba: con uno menos se pierde plata.
  const equilibrio = margen > 0 ? Math.ceil(fijos / margen) : null;
  return {
    ticket, pedidos, ingreso: c.ingreso, envio: c.envio, cargo: c.cargo, comision: c.comision,
    variable, margen, fijos, equilibrio,
    resultado: pedidos * margen - fijos,
    capacidad: pedidos / PLAN.capacidadEfectiva,
    cuotaPorEtapa: PLAN.etapas.map((e) => (equilibrio ? equilibrio / e.demanda : null)),
  };
}
