<!-- Copyright (c) JOSIDIA. Parchar source attribution. -->
# Manual de funcionamiento del codigo de Parchar

Este manual explica como iniciar, comprobar, compilar y desplegar la aplicacion, y donde vive cada parte del sistema. Es una guia de mantenimiento del repositorio, no una garantia legal ni una firma digital.

## Requisitos y comandos

- Node.js `>=22.5` y npm, segun `package.json`.
- Instala dependencias con `npm install`.
- Inicia localmente con `npm start`; abre `http://localhost:8080` (o el puerto definido por `PORT`).
- Ejecuta la suite con `npm test`.
- Regenera los paquetes del planeta y del muro espacial con `npm run build:planet` y `npm run build:wall`.
- Actualiza el manual y las huellas con `npm run manual:update`; valida firma y vigencia con `npm run manual:check`.

## Arquitectura

- `server.js` es el servidor HTTP Node. Expone la API, valida sesiones y permisos, procesa solicitudes y entrega los archivos de `public/`.
- `lib/` contiene reglas de dominio reutilizables por el servidor: identidad y directorio de planetas, presencia, viajes, publicaciones, moderacion, eventos y muro espacial.
- `public/` contiene las paginas web que recibe el navegador y sus scripts y estilos. `index.html` es el inicio; `planeta.html` y `creative.html` abren el universo/muro; `admin.html`, `admin-planetas.html` y `creative-admin.html` son herramientas internas.
- `src/planet/` implementa escenas, orbita, movimiento, colisiones, viajes, publicaciones, conversacion y cuidados del universo. `src/spatial-wall/` implementa el lienzo social 2D. `src/creative-*.js` contiene logica del mundo creativo 2D/3D.
- `bike-routes.js`, `recommendation-ranking.js` y `src/`/`lib/` complementan las funciones de movilidad, recomendaciones y experiencias interactivas.
- `scripts/` construye bundles y recursos derivados. Los artefactos resultantes se guardan en `public/`; no se editan a mano: se modifica su fuente y se ejecuta el build correspondiente.
- `tests/` contiene comprobaciones automatizadas. `docs/` conserva guias funcionales por modulo.

## Nave del universo

La escena carga `public/models/parchar-spacecraft-trellis.glb` desde `src/planet/ship-model.js`. Es una reconstruccion 3D gratuita a partir de una sola vista de referencia; no recupera detalles invisibles ni garantiza una copia exacta del diseño. El GLB conserva sus mapas WebP de 2048 px, pero el material activo los sustituye por naranja metalico uniforme para evitar manchas de color y sombras de textura. La nave usa reflejos de estudio calidos, un leve relleno naranja para que el metal no se apague en las caras inferiores, y sus mallas no proyectan ni reciben sombras. La trompa se inclina 5 grados hacia arriba. Se conserva la proporcion vertical original del modelo para evitar deformar el fuselaje; largo objetivo 12,8 m y envergadura 9,5 m, con limites recalculados para apoyar el tren de aterrizaje en el suelo. La zona de piloto transparente y su asiento/consola añadidos por la app se sustituyen por una cubierta opaca naranja mas ancha, marco perimetral naranja metalizado, fijaciones, placa central y cristales oscuros con reflejo; el panel frontal se ajusta a la superficie de la trompa para que no quede suspendido, y se omiten los modulos luminosos artificiales separados del fuselaje. La imagen no especifica escala fisica, por lo que se iguala la proporcion largo/envergadura de la vista superior. La seleccion del sitio de aterrizaje reserva espacio para la envergadura y el obstaculo de caminata conserva un radio acotado al fuselaje. En celulares la camara comienza mas lejos para encuadrar la envergadura completa y permite zoom hasta 14 m. Al aterrizar, el astronauta inicia fuera del radio de colision y el boton de aproximacion lo acerca antes de abordar. La calidad automatica ofrece mas resolucion y reduce carga si cae el rendimiento; Detalle permite subirla manualmente. El GLB original PG-0847 permanece en `public/models/parchar-spacecraft.glb` como respaldo. La nave activa conserva el efecto de cola de cometa y los controles existentes de aterrizaje, abordaje y despegue. El GLB refinado pesa unos 9,2 MB y no se precarga al abrir la app: el service worker lo guarda despues de su primera descarga al visitar el planeta.

Para refinar mapas de otra fuente sin cambiar la geometria, usa `node scripts/refine-spacecraft-textures.js <fuente.glb> <salida.glb>`. El proceso conserva las dimensiones, vuelve a empaquetar los buffer views y marca el acabado; no vuelve a procesar un modelo ya refinado.

## Flujo de una solicitud

1. El navegador carga una pagina de `public/` y su CSS/JavaScript.
2. Las interacciones usan la API de `server.js`; los modulos de `lib/` aplican reglas y permisos.
3. Los datos se guardan en SQLite en desarrollo o PostgreSQL cuando se configura `DATABASE_URL`. Los archivos multimedia usan el controlador indicado por `STORAGE_DRIVER` (R2, Cloudinary o almacenamiento local de desarrollo).
4. `/api/health` es la comprobacion de salud usada por Render.

Consulta `docs/planet.md`, `docs/planet-care-and-astronomy.md`, `docs/creative-world.md`, `docs/creative-moderation.md`, `docs/spatial-wall.md` y `docs/event-agenda.md` para el comportamiento detallado de esas funciones.

## Configuracion y despliegue

- Render lee `render.yaml`, instala dependencias y ejecuta primero `npm run manual:check`; si una fuente no tiene firma o el manual/registro no coincide con el codigo, la compilacion falla antes de publicar.
- El comando de inicio de Render es `node server.js`; el servicio revisa `/api/health`.
- Configuracion principal: `DATABASE_MODE`, `DATABASE_URL`, `STORAGE_DRIVER`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` y `R2_PUBLIC_BASE_URL`. Las credenciales internas usan variables `PARCHAR_ADMIN_*` y `PARCHAR_ADVISOR_*` descritas en `README.md`.
- Los secretos se configuran en el entorno del servicio, no se escriben en el codigo, este manual, los registros de hashes ni Git.
- Para desplegar: revisar los cambios, actualizar el manual, ejecutar las pruebas y subir el commit. Render esta configurado para desplegar al recibir commits; la finalizacion se confirma en el panel del servicio y en `/api/health`.

## Atribucion e integridad

Las fuentes propias mantenidas llevan la declaracion `JOSIDIA`. `docs/CODIGO_SHA256.txt` enumera sus huellas SHA-256 y las de `package.json`/`render.yaml`; permite detectar cambios respecto al manifiesto. No se firman librerias de terceros, dependencias, modelos, recursos visuales ni bundles generados: conservan sus licencias y atribuciones originales. El modelo de astronauta esta protegido adicionalmente por la prueba de hash existente.

Una etiqueta de autoria y una huella SHA-256 no prueban por si solas quien escribio el codigo ni constituyen firma digital. No hay una clave criptografica privada de JOSIDIA configurada en Git. Ademas, `package.json` declara la licencia MIT; esta atribucion no modifica sus permisos ni condiciones.

## Actualizacion automatica del manual

El hook `.githooks/pre-commit` regenera el registro y el manifiesto a partir de la version preparada para el commit, y los incluye en ese commit. La compilacion de Render verifica que ambas piezas esten sincronizadas, de modo que un cambio de codigo no pueda publicarse con este registro vencido. Despues de clonar el proyecto, activa el hook con `git config core.hooksPath .githooks`.

Si se cambia el comportamiento de un modulo, describe tambien esa decision en esta guia o en el documento funcional del modulo; el automatismo actualiza inventario y huellas, no puede inferir cambios de producto leyendo el codigo.

## Registro automatico

<!-- BEGIN JOSIDIA REGISTRY -->

- Firma de atribucion declarada: **JOSIDIA**. Fuentes marcadas: **178**.
- Entradas con huella SHA-256 (fuentes y configuracion): **180**.
- SHA-256 de CODIGO_SHA256.txt: ef73e511c3d8923021cf698ba667da7ec37a8bd160192e8fd90b6499c31a1092.
- Referencia: version del repositorio que se esta verificando.
- Actualizar: `npm run manual:update`. Comprobar: `npm run manual:check`.

<!-- END JOSIDIA REGISTRY -->
