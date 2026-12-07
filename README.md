# Finanzas de Condominios

Sistema web para administrar el dinero de uno o varios condominios: expensas y otros cobros, pagos recibidos, gastos, caja y banco, deudas y reportes para los propietarios.

**Tecnologías:** Node.js, Express, React, PostgreSQL (pg-promise) · arquitectura monolítica en capas, con el patrón MVC (ver [Estructura del proyecto](#estructura-del-proyecto)).

---

## Usuarios de prueba

| Rol | Correo | Contraseña | Qué puede hacer |
|---|---|---|---|
| Administrador | `admin@condominio.com` | `Admin2026` | Todo, en todos los condominios |
| Tesorero | `tesorero@condominio.com` | `Tesorero2026` | Cobrar, registrar gastos, cargos y propietarios, solo en su condominio |

Se crean con `npm run demo` (ver la instalación). Son solo para probar: en un uso real se crean desde la pantalla **Usuarios** y cada uno cambia su contraseña con el ícono de llave del menú.

---

## Instalación

Requisitos: **Node.js 22.9 o superior** y **PostgreSQL**.

1. Instalar las dependencias:
   ```
   npm install
   ```
2. Copiar `.env.example` como `.env.local` y completar los datos de la base de datos. Para `SESSION_SECRET` genere un texto aleatorio con:
   ```
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
3. Crear la base: ejecutar en la base de datos (por ejemplo, en el Query Tool de pgAdmin), en este orden:
   1. `database/schema.sql`: la estructura (tablas, índices y vistas), todo en el esquema `final`.
   2. `database/datos_iniciales.sql`: catálogos, un condominio de ejemplo y el administrador inicial.
4. Crear los usuarios de prueba:
   ```
   npm run demo
   ```
5. (Opcional) Cargar los datos de prueba, para ver el sistema con un año de movimientos:
   ```
   npm run datos
   ```
6. Iniciar el sistema:
   ```
   npm run dev
   ```
   y abrir <http://localhost:3000>.

> **¿Ya tenía una base de una versión anterior?** No ejecute `schema.sql`: aplique en orden las migraciones que le falten, por ejemplo `npm run migrar -- database/migraciones/migracion_fase5.sql`, hasta la fase 14. Cada migración corre en una sola transacción: si algo falla, no se aplica ningún cambio.

---

## Datos de ejemplo

Al crear la base con `schema.sql` y `datos_iniciales.sql` el sistema ya trae:

- El condominio **Mi Condominio** con 4 tipos de departamento: Básico (Bs 350 al mes), Clásico (Bs 500), Suite (Bs 700) y Suite doble (Bs 950).
- 3 departamentos:
  - **A-101**: propietaria Ana Pérez.
  - **A-201**: propietario Luis Gómez.
  - **B-301**: sin propietario.
- La expensa de noviembre de 2026 de cada departamento, todavía sin pagar.
- Tipos de ingreso (Expensas, Multa, Alquiler de área común…) y de gasto (Servicios, Sueldos, Mantenimiento…).

### Datos de prueba (`npm run datos`)
Para ver el sistema funcionando con registros. Se ejecuta **una sola vez**, después de `npm run demo`; los condominios que ya tenga la base no se tocan. Agrega tres condominios con un año de historia, hasta el mes actual:

| Condominio | Departamentos | Qué tiene para mirar |
|---|---|---|
| **Torres del Sol** | 12 | Propietarios puntuales, atrasados, uno que paga la mitad (303, con deuda vencida: listo para pedirle un plan), uno que pagó tres meses por adelantado y uno que dejó de pagar y ahora paga su deuda con un **plan de pagos** (203: expensa Bs 620 + plan Bs 310 al mes). Una multa, alquileres del salón de eventos, una cuota extraordinaria en curso (cambio de la bomba de agua) con un aporte voluntario y un recibo anulado. |
| **Residencial Los Pinos** | 8 | Un plan de pagos **atrasado** (C-07 no pagó la cuota de este mes), una solicitud de plan **rechazada**, una multa, alquileres de la churrasquera, una cuota extraordinaria por m² (pintura de la fachada) ya **cerrada** y un gasto anulado. |
| **Edificio Mirador** | 6 | Un condominio chico: un departamento sin propietario, un **traspaso** (1A se vendió) y una solicitud de plan **pendiente** de aprobar (2B). |

Todos tienen expensas mensuales, pagos en efectivo, transferencia y QR, gastos fijos (sueldos, luz, agua, mantenimiento), alguna reparación y depósitos de la caja al banco. Los pagos se registran con las mismas reglas que en las pantallas, y los datos salen siempre iguales. El tesorero de prueba queda asignado a Torres del Sol y Los Pinos (además de Mi Condominio).

---

## Diagramas

En la carpeta [docs](docs) están los diagramas, como archivo de draw.io (se abre y edita con draw.io o con su extensión de VS Code) y como imagen:

| Diagrama | Qué muestra |
|---|---|
| [Flujo de uso](docs/flujo-de-uso.png) ([.drawio](docs/flujo-de-uso.drawio)) | Cómo se usa el sistema, paso a paso y sin términos técnicos |
| [Diagrama entidad-relación](docs/diagrama-er.png) ([.drawio](docs/diagrama-er.drawio)) | Las tablas de la base de datos, sus columnas y cómo se relacionan |
| [Transacciones del plan de pagos](docs/diagrama-transacciones.png) ([.drawio](docs/diagrama-transacciones.drawio), [página interactiva](docs/diagrama-transacciones.html)) | Por qué aprobar un plan es transaccional: todo o nada (COMMIT o ROLLBACK), bloqueos cuando dos personas actúan a la vez, ACID y las pruebas que lo demuestran |
| [Tablas del plan de pagos](docs/diagrama-er-plan-pagos.png) ([.drawio](docs/diagrama-er-plan-pagos.drawio)) | Las 7 tablas de la aprobación de un plan: cuáles se bloquean, cuáles se escriben juntas y por qué cumple ACID |

![Flujo de uso del sistema](docs/flujo-de-uso.png)

---

## Ayuda dentro del sistema

El sistema está pensado para alguien que nunca llevó las cuentas de un condominio, y se explica solo:

- **Guía de cada pantalla.** La primera vez que entra a una pantalla, una guía corta resalta sus partes y explica para qué sirve cada una. Se avanza con **Siguiente** (o la flecha derecha) y se cierra con **Saltar guía** (o Escape). Para verla otra vez, pulse el ícono **ⓘ (Guía de esta pantalla)** en la barra superior.
- **El «?» junto a las cifras.** Pase el mouse (o toque) el signo de pregunta para ver qué significa «Por cobrar», «Mora», «Saldo a favor», «Disponible» y otros términos.
- **Primeros pasos.** En un condominio nuevo, el panel muestra la lista de lo que falta para empezar a cobrar (tipos y cuotas, departamentos, propietarios, expensas, primer pago). Cada paso tiene su botón **Hacerlo ahora** y se marca solo cuando está hecho.
- **Ayuda y glosario** (ícono **?** de la barra superior). Los pasos del trabajo, de la puesta en marcha al cierre del mes, con un enlace a la guía de cada pantalla; preguntas frecuentes («¿Qué pasa con la deuda si se vende un departamento?») y el glosario completo.
- **Tablas vacías que dicen qué hacer.** Si una lista todavía no tiene datos, explica para qué sirve y ofrece el botón para registrar el primero. Después de registrar un pago, el aviso trae el enlace **Ver e imprimir el recibo**.

---

## Cómo se usa: recorrido de prueba

Este recorrido muestra todo el sistema en unos 15 minutos. Siga los pasos en orden, ingresando como **administrador**. Si quiere, deje que la guía de cada pantalla se abra sola la primera vez.

### 1. Panel principal
Muestra cómo está el condominio en el que trabaja: el dinero disponible (separado en caja y banco), el resultado del mes, lo que falta cobrar, cuántos departamentos tienen propietario y los departamentos con deuda. Si falta emitir las expensas del mes, aparece un aviso con el botón **Generar expensas**. En el condominio de ejemplo también aparece **Primeros pasos**, porque B-301 todavía no tiene propietario y aún no se registró ningún pago.

### 1b. Resumen ejecutivo (todos los condominios)
En el menú **Resumen ejecutivo** (o el botón **Todos los condominios** del panel principal) se ven todos los condominios que administra, juntos:
- El disponible total (caja y banco), el resultado del mes comparado con el anterior, lo que falta cobrar y la **morosidad** (qué parte de los departamentos tiene deuda vencida).
- **Requiere atención**: planes de pago atrasados, solicitudes por aprobar, cuotas vencidas, expensas sin emitir y departamentos sin propietario. **Ver** pasa a ese condominio y abre la pantalla donde se resuelve.
- Una tabla que compara los condominios con un semáforo: **Crítico** (disponible negativo o más del 30% en mora), **Atención** (más del 15% en mora, pérdida en el mes o planes atrasados) o **Saludable**. **Ver panel** entra al panel de cada uno.
- Los mayores deudores de todos los condominios, con el botón a su ficha.
- Se imprime para rendir cuentas. El administrador ve todos los condominios; un tesorero, solo los suyos.
- **Antigüedad de la deuda vencida**: cuánto se debe con 1 a 30, 31 a 90 y más de 90 días de atraso.
- Muestra cómo está todo **hoy**. Lo que entró y salió en un período está en **Ingresos y gastos** (paso 1c).
- Es el único lugar donde se comparan los condominios (la antigua pantalla Condominios ya no existe: crearlos y eliminarlos está en Configuración).

### 1c. Ingresos y gastos por período (solo el administrador)
En el menú **Ingresos y gastos** el administrador ve cómo les fue a los condominios en un período. Un condominio no tiene fines de lucro: lo que sobra es **superávit** y lo que falta, **déficit** (no hay «margen» ni «ganancia»).
- Arriba se elige el **período** (este mes, últimos 3 o 12 meses, este año o el año anterior) y el **condominio** (o todos). Todo se compara con el período anterior del mismo largo: si el período llega hasta hoy, el anterior se corta en el mismo día del mes (el 1 al 3 de noviembre se compara con el 1 al 3 de octubre, no con octubre entero).
- **Ingresos, gastos y superávit o déficit**, con cuánto subió o bajó cada uno respecto al período anterior.
- **Evolución mes a mes** de ingresos y gastos.
- **Por condominio**: barras con el resultado de cada uno y una tabla con ingresos, gastos y resultado; se ordena con un clic en el encabezado.
- **De dónde viene y a dónde va el dinero**: ingresos y gastos por tipo, con su porcentaje.
- **Indicadores por departamento**: ingreso y gasto mensual por departamento, cobranza del período y morosidad de hoy.

El tesorero no ve esta pantalla (ni en el menú ni escribiendo la dirección) y el servidor tampoco le entrega sus datos.

### 2. Preparar el condominio (Configuración)
- **Datos del condominio**: nombre, NIT, teléfono y el día del mes en que vencen las expensas. Salen en los recibos.
- **Tipos de departamento**: cada tipo define la cuota mensual. También se configuran los tipos de ingreso y de gasto.
- **Condominios**: crear un condominio nuevo, pasar a trabajar en otro o eliminar uno vacío.

### 3. Departamentos y propietarios
- **Departamentos**: cada uno tiene un tipo (y con él su cuota). Haga clic en el número de un departamento para abrir su **ficha**: estado de cuenta, pagos, propietarios, traspasos y el **certificado de no adeudo** (paso 10).
- **Propietarios**: une a cada departamento con su dueño (o sus copropietarios). La persona se elige de la lista o se registra ahí mismo con **Persona nueva** (nombre, CI o NIT, teléfono y correo); su teléfono o correo se corrigen con el ícono de la fila. Solo se registran propietarios, no inquilinos: el responsable de las expensas es siempre el dueño. Cuando se vende, **Traspaso de propiedad** deja al anterior en el historial y pasa la deuda pendiente al nuevo. Un tesorero ve solo las personas de sus condominios.

### 4. Emitir lo que se cobra (Cuentas por cobrar)
Cuentas por cobrar tiene tres pestañas: **Cargos**, **Cuotas extraordinarias** y **Planes de pago**.
- **Generar expensas**: elija un mes y el sistema crea la expensa de cada departamento activo con la cuota de su tipo. No duplica las que ya existen.
- **Nuevo cargo**: para cobros sueltos de un departamento, como una multa.
- Las cuotas para toda la comunidad se emiten en **Cuotas extraordinarias** (paso 4b).
- Cada cargo muestra cuánto se pagó, cuánto falta y su estado: pendiente, parcial, pagado o vencido.

### 4b. Cuotas extraordinarias y planes de pago
Para reunir dinero para una necesidad de la comunidad (una reparación, una mejora, un daño). Se cobra **solo a propietarios**.
1. **Cuotas extraordinarias → Nueva cuota**: un asistente de 3 pasos. En *Datos* elija la forma de reparto (partes iguales, por m² o monto fijo a algunos departamentos); en *Departamentos*, a quién se cobra; en *Vista previa* puede ajustar a mano el monto de cada uno (la suma debe dar el total) y recién ahí **Emitir**. Los centavos del redondeo van al último cargo.
2. Cada cuota se ve en una tarjeta con su avance: cobrado (verde), en planes de pago (azul) y lo que falta (gris). **Ver detalle** muestra los cargos de cada departamento (con lo que pasó a un plan de pagos), quién debe y los aportes voluntarios.
3. Al cobrar, si alguien paga de más, el formulario pregunta qué hacer con el excedente: **saldo a favor** (por defecto) o **aporte voluntario** a una cuota: una donación para la obra que no reduce la cuota de nadie.
4. Si un propietario acumuló una deuda grande (expensas, multas o cuotas vencidas): **Planes de pago → Registrar solicitud**. El administrador la revisa con **Revisar y aprobar**: elige cuánto paga de más cada mes y, antes de confirmar, ve qué cargos vencidos entran, cuántas cuotas tendrá y cuánto pagará cada mes con su expensa (sin intereses). Al aprobar, toda su deuda vencida pasa a esas cuotas, a su nombre, en una sola transacción. **Nadie más paga su parte.**
5. Las cuotas del plan se cobran como cualquier otro cargo. Los planes se ven en **Planes de pago** y el activo, en la ficha del departamento. **Convenio** imprime el acuerdo (deuda, cuotas con sus fechas y firmas) para que el propietario lo firme.
6. Si algo sale mal, el administrador cierra el plan con un motivo (queda quién y cuándo):
   - **Anular**: se aprobó por error y todavía nadie pagó sus cuotas. Las cuotas se anulan y la deuda vuelve exactamente como estaba.
   - **Dar por incumplido**: el propietario dejó de pagar (tiene cuotas vencidas). Las cuotas sin ningún pago se anulan y lo que falta vuelve a los cargos originales como deuda vencida; lo pagado se respeta. Después puede pedir un plan nuevo. Pruébelo con el plan atrasado de **C-07** (Los Pinos).
7. Una cuota solo se anula si nadie la pagó (si parte de ella pasó a un plan, primero se anula el plan); se **cierra** (administrador) cuando no quedan cargos de la cuota pendientes, aunque haya planes de pago activos.

### 5. Cobrar (Ingresos)
1. En Cuentas por cobrar, pulse **Cobrar** en la fila de A-101 (o **Registrar pago** en la barra superior y elija el departamento: nunca viene uno elegido de antemano).
2. Escriba el monto y elija el método (Efectivo, QR, Transferencia o Tarjeta). Antes de guardar, la parte derecha muestra **cómo se aplicará el pago**: cubre primero la deuda más antigua.
3. Pruebe pagar de más (lo que sobra queda como saldo a favor) o usar **Meses por adelantado**.
4. Con QR o transferencia se pide el número de referencia. En **Más datos** están el tipo, el concepto y «Recibí de», que se propone con el propietario pero puede ser otra persona (por ejemplo, quien alquila el departamento).
5. **Registrar e imprimir recibo** guarda y abre el **recibo numerado**, con el monto en letras, listo para imprimir. (**Registrar y cobrar otro** deja el formulario listo para el siguiente.)

También se registran **ingresos sin departamento** (alquiler del salón a un tercero, intereses del banco) eligiendo «Sin departamento».

### 6. Corregir o anular un pago
- **Editar** solo cambia datos que no mueven dinero (tipo, concepto, quién pagó, referencia): el monto, la fecha, el departamento y el método de pago quedan bloqueados (el método decide si el dinero está en la caja o en el banco).
- Un pago de una cuota extraordinaria ya **cerrada** no se anula: esa cuota ya rindió cuentas.
- **Anular** pide un motivo y guarda quién anuló y cuándo. El recibo queda en el historial marcado como ANULADO y lo que cubría vuelve a quedar pendiente.

### 7. Gastos
Registre un gasto con su proveedor y número de factura. Si se paga en efectivo sale de la caja; con transferencia, del banco. Cada gasto tiene su propio comprobante numerado.

### 8. Caja y banco
Muestra cuánto hay en efectivo y cuánto en el banco. Cuando se deposita el efectivo cobrado, registre el **depósito** (o el **retiro**, al revés) para que los dos saldos coincidan con la realidad. No deja mover más dinero del que hay.

### 9. Traspaso de propiedad
Abra la ficha de A-101 y pulse **Traspasar propiedad**. Elija al nuevo propietario: si el departamento tiene deuda, el sistema pide confirmar que **el nuevo propietario la asume**. Después, en el estado de cuenta, los cargos pendientes figuran a su nombre y el historial guarda el traspaso.

### 10. Reportes
- **Reporte mensual** (menú Finanzas): la rendición de cuentas del mes con saldo inicial, ingresos y gastos por tipo, saldo final en caja y banco, cobranza y departamentos en mora. La cobranza se mide **al cierre del mes** (lo cobrado hasta su último día), así el reporte de un mes pasado sale siempre igual aunque después se cobre lo atrasado; la lista de morosos es la de hoy. Se imprime o se guarda como PDF. Cuando un mes ya se rindió a los propietarios, pulse **Cerrar** en su reporte: desde entonces no se registran, editan ni anulan pagos, gastos, depósitos o cargos de ese mes (ni de los anteriores) y su reporte ya no cambia. Solo el administrador puede reabrir el último mes cerrado, indicando el motivo.
- **Avisos de cobranza** (botón en Cuentas por cobrar): una hoja por departamento con deuda, con el detalle de lo que debe, para repartir a los propietarios.
- **Certificado de no adeudo** (botón en la ficha del departamento): lo pide el notario en cada venta. Solo se emite si el departamento no debe nada; si debe, muestra cuánto y el botón para cobrar.

### 11. Varios condominios
En **Configuración → Condominios** pulse **Nuevo condominio** (puede copiar los tipos de departamento del actual). Aparece un selector **Trabajando en** en el menú: al cambiar de condominio, todas las pantallas muestran solo sus datos. Para comparar los condominios use el **Resumen ejecutivo**.

### 12. Probar el rol de tesorero
Cierre sesión (ícono de salida en el menú) e ingrese como **tesorero**:
- No ve Configuración ni Usuarios.
- Solo ve los condominios que tiene asignados: el de prueba tiene «Mi Condominio» (y, si cargó los datos de prueba, también Torres del Sol y Los Pinos). En **Resumen ejecutivo** ve solo esos.
- El administrador asigna los condominios de cada tesorero en **Usuarios**.

---

## Reglas importantes del sistema

- **Los pagos cubren primero la deuda más antigua.** Lo que sobra queda como saldo a favor y se aplica solo cuando se emite el siguiente cargo.
- **La deuda es del departamento.** En un traspaso, los cargos pendientes pasan al nuevo propietario; los ya pagados quedan a nombre del anterior.
- **Un recibo emitido no cambia.** Si hay un error se anula (con motivo, quién y cuándo) y se registra otro. Cada condominio numera sus recibos y sus comprobantes de gasto por separado.
- **Nada se borra si tiene historial.** Pagos y gastos se anulan; los departamentos y usuarios con movimientos se marcan como inactivos, y una persona con historial no se puede eliminar. Un departamento con deuda o con un plan de pagos activo no se marca como inactivo.
- **Deuda de hoy y en mora.** Todas las pantallas usan las mismas dos cifras: la *deuda de hoy* es todo lo que se debe sin las cuotas futuras de un plan de pagos; *en mora* es lo vencido. La *morosidad* es la parte de los departamentos activos con deuda vencida.
- **Cada dato es de un solo condominio.** La base de datos impide que un pago, un plan o un aporte apunte a un departamento de otro condominio.
- **El efectivo está en la caja; lo demás, en el banco.** Así se calculan los dos saldos. Ni la caja ni el banco pueden quedar en negativo: no se registra un gasto mayor a lo que hay, ni se anula un pago o un depósito cuyo dinero ya se movió o se gastó.
- **Un mes cerrado no cambia.** Lo que se registra con fecha de un mes cerrado (o se anula o edita de ese mes) se rechaza; un error se corrige con un movimiento en un mes abierto.
- No se aceptan pagos, gastos ni traspasos con fecha futura.
- **Cuota extraordinaria:** sus cargos no se editan ni se borran (se anula la cuota entera) y toda operación que crea o cambia varios registros (emitir, anular, aprobar un plan de pagos) va en una sola transacción.
- **Plan de pagos:** toda la deuda vencida del departamento (expensas, multas y cuotas extraordinarias; lo abonado no se toca) pasa al plan. Cada mes paga su expensa y, además, una cuota fija del plan, sin intereses, que vence el mismo día: por ejemplo Bs 200 + Bs 100 = Bs 300. Como máximo 60 cuotas, la primera dentro de los próximos 3 meses, y un plan activo por departamento. Si la última cuota quedaría muy chica (menos de la mitad de una cuota), se suma a la anterior. Los cargos que pasaron a un plan y las cuotas del plan no se editan ni se eliminan. Nadie más paga su parte. Un plan se puede **anular** (sin pagos) o **dar por incumplido** (con cuotas vencidas): la deuda que no se cobró vuelve a los cargos originales, en una sola transacción.
- **Traspaso:** las cuotas pendientes de un plan de pagos son deuda del departamento y pasan al nuevo propietario como cualquier cargo. Una solicitud de plan pendiente la pidió el dueño anterior: el traspaso la rechaza y el nuevo propietario puede pedir la suya.

---

## Comandos

| Comando | Para qué sirve |
|---|---|
| `npm run dev` | Inicia el sistema y lo recompila al guardar cambios |
| `npm start` | Compila e inicia el sistema (sin recompilar al guardar) |
| `npm run demo` | Crea o restablece los usuarios de prueba |
| `npm run datos` | Carga los datos de prueba (tres condominios con un año de movimientos), una sola vez |
| `npm run admin -- correo contraseña` | Crea un administrador o le cambia la contraseña (sirve para recuperar el acceso) |
| `npm run migrar -- archivo.sql` | Ejecuta un archivo SQL; si algo falla, no aplica ningún cambio |

---

## Estructura del proyecto

Es un **monolito**: una sola aplicación de Node.js (un proceso, `index.js`) que atiende la API y entrega la aplicación de React, con una sola base PostgreSQL. Por dentro está ordenado en capas, según el patrón MVC:

```
config/        conexión a la base (db.js, pg-promise), sesiones y valores generales
middlewares/   sesión iniciada y permisos (requiereSesion, soloAdmin)
routers/       rutas de la API (/api/...): qué URL llama a qué controlador
controllers/   validan los datos de la petición y responden (respuesta.js)
services/      reglas del negocio que usan varios modelos (aplicar pagos, caja, cierre de mes, plan de pagos)
models/        consultas SQL y transacciones; dao.js es el único que habla con la base
utils/         funciones pequeñas sin reglas de negocio (fecha de hoy, períodos, contraseñas)
views/         aplicación React (ver abajo)
public/        CSS, íconos y el app.js compilado (lo genera npm run build)
database/      schema.sql (estructura), datos_iniciales.sql y migraciones/ (solo para bases antiguas)
scripts/       compilación, migraciones, usuarios y datos de prueba
docs/          diagramas
```

### Para desarrolladores: cómo viaja una petición

Ejemplo: aprobar un plan de pagos.

```
views/pages/PlanesPago.jsx          crud.ejecutar('/api/plan-pago/aprobarSolicitud', datos)
  → views/hooks/useCrud.js          enviar() de views/api.js: fetch con POST y JSON
  → index.js                        app.use('/api/plan-pago', planPagoRouter)
  → middlewares/sesion.js           requiereSesion deja en req.usuario y req.idCondominio quién es y dónde trabaja
  → routers/planPagoRouter.js       router.post('/aprobarSolicitud', soloAdmin, controller.aprobarSolicitud)
  → controllers/planPagoController  valida y llama responder(res, objPlanPagoModel.Aprobar(...))
  → models/planPagoModel.js         objDao.transaccion(async (t) => { ...consultas con t... })
      usa services/planPago.js      armarCuotas, cerrarPlan
      y services/aplicarPagos.js    aplicar(t, idDepartamento)
  → models/dao.js                   db.tx de pg-promise: BEGIN, las consultas, COMMIT (o ROLLBACK si algo falla)
```

Dónde va cada cosa:

- **Validar datos de la petición** (campos vacíos, formatos, montos): en el controlador, con las funciones de `controllers/respuesta.js` (`leerCampos`, `esMonto`, `esFecha`, `esFechaFutura`...). Si algo no es válido, `rechazar(res, 'mensaje')` y no se llama al modelo.
- **Reglas del negocio** que usan varios modelos: en `services/`. Si la regla es de un solo modelo, puede quedar en ese modelo.
- **Consultas SQL**: solo en `models/`, siempre con parámetros (`$1`, `$2`...), nunca concatenando datos del usuario.
- **Operaciones que cambian varias tablas**: dentro de `objDao.transaccion(async function (t) { ... })`, usando `t` en todas sus consultas. Si se lanza un error (`throw new Error('mensaje para el usuario')`), pg-promise deshace todo.
- **Errores**: el modelo lanza `new Error('...')` con un texto para el usuario. `responder` lo envía, y traduce los errores de PostgreSQL con `controllers/mensajeError.js`.
- **Respuesta de la API**: siempre `{ Success, Data }` o `{ Success: false, Mensaje }`.
- **Nombres**: cada módulo usa el mismo nombre en sus archivos (`planPagoRouter`, `planPagoController`, `planPagoModel`, `services/planPago`): con `Ctrl+P` y el nombre aparecen juntos.

### La aplicación React (`views/`)

```
main.jsx       arranque: elige la página según la dirección
api.js         obtener() y enviar(): las llamadas a la API
pages/         una pantalla por archivo
secciones/     partes grandes de una pantalla (formularios, modales, pestañas)
components/    piezas reutilizables y genéricas (Campo, Modal, PanelTabla, Icono...)
hooks/         useDatos (cargar datos), useCrud (listar, crear, editar y eliminar), usePaginas
logica/        reglas que se muestran antes de guardar (cómo se aplicará un pago, reparto de una cuota)
formato.js     montos, fechas y textos con el mismo formato en todas las pantallas
opciones.js    valores fijos de los formularios (coinciden con los CHECK de schema.sql)
```

Lo de `views/logica` solo sirve para mostrar el resultado antes de guardar: el servidor vuelve a aplicar las reglas y su resultado es el que vale.

Las reglas visuales del sistema están en [DESIGN.md](DESIGN.md).

---

## Problemas frecuentes

- **«Falta SESSION_SECRET»** al iniciar: agregue esa variable en `.env.local` (paso 2 de la instalación).
- **No puedo ingresar**: ejecute `npm run demo` o `npm run admin -- correo contraseña`. Un tesorero que olvidó su contraseña le pide al administrador que le asigne una nueva desde **Usuarios**.
- **La guía ya no aparece sola**: es normal, se muestra sola solo la primera vez. Ábrala con el ícono **ⓘ** de la barra superior.
- **En producción (`NODE_ENV=production`) no se puede iniciar sesión**: en ese modo la cookie de sesión solo viaja por HTTPS. Sirva el sistema con HTTPS o no use `NODE_ENV=production` en pruebas locales.
- **«No se pudo conectar con el servidor»**: el sistema no está iniciado; ejecute `npm run dev`.
- **Errores al cargar los datos de una pantalla**: revise que PostgreSQL esté encendido y que los datos de `.env.local` sean correctos.
