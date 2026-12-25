# Decisiones del 24 de diciembre de 2026

## Menús
- **Empleado:** Mi silla, Agenda, Estadísticas (sin dinero), Ajustes. **Sin Clientes**: son del local. La ficha y su nota siguen al tocar a quien atiende.
- **Quien renta / por su cuenta:** Mi silla, Agenda, Clientes, Estadísticas, Ajustes.
- **Administrador:** Mi local, Equipo, Clientes, Estadísticas, Ajustes.
- **Cliente:** Mi turno, Mi barbería, Historial, Ajustes.

## Doble servicio
La segunda silla puede atender a alguien sin cita si termina antes de que acabe el primer servicio (migración 130). Quien viene del primero consta en el local al terminarlo y va antes que cualquiera sin cita.

## Cobro
Pago **dentro de la app** (App Store y Google Play). RD$500 al mes por silla, tope RD$2,000 por local de empleados. Quien renta paga la suya; el cliente nunca paga.

Cómo encaja con lo que ya hay:

| Producto | Precio | Escribe |
|---|---|---|
| 1 silla | RD$500 | `sillas_pagadas = 1`, o la silla de quien renta |
| 2 sillas | RD$1,000 | `sillas_pagadas = 2` |
| 3 sillas | RD$1,500 | `sillas_pagadas = 3` |
| Local completo (4 o más) | RD$2,000 | `sillas_pagadas = null` (sin tope) |

- El servidor comprueba el recibo con la tienda y escribe `pagada_hasta`. El teléfono nunca lo escribe.
- La prueba gratis es la de Turno (30 días por local), no la de la tienda.
- La librería de compras es nativa: hace falta un APK nuevo.
- Bloqueado por: cuentas de Apple y Google, contratos y datos bancarios. Sin ellas no se pueden crear los productos ni probar una compra.
- Por comprobar al crearlos: en qué moneda cobra cada tienda en República Dominicana.
- Fecha tope: la prueba de todos los locales vence el 31 de marzo de 2027.

## Revisión de las tiendas
Los correos `@turno.test` entran con contraseña, porque ahí no puede llegar un código. Al revisor se le dan `admin-empleados@turno.test` y `cliente@turno.test`. **Antes de enviar la app hay que cambiar la contraseña** (la actual está publicada en este repositorio) y no volver a escribirla aquí.
