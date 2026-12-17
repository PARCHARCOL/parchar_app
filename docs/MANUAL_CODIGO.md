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

La nave activa se carga desde `public/models/josidia03-cola-v2.glb` mediante `src/planet/ship-model.js`. El modelo incluye cabina, paneles, branquias, sondas decorativas y modulos de navegacion. La cola se estrecha en la union con el techo y se ensancha hacia el extremo; los radiadores inferiores siguen la superficie curva. Se ajusta a 12,8 m de largo sin deformar sus proporciones y se apoya en el planeta. `src/planet/ship-finish.js` aplica reflejos de estudio y variacion de desgaste al material del casco. Si falla la descarga se usa la geometria procedural de `src/planet/procedural-ship.js` como respaldo. La nave controla motores, tren de aterrizaje y cola de cometa. La seleccion de aterrizaje reserva espacio alrededor de alas y objetos del planeta. Al entrar, la camara muestra la nave completa en una vista elevada de tres cuartos; al empezar a caminar vuelve al seguimiento normal del astronauta. El zoom manual permite acercar o alejar. Al aterrizar, el astronauta inicia fuera del radio de colision y el boton de aproximacion lo acerca antes de abordar. La calidad automatica ofrece mas resolucion y reduce carga si cae el rendimiento; Detalle permite subirla manualmente. El efecto de cometa solo se genera durante el vuelo y tiene una cantidad limitada de segmentos, sin dejar rutas permanentes en el espacio.

Los modelos GLB anteriores y el script `scripts/refine-spacecraft-textures.js` se conservan como herramientas de referencia, no como fuente activa de la nave del juego.

El boton `Ver nave` abre `src/planet/ShipPreview.jsx`, un visor 3D del mismo
modelo utilizado en el planeta. Permite girar, acercar y restablecer la vista.
El escudo circular Parchar se proyecta sobre ambos costados mediante
`src/planet/ship-insignia.js`, usando el parche local y un borde metalico.
El visor y la nave del planeta comparten esa misma insignia.
En Recorrer, el control de rostro alterna entre la vista frontal y trasera del
astronauta. El vuelo no dibuja una linea desde el origen: la estela corta se
mueve con cada viajero y desaparece al llegar. El numero de estelas visibles
se limita por visor para evitar saturar el espacio compartido.
`src/planet/renderer.js` intenta iniciar WebGL 2 con las opciones normales y,
si el contexto falla, vuelve a intentarlo sin antialiasing y con bajo consumo.
La interfaz distingue la falta de contexto grafico de otros errores de inicio.
El arranque del universo usa indices de arreglo compatibles con navegadores
que ofrecen WebGL 2 pero no implementan `Array.prototype.at`.
Durante el vuelo, `src/planet/flight-ships.js` coloca el modelo de la nave
orientado en la direccion del recorrido. La camara sigue desde atras y arriba;
las naves cercanas usan el mismo modelo y las lejanas conservan la estela breve.
Despues de modificar sus fuentes se debe ejecutar `npm run build:planet` y
`npm run manual:update`.

En Ajustes del planeta, `Actualizar Parchar` comprueba e instala el service
worker antes de recargar sin borrar la sesion. El worker activa la version
nueva despues de guardar sus recursos. `Ver nave` identifica la revision
visible del modelo para comprobarla desde el celular.

El apoyo de la nave usa los limites reales de los vertices. El tren adapta sus
extremos a la curvatura del planeta sin cambiar el casco; al despegar se oculta
el tren. La prueba de contacto verifica las patas delanteras y traseras.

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

- Firma de atribucion declarada: **JOSIDIA**. Fuentes marcadas: **207**.
- Entradas con huella SHA-256 (fuentes y configuracion): **209**.
- SHA-256 de CODIGO_SHA256.txt: fb298d274ba849ed8a1d9ef2aaa102167f25d9075312413c0cb52009ef70c8f1.
- Referencia: version del repositorio que se esta verificando.
- Actualizar: `npm run manual:update`. Comprobar: `npm run manual:check`.

<!-- END JOSIDIA REGISTRY -->
