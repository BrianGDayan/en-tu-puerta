// Las cuentas del sistema tienen que dar lo mismo que el Trabajo Práctico Integrador.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLAN, cobroDelPedido, costoVariable, simular, totalCostosFijos } from '../src/plan.js';

test('cobro de un pedido de $25.000 (Actividad 1)', () => {
  const c = cobroDelPedido(25000);
  assert.equal(c.envio, 2000);
  assert.equal(c.cargo, 1500);      // 6% al cliente
  assert.equal(c.comision, 1500);   // 6% al comercio adherido
  assert.equal(c.ingreso, 5000);    // ingreso de En Tu Puerta por pedido
  assert.equal(c.totalCliente, 28500);
});

test('costo variable: balance de insumos de $2.725', () => {
  assert.equal(costoVariable(25000), 2725);
});

test('costos fijos de $3.030.000 y punto de equilibrio de 1.332 pedidos', () => {
  assert.equal(totalCostosFijos(), 3030000);
  const s = simular();
  assert.equal(s.margen, 2275);
  assert.equal(s.equilibrio, 1332);
  assert.equal(s.resultado, 300); // 1.332 × 2.275 − 3.030.000
  assert.ok(simular({ pedidos: 1331 }).resultado < 0, 'con un pedido menos hay pérdida');
});

test('capacidad efectiva de 2.210 pedidos por mes', () => {
  assert.equal(PLAN.capacidadEfectiva, 2210);
  assert.equal(simular({ pedidos: 2210 }).resultado, 2210 * 2275 - 3030000);
});

test('cuota de mercado necesaria por etapa (Actividad 3)', () => {
  const [e1, e2, e3] = simular().cuotaPorEtapa;
  assert.equal((e1 * 100).toFixed(1), '70.1');
  assert.equal((e2 * 100).toFixed(1), '14.0');
  assert.equal((e3 * 100).toFixed(1), '4.4');
});

test('sensibilidad: sin la comisión de los comercios el equilibrio sube a 3.910', () => {
  const s = simular({ conComision: false });
  assert.equal(s.margen, 775);
  assert.equal(s.equilibrio, 3910);
});

test('sensibilidad: con personal contratado en vez de los socios', () => {
  const s = simular({ contratados: true });
  assert.equal(s.fijos, 4560000);
  assert.equal(s.equilibrio, 2005);
  assert.ok(simular({ contratados: true, pedidos: 2005 }).resultado >= 0);
  assert.ok(simular({ contratados: true, pedidos: 2004 }).resultado < 0);
});
