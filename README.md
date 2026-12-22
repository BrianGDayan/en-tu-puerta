# En Tu Puerta

*Tus compras siempre a disposición.*

Prototipo funcional del sistema de pedidos de **En Tu Puerta**, el proyecto del Trabajo Práctico Integrador de Formulación y Evaluación de Proyectos (IES N.° 7 Populorum Progressio). Integrantes: Párraga Romina Shashiquen y Miguel Abade.

Es el "sistema propio de pedidos" que el TP elige en el Dilema A, funcionando: el cliente arma su lista, el sistema le asigna solo un repartidor independiente, el repartidor compra en el comercio adherido del barrio y carga el ticket, y la app cobra con las reglas del TP (envío $2.000 + 6 % de servicio, 6 % de comisión al comercio). Operaciones ve los pedidos en vivo y un panel que compara la operación con el plan: punto de equilibrio, capacidad, etapas y un simulador.

No es una maqueta: tiene servidor, base de datos (SQLite) con datos de prueba, cuentas con clave, y lo que hace uno se ve al instante en el celular del otro.

## Cómo abrirla

Hace falta **Node.js 22 o más nuevo** (https://nodejs.org, versión LTS). No hay que instalar nada más.

| Sistema | Qué hacer |
|---|---|
| Windows | Doble clic en `iniciar.bat` |
| Mac / Linux | `./iniciar.sh` |
| Cualquiera | `npm start` |

Después abrí **http://localhost:3000**. La primera vez se crea la base con los datos de prueba.

- **Volver a cero antes del final:** `npm run reiniciar` borra todo y recarga los datos. Los datos se generan alrededor de la fecha del día, así que el panel siempre muestra el mes en curso.
- **Pruebas automáticas:** `npm test` (31 pruebas: cuentas del TP, seguridad, concurrencia y el proceso completo de un pedido).

### Mostrarla desde el celular

La app corre en la compu y el celular la abre como una página (se puede "Agregar a la pantalla de inicio" y queda como una app).

1. **Lo más seguro en la facultad:** en el celular prendé el *punto de acceso* (compartir internet) y conectá la compu a esa red. Así no dependés del wifi del lugar, que suele bloquear que los equipos se vean entre sí.
2. Abrí la app en la compu, tocá **Abrir esta app en un celular** (abajo de todo en la pantalla de ingreso) y escaneá el código QR con la cámara del celular. La consola también muestra la dirección (por ejemplo `http://192.168.43.15:3000`).
3. Si Windows pregunta por el firewall la primera vez, tocá **Permitir** (redes privadas).

Con dos celulares se luce más: uno como cliente y otro como repartidor, y la compu en el panel de operaciones.

### Cuentas de prueba

La pantalla de ingreso las muestra como botones: se entra con un toque.

| Rol | Nombre | Celular | Clave |
|---|---|---|---|
| Cliente | Rosa Tolaba (Ciudad de Nieva) | 388 555 0101 | 246810 |
| Cliente | Héctor Vilte (Centro) | 388 555 0102 | 246810 |
| Cliente | Carmen Guzmán (Los Perales) | 388 555 0103 | 246810 |
| Cliente | Julio Flores (Alto Comedero, todavía sin cobertura) | 388 555 0104 | 246810 |
| Repartidor | Lucas Quispe (moto) | 388 555 0201 | entupuerta |
| Repartidora | Brenda Mamaní (moto) | 388 555 0202 | entupuerta |
| Operaciones | Romina Párraga · Administración | 388 555 0901 | entupuerta |
| Operaciones | Miguel Abade · Operaciones y atención al cliente | 388 555 0900 | entupuerta |

Los clientes, repartidores, comercios y direcciones son inventados.

## Guion para el final (unos 5 minutos)

Cada paso dice qué diapositiva o actividad del TP complementa.

1. **Diapositiva 3, el servicio y los diferenciadores.** Entrá como **Rosa**. Mostrá el inicio: su próxima entrega programada (los jueves), sus listas y "Lo que comprás siempre" (listas personalizadas según hábitos). Tocá **Escribí o dictá tu lista**, escribí `2 leches, yerba, 1 kg de papa, remedio para la presión` y **Revisar mi lista**: la app reconoce los productos y deja lo demás escrito para el repartidor. **Agregar todo a mi pedido** → **Continuar**.
2. **Diapositiva 3, cómo gana dinero.** En *Confirmar pedido* se ve la cuenta del TP: productos a precio de referencia + envío $2.000 + 6 % de servicio. Elegí efectivo y confirmá.
3. **Diapositiva 12, Dilema A (sistema automático).** Sin que nadie haga nada, el sistema se lo ofrece a un repartidor. En el celular del repartidor (**Lucas**) aparece "Pedido nuevo para vos · Ganás $2.000". **Tomar el pedido**.
4. **Diapositiva 13, Dilema B (repartidores independientes).** Lucas va al comercio adherido del barrio, marca cada producto (lo tengo / no hay / otro), carga el total del ticket y la app recalcula el cargo y la comisión. Rosa ve todo en vivo: quién lo lleva, qué ya compró, y el total final. **Entregué el pedido**.
5. **Diapositiva 3, atención personalizada.** Entrá como **Miguel** → **Cargar pedido** (pedido por WhatsApp o teléfono para quien no usa la app): elegí a Carmen, pegá su mensaje e **Interpretar el mensaje**.
6. **Diapositiva 8, crecimiento por etapas.** Entrá como **Julio** (Alto Comedero): la app le avisa que todavía no llegan a su barrio. En **Números** se ve la lista de vecinos que esperan la próxima etapa, por barrio.
7. **Diapositivas 2, 11 y 14, resultados.** En **Números**: pedidos del mes contra el punto de equilibrio (1.332) y la capacidad efectiva (2.210), ingreso y margen por pedido contra el plan, y cuántos pedidos asignó el sistema solo.
8. **Diapositiva 14, simulador.** En **Simulador**, tocá los escenarios: *Plan del TP* (resultado $300), *Lanzamiento* (100 pedidos: pierde unos $2,8 millones), *Capacidad completa* (gana casi $2 millones), *Sin comisión* (equilibrio en 3.910) y *Con empleados* (equilibrio en 2.005).

### Para las preguntas del profesor

| Pregunta | Dónde mostrarlo en la app |
|---|---|
| ¿Qué pasa si los comercios no aceptan la comisión? | Simulador → *Sin comisión*: el margen baja a $775 y el equilibrio sube a 3.910, por encima de la capacidad. |
| ¿Por qué los puestos fijos cobran $1.000.000 sin cargas? | Simulador → *Con empleados*: costos fijos de $4.560.000 y equilibrio en 2.005 pedidos. |
| ¿Por qué no comprar motos propias? | Equipo: los repartidores usan su moto y cobran $2.000 por entrega; se liquidan una vez por semana. |
| ¿Cómo atienden a los adultos mayores? | Letra grande (Mi cuenta → tamaño de letra), lista dictada, botón para hablar con una persona y pedidos cargados por WhatsApp. |
| ¿Por qué crecer por etapas? | Simulador → "¿Qué parte de la demanda hay que captar?": 70,1 % en la zona inicial contra 14,0 % y 4,4 % en las etapas siguientes. |

## Qué tiene cada parte

**Cliente** (pensada para adultos mayores, al estilo de las apps de delivery): barra inferior con cuatro botones con nombre, sin menús ocultos. Buscador que entiende plurales y palabras sin tilde, secciones del almacén, lista escrita o dictada, listas guardadas que se piden con un toque, compras programadas que se repiten cada semana o cada 15 días, seguimiento paso a paso con lo que ya compró el repartidor, y todos los medios de pago (efectivo, transferencia, billetera virtual, tarjeta con posnet).

**Repartidor:** interruptor de disponible, ofertas con lo que gana, recorrido en tres pasos (ir al comercio, comprar con la lista, entregar), y sus ganancias pendientes de liquidar. Al terminar un pedido deja de ver la dirección del cliente.

**Operaciones:** pedidos del día con los que buscan repartidor resaltados, reasignar, confirmar transferencias, cargar pedidos de WhatsApp, habilitar repartidores nuevos y pagarles, comercios adheridos, y los paneles *Números* y *Simulador*.

## Seguridad y concurrencia

- Claves con scrypt; sesión en cookie `HttpOnly` y `SameSite=Strict`; en la base solo se guarda el hash del token.
- Después de 5 claves equivocadas se frena el ingreso 15 minutos (por celular y por IP).
- Cada pedido solo lo ven su cliente, su repartidor y operaciones; un pedido ajeno responde igual que uno inexistente.
- Los precios y la cuenta los calcula el servidor; lo que mande el navegador se ignora.
- Protección contra pedidos desde otros sitios (CSRF), política de contenido estricta (CSP) y búsqueda sin riesgo de inyección.
- El doble toque en "Confirmar" no duplica pedidos; los cambios de estado son condicionales (si dos personas tocan a la vez, gana una y la otra ve "el pedido ya cambió"); el sistema no le ofrece a un repartidor más de dos pedidos a la vez; si no responde en 3 minutos, el sistema se lo ofrece a otro.

## Datos técnicos

- Node.js 22 sin dependencias externas: servidor `node:http`, base `node:sqlite` (modo WAL), búsqueda de texto completo FTS5, avisos en vivo por Server-Sent Events.
- Interfaz web *mobile first* instalable (PWA), sin frameworks. Tipografía Lato (licencia OFL) y código QR con qrcode-generator (MIT), incluidos en el proyecto.
- Configuración opcional por variables de entorno: `PORT`, `DATOS_DIR`, `ETAPA` (etapa de cobertura, 1 a 3), `WHATSAPP_ATENCION`, `ALIAS_COBRO`, `MODO_DEMO=0` (sin datos de prueba).
- `Dockerfile` incluido por si se quiere publicar en un servicio con disco persistente.

## Publicarla en Vercel

1. En vercel.com/new, importá este repositorio. Dejá *Framework Preset* en **Other** y no pongas comando de build: `vercel.json` ya indica que los archivos públicos salen de `public/` y que `/api/...` va a la función `api/index.js`.
2. Tocá **Deploy**. Al abrir la dirección que da Vercel, la app carga sola los datos de prueba.

Límite a tener en cuenta: Vercel no mantiene un servidor siempre prendido. Cada vez que arranca una copia nueva, la app vuelve a los datos de prueba y hay que volver a ingresar; y si hay dos copias a la vez, dos celulares pueden no verse entre sí. Para una demo corta alcanza; para usarla de verdad hace falta una base compartida (por ejemplo Postgres en Neon).

## Diferencias que encontramos en el TP

Al cargar las cuentas del TP en el sistema aparecieron algunos detalles para revisar antes del final:

- **Sensibilidad con ticket de $50.000:** con las reglas del TP el margen da $4.750 y el equilibrio 638 pedidos; el TP dice $4.785 y 633.
- **"14,7 %" de la conclusión:** con el equilibrio (1.332) sobre la demanda de la etapa 2 (9.500) da 14,0 %. El 14,7 % sale de la meta de 1.400 pedidos.
- **Resultado en el equilibrio:** la tabla del TP muestra $300 con 1.332 pedidos y la diapositiva 14 muestra $0.
- **Nombre viejo:** el PDF todavía dice "Delibery" en los epígrafes del boceto de marca y del organigrama.
- **Bolsa o canasta:** el PDF describe el isotipo como una bolsa de compras y las diapositivas como una canasta.
