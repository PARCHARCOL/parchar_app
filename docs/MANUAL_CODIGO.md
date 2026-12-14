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

## Instalar Parchar

La portada muestra un acceso a la instalacion junto al encabezado y conserva la
seccion de instalacion detallada al final. Ambos botones usan el mismo flujo de
`public/app.js`: abre el instalador PWA cuando el navegador lo permite y, en caso
contrario, muestra instrucciones adecuadas para Android, iPhone o escritorio. El
acceso superior conserva el texto `Descargar app`; el estado de instalacion se
refleja en ambos accesos cuando la app ya esta instalada.

## Nave del universo

La nave activa se construye como geometria 3D en `src/planet/procedural-ship.js`; `src/planet/ship-model.js` la orienta, ajusta a largo 12,8 m y envergadura 9,5 m, la apoya en el planeta y controla motores, tren de aterrizaje y cola de cometa. Ya no depende de las texturas borrosas del GLB: casco curvo con normales, alas barridas con bisel, juntas y paneles como geometria, cuatro motores con toberas y anillos, tren retractil y cabina de vidrio azul con marcos y divisores metalicos. El material metalico PBR y el reflejo de estudio conservan volumen y brillo; las lineas visibles son geometria sobre casco y alas. Se usa la proporcion largo/envergadura de la referencia superior porque esta no define una escala fisica. Los GLB anteriores permanecen como respaldo, pero no se cargan en el juego. La seleccion de aterrizaje reserva espacio alrededor de alas y objetos del planeta. Al entrar, la camara muestra la nave completa en una vista elevada de tres cuartos; al empezar a caminar vuelve al seguimiento normal del astronauta. El zoom manual permite acercar o alejar. Al aterrizar, el astronauta inicia fuera del radio de colision y el boton de aproximacion lo acerca antes de abordar. La calidad automatica ofrece mas resolucion y reduce carga si cae el rendimiento; Detalle permite subirla manualmente. El efecto de cometa solo se genera durante el vuelo y tiene una cantidad limitada de segmentos, sin dejar rutas permanentes en el espacio.

Los modelos GLB anteriores y el script `scripts/refine-spacecraft-textures.js` se conservan como herramientas de referencia, no como fuente activa de la nave del juego.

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

- Firma de atribucion declarada: **JOSIDIA**. Fuentes marcadas: **179**.
- Entradas con huella SHA-256 (fuentes y configuracion): **181**.
- SHA-256 de CODIGO_SHA256.txt: b8fb19d493f4a8a9f50ddea9f2eda7804fbf50689a05b0410f42cacd5090ecb3.
- Referencia: version del repositorio que se esta verificando.
- Actualizar: `npm run manual:update`. Comprobar: `npm run manual:check`.

<!-- END JOSIDIA REGISTRY -->
