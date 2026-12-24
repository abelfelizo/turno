# Turno · Reglas del sistema visual «Poste»

Aprobado el 24 dic 2026. Sustituye a «Cristal» (los ficheros de esta carpeta con
ese nombre quedan como historia). Los valores viven en `constants/index.ts`: aquí
van las reglas, no una copia de los colores.

## 1 · Cada superficie trae sus colores de texto
Fondo y hojas → `COLORS`. Panel marino, rojo o azul → `SOBRE.<superficie>`. Nunca
un color escrito a mano en una pieza, ni texto con transparencia.

## 2 · Un botón rojo por pantalla
Es el que toca pulsar ahora. Los demás van en contorno o en texto. Sobre «Te toca»
y las pantallas de entrada, el principal es blanco (`BOTON_CLARO`). Lo apagado
lleva borde punteado, no opacidad. Alto 52 el principal, 44 como mínimo el resto.

## 3 · El poste solo mide tiempo
En el cliente sube mientras avanza su fila; lleno y girando es que le toca. En el
barbero mide lo que lleva el corte. Nunca es adorno. Sus colores (`POSTE`) no se
usan en textos ni en botones.

## 4 · Un panel marino por pantalla
Para lo principal. Las listas van sueltas, separadas por una línea: sin cajas
dentro de cajas.

## 5 · Solo «Te toca» es una pantalla roja entera

## 6 · Una letra, Archivo
Nada por debajo de 12, salvo las pestañas. Sin palabras en mayúsculas. Los números
que cambian usan `NUMEROS` para no bailar.

## 7 · Cómo se escriben los datos
Dinero con `dinero()` (RD$1,200). Horas con AM y PM (`hora12`, y `horasLegibles`
para las frases del servidor). Ratos con `rato()` (1 h 20 min). El dinero solo sale
en Estadísticas y al cobrar; el empleado no lo ve.

## 8 · Un fallo no es una lista vacía
Si no se pudo cargar, se dice y se ofrece reintentar. Un formulario que no pudo leer
lo guardado no deja guardar.

## 9 · Hora
La del local (`ahoraEn(negocio.tz)`), no la del teléfono.
