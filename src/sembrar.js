// Datos de prueba para mostrar el prototipo. Son inventados: ninguna persona, comercio ni teléfono es real.
// Simulan los primeros meses de la etapa 1 (zona inicial) del TP: el mes de lanzamiento, el segundo mes y el actual.
// Uso:  npm run reiniciar   (borra la base y la vuelve a cargar)
import fs from 'node:fs';
import path from 'node:path';
import { DATOS } from './config.js';

if (process.argv.includes('--borrar')) {
  for (const f of ['entupuerta.db', 'entupuerta.db-wal', 'entupuerta.db-shm']) fs.rmSync(path.join(DATOS, f), { force: true });
}

const { db, q, tx, diaLocal, sumarDias } = await import('./db.js');
const { derivarClave } = await import('./auth.js');
const { indexarProducto } = await import('./catalogo.js');
const { cobroDelPedido, PLAN } = await import('./plan.js');

const COMERCIOS = [
  ['Autoservicio El Ceibo', 'Autoservicio', 'Centro', 'Belgrano 1150', '3885550301'],
  ['Despensa Doña Ana', 'Almacén y despensa', 'Ciudad de Nieva', 'Av. Bolivia 980', '3885550302'],
  ['Minimercado Los Perales', 'Minimercado', 'Los Perales', 'Los Lapachos 233', '3885550303'],
  ['Almacén y Verdulería San Martín', 'Almacén y verdulería', 'Gorriti', 'Salta 890', '3885550304'],
  ['Autoservicio La Loma', 'Autoservicio', 'Alto Comedero', 'Av. Forestal 1450', '3885550305'],
];

// [barrio, etapa, comercio más cercano]
const BARRIOS = [
  ['Centro', 1, 1], ['Ciudad de Nieva', 1, 2], ['Los Perales', 1, 3], ['Gorriti', 1, 4], ['Cuyaya', 1, 1],
  ['San Pedrito', 2, 4], ['Mariano Moreno', 2, 2], ['Villa San Martín', 2, 4], ['Bajo La Viña', 2, 3], ['Alto La Viña', 2, 3],
  ['Chijra', 2, 3], ['Malvinas', 2, 5], ['Coronel Arias', 2, 5], ['Almirante Brown', 2, 1], ['Luján', 2, 1],
  ['Villa Belgrano', 2, 2], ['Castañeda', 2, 4], ['Santa Rosa', 2, 4],
  ['Alto Comedero', 3, 5], ['Campo Verde', 3, 5], ['Los Huaicos', 3, 2], ['San Francisco de Álava', 3, 1],
  ['Alto Padilla', 3, 4], ['Villa Jardín de Reyes', 3, 2],
];

// [nombre, presentación, categoría, precio de referencia, emoji, sinónimos]
const PRODUCTOS = [
  ['Yerba mate', '1 kg', 'almacen', 5800, '🧉', 'yerba mate'],
  ['Azúcar', '1 kg', 'almacen', 1600, '🍚', 'azucar'],
  ['Arroz largo fino', '1 kg', 'almacen', 2100, '🍚', 'arroz'],
  ['Fideos tallarines', '500 g', 'almacen', 1400, '🍝', 'fideos tallarin pasta spaghetti'],
  ['Fideos mostachol', '500 g', 'almacen', 1400, '🍝', 'fideos pasta mostacholes'],
  ['Aceite de girasol', '1,5 L', 'almacen', 4200, '🫙', 'aceite'],
  ['Harina 000', '1 kg', 'almacen', 1200, '🌾', 'harina'],
  ['Polenta', '500 g', 'almacen', 1300, '🌽', 'polenta'],
  ['Puré de tomate', '520 g', 'almacen', 1100, '🥫', 'pure tomate salsa'],
  ['Lentejas', '400 g', 'almacen', 1900, '🫘', 'lentejas legumbres'],
  ['Atún al natural', 'lata', 'almacen', 3000, '🐟', 'atun lata'],
  ['Sal fina', '500 g', 'almacen', 900, '🧂', 'sal'],
  ['Café molido', '250 g', 'almacen', 5500, '☕', 'cafe'],
  ['Mate cocido', '50 saquitos', 'almacen', 1800, '🍵', 'mate cocido saquitos'],
  ['Té', '50 saquitos', 'almacen', 1400, '🍵', 'te saquitos'],
  ['Galletitas de agua', '3 paquetes', 'almacen', 1900, '🍘', 'galletitas galletas crackers'],
  ['Galletitas dulces', '300 g', 'almacen', 1600, '🍪', 'galletitas galletas dulces'],
  ['Dulce de leche', '400 g', 'almacen', 3000, '🍯', 'dulce leche'],
  ['Mermelada de durazno', '390 g', 'almacen', 2600, '🍑', 'mermelada dulce'],
  ['Tapas de empanadas', '12 unidades', 'almacen', 1500, '🥟', 'tapas empanadas masa'],
  ['Arvejas', 'lata', 'almacen', 1100, '🟢', 'arvejas lata'],
  ['Leche entera', '1 L', 'lacteos', 1900, '🥛', 'leche entera sachet'],
  ['Leche descremada', '1 L', 'lacteos', 1950, '🥛', 'leche descremada light'],
  ['Yogur bebible', '1 L', 'lacteos', 2600, '🥤', 'yogur yogurt'],
  ['Queso cremoso', '500 g', 'lacteos', 6000, '🧀', 'queso cremoso'],
  ['Queso rallado', '150 g', 'lacteos', 2900, '🧀', 'queso rallado'],
  ['Manteca', '200 g', 'lacteos', 2900, '🧈', 'manteca'],
  ['Huevos', 'docena', 'lacteos', 3300, '🥚', 'huevos huevo maple'],
  ['Crema de leche', '200 ml', 'lacteos', 2200, '🥛', 'crema'],
  ['Pan francés', '1 kg', 'panaderia', 3200, '🥖', 'pan frances flauta'],
  ['Pan lactal', '550 g', 'panaderia', 3600, '🍞', 'pan lactal molde'],
  ['Facturas', '6 unidades', 'panaderia', 3000, '🥐', 'facturas medialunas'],
  ['Bizcochos de grasa', '250 g', 'panaderia', 1500, '🥯', 'bizcochos'],
  ['Papa', '1 kg', 'verduleria', 1300, '🥔', 'papa papas'],
  ['Cebolla', '1 kg', 'verduleria', 1200, '🧅', 'cebolla'],
  ['Tomate', '1 kg', 'verduleria', 2500, '🍅', 'tomate'],
  ['Zanahoria', '1 kg', 'verduleria', 1200, '🥕', 'zanahoria'],
  ['Zapallo', '1 kg', 'verduleria', 1100, '🎃', 'zapallo calabaza'],
  ['Lechuga', 'unidad', 'verduleria', 1500, '🥬', 'lechuga verdura'],
  ['Banana', '1 kg', 'verduleria', 2400, '🍌', 'banana bananas'],
  ['Manzana', '1 kg', 'verduleria', 2800, '🍎', 'manzana manzanas'],
  ['Naranja', '1 kg', 'verduleria', 1600, '🍊', 'naranja naranjas'],
  ['Limón', '1 kg', 'verduleria', 2000, '🍋', 'limon limones'],
  ['Carne picada común', '1 kg', 'carniceria', 9500, '🥩', 'carne picada'],
  ['Pollo entero', '1 kg', 'carniceria', 4800, '🍗', 'pollo'],
  ['Milanesas de carne', '1 kg', 'carniceria', 11000, '🥩', 'milanesas milanesa carne'],
  ['Asado', '1 kg', 'carniceria', 12000, '🍖', 'asado tira'],
  ['Pechuga de pollo', '1 kg', 'carniceria', 7800, '🍗', 'pechuga pollo'],
  ['Salchichas', '6 unidades', 'carniceria', 2400, '🌭', 'salchichas panchos'],
  ['Jamón cocido', '200 g', 'carniceria', 3800, '🥓', 'jamon fiambre'],
  ['Agua mineral', '2 L', 'bebidas', 1400, '💧', 'agua'],
  ['Gaseosa cola', '2,25 L', 'bebidas', 3300, '🥤', 'gaseosa coca cola'],
  ['Gaseosa naranja', '2,25 L', 'bebidas', 3100, '🥤', 'gaseosa naranja'],
  ['Jugo en polvo', '5 sobres', 'bebidas', 1500, '🧃', 'jugo sobres'],
  ['Vino tinto', '750 ml', 'bebidas', 4500, '🍷', 'vino'],
  ['Soda', '2 L', 'bebidas', 1200, '🫧', 'soda sifon'],
  ['Lavandina', '1 L', 'limpieza', 1100, '🧴', 'lavandina cloro'],
  ['Detergente', '750 ml', 'limpieza', 2300, '🧽', 'detergente lavavajilla'],
  ['Jabón en polvo', '800 g', 'limpieza', 4500, '🧺', 'jabon polvo ropa'],
  ['Suavizante', '900 ml', 'limpieza', 2900, '🧺', 'suavizante ropa'],
  ['Limpiador de pisos', '900 ml', 'limpieza', 2200, '🧴', 'limpiador piso desodorante'],
  ['Esponjas', '3 unidades', 'limpieza', 1300, '🧽', 'esponja esponjas'],
  ['Bolsas de residuos', '10 unidades', 'limpieza', 1600, '🗑️', 'bolsas residuos basura'],
  ['Papel higiénico', '4 rollos', 'higiene', 3200, '🧻', 'papel higienico'],
  ['Rollo de cocina', '3 rollos', 'higiene', 2800, '🧻', 'rollo cocina papel'],
  ['Jabón de tocador', '3 unidades', 'higiene', 2700, '🧼', 'jabon tocador'],
  ['Pasta dental', '90 g', 'higiene', 2800, '🪥', 'pasta dental dientes crema'],
  ['Shampoo', '400 ml', 'higiene', 4500, '🧴', 'shampoo champu'],
  ['Desodorante', 'aerosol', 'higiene', 3400, '🌸', 'desodorante'],
  ['Pañales para adultos', '8 unidades', 'higiene', 9800, '🩲', 'panales adultos'],
];

const CLIENTES_DEMO = [
  ['Rosa Tolaba', '3885550101', 'Ciudad de Nieva', 'Av. Bolivia 1432', 'Casa con rejas verdes, timbre de arriba'],
  ['Héctor Vilte', '3885550102', 'Centro', 'Belgrano 845, piso 2, depto B', 'Edificio al lado de la farmacia'],
  ['Carmen Guzmán', '3885550103', 'Los Perales', 'Las Violetas 233', 'Portón negro, tocar fuerte'],
  ['Julio Flores', '3885550104', 'Alto Comedero', 'Mza. 14, lote 8, 150 Hectáreas', 'Frente a la plaza'],
];
const REPARTIDORES = [
  ['Lucas Quispe', '3885550201', 'Moto', 'Ciudad de Nieva', 1, 1, 1],
  ['Brenda Mamaní', '3885550202', 'Moto', 'Centro', 1, 1, 1],
  ['Mauro Farfán', '3885550203', 'Bicicleta', 'Los Perales', 1, 0, 0],
  ['Daniel Cardozo', '3885550204', 'Moto', 'Gorriti', 1, 0, 0],
  ['Ezequiel Choque', '3885550205', 'Moto', 'Cuyaya', 0, 0, 0], // pendiente de aprobación
];
const OPERADORES = [
  ['Romina Párraga', '3885550901', 'Administración'],
  ['Miguel Abade', '3885550900', 'Operaciones y atención al cliente'],
];
const NOMBRES = ['María', 'José', 'Ana', 'Juan', 'Elena', 'Carlos', 'Silvia', 'Jorge', 'Norma', 'Luis', 'Graciela', 'Raúl', 'Mónica',
  'Daniel', 'Beatriz', 'Oscar', 'Patricia', 'Ricardo', 'Laura', 'Sergio', 'Marta', 'Hugo', 'Lidia', 'Pablo', 'Gabriela', 'Diego'];
const APELLIDOS = ['Mamaní', 'Quispe', 'Cruz', 'Choque', 'Flores', 'Vargas', 'Gutiérrez', 'Tolaba', 'Cardozo', 'Farfán', 'Sajama',
  'Ríos', 'Zerpa', 'Gareca', 'Velázquez', 'Castillo', 'Aramayo', 'Liquín', 'Rodríguez', 'Mendoza', 'Burgos', 'Herrera'];
const CALLES = ['Belgrano', 'Lamadrid', 'Güemes', 'Alvear', 'Senador Pérez', 'Necochea', 'Salta', 'Av. Bolivia', 'Los Ceibos', 'Las Heras', 'Patricias Argentinas', 'Otero'];

export async function sembrar() {
  if (q('SELECT COUNT(*) AS n FROM usuarios').get().n > 0) return false;
  const claveCliente = await derivarClave('246810');
  const claveEquipo = await derivarClave('entupuerta');
  const claveOtros = await derivarClave('nosepuedeentrar-' + Math.random());

  // Generador pseudoaleatorio con semilla: los datos salen siempre iguales.
  let semilla = 20261121;
  const azar = () => ((semilla = (semilla * 1103515245 + 12345) % 2147483648) / 2147483648);
  const entre = (a, b) => a + Math.floor(azar() * (b - a + 1));
  const uno = (lista) => lista[Math.floor(azar() * lista.length)];

  tx(() => {
    const t0 = new Date(Date.now() - 100 * 86400000).toISOString();
    COMERCIOS.forEach(([nombre, rubro, , direccion, tel]) => {
      q('INSERT INTO comercios (nombre, rubro, direccion, telefono, comision, creado_en) VALUES (?, ?, ?, ?, ?, ?)').run(nombre, rubro, direccion, tel, PLAN.comisionComercio, t0);
    });
    for (const [nombre, etapa, comercio] of BARRIOS) q('INSERT INTO barrios (nombre, etapa, comercio_id) VALUES (?, ?, ?)').run(nombre, etapa, comercio);
    const barrio = (n) => q('SELECT id FROM barrios WHERE nombre = ?').get(n).id;
    COMERCIOS.forEach(([, , b], i) => q('UPDATE comercios SET barrio_id = ? WHERE id = ?').run(barrio(b), i + 1));

    const prod = {};
    for (const [nombre, presentacion, categoria, precio, emoji, palabras] of PRODUCTOS) {
      const id = Number(q('INSERT INTO productos (nombre, presentacion, categoria, precio_ref, emoji, palabras) VALUES (?, ?, ?, ?, ?, ?)')
        .run(nombre, presentacion, categoria, precio, emoji, palabras).lastInsertRowid);
      prod[nombre] = q('SELECT * FROM productos WHERE id = ?').get(id);
      indexarProducto(id);
    }

    const usuario = (rol, nombre, celular, clave, extra = {}) => Number(q(`INSERT INTO usuarios (rol, nombre, celular, clave_hash, barrio_id, direccion, referencia, activo, disponible, vehiculo, puesto, es_demo, creado_en)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(rol, nombre, celular, clave, extra.barrio ?? null, extra.direccion ?? '', extra.referencia ?? '', extra.activo ?? 1, extra.disponible ?? 0,
        extra.vehiculo ?? '', extra.puesto ?? '', extra.demo ? 1 : 0, t0).lastInsertRowid);

    const clientes = CLIENTES_DEMO.map(([n, cel, b, dir, ref]) => ({ id: usuario('cliente', n, cel, claveCliente, { barrio: barrio(b), direccion: dir, referencia: ref, demo: true }), barrio: b }));
    const repartidores = REPARTIDORES.map(([n, cel, veh, b, activo, disp, demo]) => ({
      id: usuario('repartidor', n, cel, claveEquipo, { barrio: barrio(b), vehiculo: veh, activo, disponible: disp, demo: !!demo }), nombre: n, activo,
    }));
    OPERADORES.forEach(([n, cel, puesto]) => usuario('operador', n, cel, claveEquipo, { puesto, demo: true }));

    // Clientes de la zona inicial (piden) y de otros barrios (quedan en la lista de espera de las próximas etapas).
    const zona = BARRIOS.filter((b) => b[1] === 1).map((b) => b[0]);
    const fuera = { 'Alto Comedero': 17, 'San Pedrito': 11, 'Mariano Moreno': 8, 'Chijra': 6, 'Malvinas': 5, 'Villa San Martín': 4, 'Campo Verde': 3 };
    let k = 0;
    const nuevoCliente = (b) => {
      k++;
      const nombre = `${NOMBRES[(k * 7) % NOMBRES.length]} ${APELLIDOS[(k * 5 + 3) % APELLIDOS.length]}`;
      return { id: usuario('cliente', nombre, `388${String(4100000 + k * 137).padStart(7, '0')}`, claveOtros, { barrio: barrio(b), direccion: `${uno(CALLES)} ${entre(100, 2400)}` }), barrio: b };
    };
    for (let i = 0; i < 70; i++) clientes.push(nuevoCliente(zona[i % zona.length]));
    for (const [b, n] of Object.entries(fuera)) for (let i = 0; i < n; i++) nuevoCliente(b);

    // Listas personalizadas de los clientes de prueba.
    const lista = (clienteId, nombre, items) => {
      const id = Number(q('INSERT INTO listas (cliente_id, nombre, creado_en, usado_en) VALUES (?, ?, ?, ?)').run(clienteId, nombre, t0, t0).lastInsertRowid);
      for (const [p, c] of items) q('INSERT INTO lista_items (lista_id, producto_id, texto, cantidad) VALUES (?, ?, ?, ?)').run(id, prod[p] ? prod[p].id : null, prod[p] ? '' : p, c);
    };
    const SEMANA = [['Leche entera', 4], ['Pan francés', 1], ['Yerba mate', 1], ['Azúcar', 1], ['Fideos tallarines', 2], ['Tomate', 1], ['Papa', 2], ['Banana', 1], ['Huevos', 1], ['Galletitas de agua', 1]];
    lista(clientes[0].id, 'Compra de la semana', SEMANA);
    lista(clientes[0].id, 'Limpieza del mes', [['Lavandina', 2], ['Detergente', 1], ['Jabón en polvo', 1], ['Papel higiénico', 2], ['Esponjas', 1], ['Bolsas de residuos', 1]]);
    lista(clientes[1].id, 'Lo de siempre', [['Café molido', 1], ['Pan lactal', 1], ['Queso cremoso', 1], ['Jamón cocido', 1], ['Agua mineral', 3], ['Manzana', 1]]);
    lista(clientes[2].id, 'Para el almuerzo', [['Pechuga de pollo', 1], ['Zapallo', 1], ['Zanahoria', 1], ['Arroz largo fino', 1], ['Leche descremada', 2]]);

    // ---------- Historial de pedidos ----------
    const hoy = diaLocal();
    const inicioMes = `${hoy.slice(0, 7)}-01`;
    const mesAnterior = sumarDias(inicioMes, -1).slice(0, 7);
    const lanzamiento = sumarDias(`${mesAnterior}-01`, -1).slice(0, 7);
    const diasDe = (mes) => new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate();
    // Pedidos entregados por mes: el lanzamiento (unos 100, como dice el TP) y un crecimiento sostenido.
    const plan = [[lanzamiento, 104], [mesAnterior, 187]];
    const diaHoy = Number(hoy.slice(8, 10));
    const ritmoActual = 8.1; // pedidos por día en el mes actual
    const nombresProd = Object.keys(prod);
    const activos = repartidores.filter((r) => r.activo);
    let n = 0;

    const enZona = clientes.filter((c) => zona.includes(c.barrio));
    const historico = (fecha, { cliente = uno(enZona), estadoFinal = 'entregado', hora = entre(9, 20) } = {}) => {
      n++;
      const comercioId = BARRIOS.find((b) => b[0] === cliente.barrio)[2];
      // Entre 4 y 9 productos: un ticket parecido al promedio del TP ($25.000).
      const elegidos = new Map();
      const cantidadItems = entre(5, 9);
      while (elegidos.size < cantidadItems) {
        const p = prod[uno(nombresProd)];
        if (p.precio_ref > 9000 && azar() < 0.6) continue;
        if (!elegidos.has(p.id)) elegidos.set(p.id, { p, c: p.precio_ref > 3500 ? 1 : entre(1, 2) });
      }
      const estimada = [...elegidos.values()].reduce((s, { p, c }) => s + p.precio_ref * c, 0);
      const real = Math.round((estimada * (0.93 + azar() * 0.14)) / 10) * 10;
      const cobro = cobroDelPedido(real);
      const rep = uno(activos);
      const medio = uno(['efectivo', 'efectivo', 'efectivo', 'transferencia', 'transferencia', 'billetera', 'billetera', 'tarjeta']);
      const origen = azar() < 0.12 ? 'whatsapp' : 'app';
      const creado = new Date(`${fecha}T${String(hora).padStart(2, '0')}:${String(entre(0, 59)).padStart(2, '0')}:00-03:00`);
      const minutos = entre(42, 95);
      const entregado = new Date(creado.getTime() + minutos * 60000);
      const cancelado = estadoFinal === 'cancelado';
      const id = Number(q(`INSERT INTO pedidos (cliente_id, comercio_id, repartidor_id, estado, origen, barrio_id, direccion, referencia, si_falta,
          compra_estimada, compra_real, envio, cargo_servicio, comision_comercio, total, medio_pago, pago_estado, pago_repartidor, pago_repartidor_estado,
          motivo, idem, dia, creado_en, actualizado_en, entregado_en)
        VALUES (?, ?, ?, ?, ?, ?, (SELECT direccion FROM usuarios WHERE id = ?), (SELECT referencia FROM usuarios WHERE id = ?), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(cliente.id, comercioId, cancelado ? null : rep.id, estadoFinal, origen, barrio(cliente.barrio), cliente.id, cliente.id, uno(['llamar', 'reemplazar', 'reemplazar', 'no_traer']),
          estimada, cancelado ? null : real, cobro.envio, cancelado ? Math.round(estimada * PLAN.cargoServicio) : cobro.cargo, cancelado ? 0 : cobro.comision,
          cancelado ? estimada + cobro.envio + Math.round(estimada * PLAN.cargoServicio) : cobro.totalCliente, medio, cancelado ? 'pendiente' : 'cobrado',
          cancelado ? 0 : PLAN.insumos.repartidor, fecha >= sumarDias(hoy, -6) ? 'pendiente' : 'pagado', cancelado ? 'Lo canceló el cliente' : '',
          `semilla-${n}`, fecha, creado.toISOString(), (cancelado ? creado : entregado).toISOString(), cancelado ? null : entregado.toISOString()).lastInsertRowid);
      for (const { p, c } of elegidos.values()) {
        q('INSERT INTO pedido_items (pedido_id, producto_id, texto, emoji, cantidad, precio_ref, estado) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .run(id, p.id, `${p.nombre} ${p.presentacion}`.trim(), p.emoji, c, p.precio_ref, cancelado ? 'pendiente' : azar() < 0.05 ? 'falta' : 'comprado');
      }
      const ev = (estado, actor, min, detalle = '') => q('INSERT INTO pedido_eventos (pedido_id, estado, actor, detalle, creado_en) VALUES (?, ?, ?, ?, ?)')
        .run(id, estado, actor, detalle, new Date(creado.getTime() + min * 60000).toISOString());
      ev('recibido', origen === 'whatsapp' ? 'operador' : 'cliente', 0, origen === 'whatsapp' ? 'Cargado por operaciones (WhatsApp o teléfono)' : '');
      if (cancelado) { ev('cancelado', 'cliente', 4, 'Lo canceló el cliente'); return id; }
      const asignoElSistema = azar() < 0.93;
      ev('oferta', asignoElSistema ? 'sistema' : 'operador', 1, `Ofrecido a ${rep.nombre}`);
      ev('asignado', 'repartidor', 2, rep.nombre);
      ev('comprando', 'repartidor', Math.round(minutos * 0.3));
      ev('en_camino', 'repartidor', Math.round(minutos * 0.65), `Ticket del comercio: $${real}`);
      ev('entregado', 'repartidor', minutos);
      return id;
    };

    for (const [mes, cantidad] of plan) {
      const dias = diasDe(mes);
      for (let i = 0; i < cantidad; i++) historico(`${mes}-${String(1 + Math.floor((i / cantidad) * dias)).padStart(2, '0')}`);
      for (let i = 0; i < Math.round(cantidad * 0.03); i++) historico(`${mes}-${String(entre(1, dias)).padStart(2, '0')}`, { estadoFinal: 'cancelado' });
    }
    // Mes actual hasta ayer, y lo que ya se entregó hoy a la mañana.
    const actuales = Math.round(ritmoActual * (diaHoy - 1));
    for (let i = 0; i < actuales; i++) historico(`${hoy.slice(0, 7)}-${String(1 + Math.floor((i / Math.max(actuales, 1)) * (diaHoy - 1))).padStart(2, '0')}`);
    for (let i = 0; i < 3; i++) historico(hoy, { hora: entre(8, 10) });
    // Rosa pide todas las semanas: así "Lo que comprás siempre" tiene sentido.
    for (let s = 1; s <= 8; s++) historico(sumarDias(hoy, -7 * s), { cliente: clientes[0], hora: 10 });

    // ---------- Lo que está pasando ahora ----------
    const vivo = (cliente, estado, items, rep, { comprados = 0, medio = 'efectivo', minutosAtras = 20 } = {}) => {
      n++;
      const barrioC = q('SELECT barrio_id, direccion, referencia FROM usuarios WHERE id = ?').get(cliente.id);
      const comercioId = BARRIOS.find((b) => b[0] === cliente.barrio)[2];
      const estimada = items.reduce((s, [p, c]) => s + prod[p].precio_ref * c, 0);
      const real = estado === 'en_camino' ? Math.round(estimada * 1.02 / 10) * 10 : null;
      const cobro = cobroDelPedido(real ?? estimada);
      const creado = new Date(Date.now() - minutosAtras * 60000).toISOString();
      const id = Number(q(`INSERT INTO pedidos (cliente_id, comercio_id, repartidor_id, estado, oferta_en, origen, barrio_id, direccion, referencia, si_falta,
          compra_estimada, compra_real, envio, cargo_servicio, comision_comercio, total, medio_pago, idem, dia, creado_en, actualizado_en)
        VALUES (?, ?, ?, ?, ?, 'app', ?, ?, ?, 'reemplazar', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(cliente.id, comercioId, rep?.id ?? null, estado, estado === 'recibido' && rep ? new Date().toISOString() : null, barrioC.barrio_id, barrioC.direccion, barrioC.referencia,
          estimada, real, cobro.envio, cobro.cargo, real ? cobro.comision : 0, cobro.totalCliente, medio, `semilla-${n}`, hoy, creado, new Date().toISOString()).lastInsertRowid);
      items.forEach(([p, c], i) => q('INSERT INTO pedido_items (pedido_id, producto_id, texto, emoji, cantidad, precio_ref, estado) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(id, prod[p].id, `${p} ${prod[p].presentacion}`, prod[p].emoji, c, prod[p].precio_ref, i < comprados ? 'comprado' : 'pendiente'));
      const ev = (e, actor, min, detalle = '') => q('INSERT INTO pedido_eventos (pedido_id, estado, actor, detalle, creado_en) VALUES (?, ?, ?, ?, ?)')
        .run(id, e, actor, detalle, new Date(Date.parse(creado) + min * 60000).toISOString());
      ev('recibido', 'cliente', 0);
      if (rep) ev('oferta', 'sistema', 1, `Ofrecido a ${rep.nombre}`);
      if (['asignado', 'comprando', 'en_camino'].includes(estado)) ev('asignado', 'repartidor', 2, rep.nombre);
      if (['comprando', 'en_camino'].includes(estado)) ev('comprando', 'repartidor', 8, COMERCIOS[comercioId - 1][0]);
      if (estado === 'en_camino') ev('en_camino', 'repartidor', minutosAtras - 4, `Ticket del comercio: $${real}`);
    };
    const [lucas, brenda] = repartidores;
    vivo(clientes[2], 'en_camino', [['Pechuga de pollo', 1], ['Zapallo', 1], ['Zanahoria', 1], ['Arroz largo fino', 1], ['Leche descremada', 2], ['Pan lactal', 1]], lucas, { comprados: 6, minutosAtras: 38 });
    vivo(clientes[1], 'comprando', [['Café molido', 1], ['Pan lactal', 1], ['Queso cremoso', 1], ['Jamón cocido', 1], ['Agua mineral', 3], ['Manzana', 1], ['Huevos', 1], ['Detergente', 1], ['Papel higiénico', 1]],
      brenda, { comprados: 5, medio: 'transferencia', minutosAtras: 22 });

    // Rosa recibe su compra de la semana todos los jueves a la mañana (entrega programada).
    let jueves = sumarDias(hoy, 1);
    while (new Date(`${jueves}T12:00:00Z`).getUTCDay() !== 4) jueves = sumarDias(jueves, 1);
    const prog = Number(q(`INSERT INTO programaciones (cliente_id, frecuencia, franja, proxima_fecha, medio_pago, si_falta, nota, creado_en)
                           VALUES (?, 'semanal', 'manana', ?, 'efectivo', 'llamar', 'Si no atiendo, dejar con la vecina del 1432 B', ?)`).run(clientes[0].id, jueves, t0).lastInsertRowid);
    for (const [p, c] of SEMANA) q('INSERT INTO programacion_items (programacion_id, producto_id, cantidad) VALUES (?, ?, ?)').run(prog, prod[p].id, c);
  });

  // La primera entrega programada se genera con la misma regla que usa el sistema.
  const { generarDeProgramacion } = await import('./pedidos.js');
  for (const g of q('SELECT * FROM programaciones').all()) generarDeProgramacion(g);
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  return true;
}

// Ejecutado directamente desde la terminal.
if (process.argv[1]?.endsWith('sembrar.js')) {
  const hecho = await sembrar();
  console.log(hecho ? 'Datos de prueba cargados.' : 'La base ya tenía datos: no se tocó nada. Usá "npm run reiniciar" para empezar de cero.');
}
