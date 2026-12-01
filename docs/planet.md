# Planeta transitable de Parchar

Acceso: `/planeta.html`, enlazado desde el icono de planeta del Muro. Abre el mapa
del universo; selecciona un mundo y entra en su orbita o recorrido. Este modulo
no sustituye el buscador, el Muro 2D ni sus publicaciones. No implementa cuentas
propietarias, adquisicion, pagos, visitas compartidas ni persistencia de cambios.

## Alcance

- Vista orbital con OrbitControls y recorrido en tercera persona.
- Planeta esferico de radio 18 unidades con sendero cerrado, casa, fuente,
  jardin y mirador. Vegetacion distribuida por ambos hemisferios.
- Avatar con teclado WASD/flechas o palanca tactil: arriba/abajo avanzan y
  retroceden, izquierda/derecha giran, incluso sin caminar. Arrastre para orientar la
  camara; botones y gesto de pinza para acercamiento. Regreso al inicio.
- Gravedad radial y colisiones de Cannon ES; pasos fijos con aplicacion de
  gravedad en cada subpaso. La camara evita los obstaculos solidos.
- Companero tridimensional y tres paletas locales para evaluar el aspecto.
- Ambiente segun la hora local del dispositivo: amanecer, dia, atardecer y noche,
  con transiciones de iluminacion, estrellas y ventanas encendidas. Se actualiza
  cada 15 segundos y al regresar a la pagina, sin ubicacion ni peticiones de red.
- Pausa al abrir dialogos o dejar la pagina; liberacion de teclas y controles
  al perder el foco. Las opciones de esta demostracion se reinician al recargar.

## Rendimiento

Cada planeta es finito. El mapa se expande por sectores procedurales reproducibles:
ventana de hasta 25 sectores / 100 mundos, con un maximo de 16 vistas detalladas.
Las coordenadas logicas se mantienen separadas del origen flotante de WebGL. El
rango numerico de sectores es +/-1.000.000.000; no se afirma infinitud literal.
El zoom es continuo dentro del mapa y de la orbita; entrar/salir de un planeta
es una accion explicita, no una transicion infinita sin limites de camara.

El mapa guarda posicion, zoom y seleccion en memoria durante la sesion. El boton
de regreso y el historial del navegador recuperan ese punto; al recargar solo se
conserva el planeta del fragmento `#world=sectorX:sectorZ:slot`, no la camara previa.
No hay propietarios ficticios ni asignaciones. Los cuatro paisajes cambian las
paletas, vegetacion, rocas, tamano de la fuente y distribucion reproducible.

Mapa y planeta se montan alternativamente: el renderer anterior y sus recursos
se liberan antes de abrir el siguiente. El mapa renderiza bajo demanda y comparte
geometrias/materiales mediante instancias; no envia ni simula conexiones de usuarios.

Three.js y Cannon se descargan solamente al entrar en el planeta. No se
precarga el modulo 3D con la instalacion PWA ni con el inicio o el Muro.
El paquete se sirve con Brotli/gzip preparados durante la compilacion.

La vegetacion usa instancias. Un margen de horizonte retira las instancias
ocultas tras la esfera y las restaura al cambiar de lado. La calidad automatica
reduce resolucion y sombras en renderizadores por software o dispositivos lentos.
No hay simulaciones de red, usuarios ficticios ni conexiones permanentes.

Los modelos y texturas procedurales son locales y no usan fotos recortadas como
personajes. El banner existente se conserva fuera de la superficie de juego.

## Desarrollo

Desde `D:\proyectos\parchar_app`:

```powershell
npm run build:planet
npm run build:wall
npm test
npm start
```

Se versionan los paquetes compilados. Las pruebas incluyen vuelta completa,
gravedad, velocidad diagonal, colisiones, recuperacion y visibilidad por horizonte.
La revision visual debe comprobar orbitas, recorrido, controles tactiles,
dialogos, pixel no vacio y ausencia de solapamiento con publicidad.

Los resultados en un navegador automatizado no garantizan el rendimiento de
un telefono fisico: el siguiente paso es evaluar este mismo modulo en el OPPO.

## Recursos

- Three.js existente en el proyecto, con su licencia en `public/vendor`.
- Cannon ES 0.20.0, licencia MIT incluida en `public/vendor/cannon-es-LICENSE.txt`.
- No se reutilizan los animales ni los recursos del antiguo bosque.
