# Planeta transitable de Parchar

Acceso principal: `/creative.html`, directamente desde Muro. `/planeta.html`
conserva los enlaces anteriores y el regreso desde el inicio de sesion. Ambos
abren el mismo multiverso sin un menu 2D intermedio. No sustituye el buscador.
Los datos historicos del muro anterior se conservan en sus tablas y moderacion;
no se borran ni se asignan automaticamente a planetas de otra persona.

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
  al perder el foco. Camara, calidad y paleta son preferencias locales de la vista.

## Comunidad y persistencia

- Guia contextual: los primeros pasos aparecen sobre los controles del universo,
  planeta y muro. Se pueden avanzar, retroceder u omitir con X/Escape, sin ejecutar
  acciones de negocio. Los avances se guardan en el dispositivo por cuenta (o como
  invitado), no en el servidor. Para repetir: informacion del cielo en el universo,
  ajustes en el planeta y el boton de ayuda en el muro. El catalogo
  `src/planet/guide-data.js` registra `id`, `scope`, `revision`, destino y condiciones;
  una funcion nueva agrega un id y una modificada aumenta solo su revision. Asi
  reaparecen unicamente mensajes pendientes o nuevos, sin reiniciar el recorrido.
  El mapa permanece navegable y la guia se oculta en viajes, formularios y conversaciones.
  Un paso especifico indica volver al universo, elegir otro planeta y pulsar
  Visitar para viajar como cometa. Visitar no requiere autorizacion; modificar
  contenido o realizar labores conserva los permisos existentes.

- Admin dispone de `admin-planetas.html` para comprobar origen, destino y propietario
  antes de confirmar un traslado. La API requiere sesion de personal y rol `admin`;
  un asesor o cliente no puede ejecutarla. Se vuelve a comprobar la identidad
  numerica y alias esperados bajo bloqueo. La operacion reutiliza el traslado
  completo y registra al administrador dentro de la misma transaccion; un fallo
  de auditoria revierte tambien la propiedad y el contenido. No cambia claves,
  no inicia sesion como el propietario ni fusiona cuentas de clientes y personal.

- Cambiar de planeta: en el muro de un planeta disponible, una cuenta con planeta
  puede confirmar el traslado. Se conservan publicaciones y comentarios (con sus
  identificadores, reacciones y moderacion), siembras, construcciones, vitalidad,
  permisos y conversaciones privadas. Inventario, mascota y cadenas de favores
  siguen vinculados a la misma cuenta. El terreno corresponde al destino y el
  planeta anterior queda libre, sin conversaciones ni permisos heredados. El cambio
  y su registro de auditoria son una sola transaccion: un destino ocupado o con
  datos residuales se rechaza sin cambios. La autorizacion exige la cuenta
  propietaria y la direccion actual esperada; no hay asignaciones por alias.

- Un planeta gratis por cuenta autenticada, elegido por la persona. La base de
  datos impide dos propietarios por planeta o dos planetas por cuenta. La
  disponibilidad se consulta en lotes, sin descargar perfiles privados. Las
  consultas publicas coincidentes se agrupan durante un segundo con memoria
  acotada; una escritura invalida esa cache. Los paneles privados no se cachean.
- Si una persona intenta elegir un planeta sin sesion, el muro ofrece por separado
  crear una cuenta gratuita de usuario o iniciar sesion. El registro no requiere
  crear un negocio; despues de registrarse e iniciar sesion, se conserva el planeta
  elegido y se regresa al muro para continuar.
- Cada sistema tiene 12 planetas, cuatro orbitas y una estrella propia: solar,
  enana roja, naranja, blanco-azulada, enana blanca o gigante roja. Las galaxias
  decorativas fijas se retiraron; se conserva el cielo estrellado.
- El propietario y visitantes expresamente autorizados pueden publicar en el
  planeta. Los permisos de publicar y cuidar son independientes y revocables.
  Visitar, comentar y reaccionar no concede permisos de modificacion.
- Publicaciones ancladas a la posicion del avatar, con marcadores 3D limitados a
  30 por vista. Mensajes y comentarios reutilizan la moderacion del muro: quedan
  pendientes hasta superar los filtros o la revision humana. El propietario y
  autor pueden retirar mensajes; cualquier cuenta puede reportar uno activo.
- Reacciones Me gusta, Me encanta, Me sorprende y Me inspira: una por cuenta y
  mensaje. Comentarios y publicaciones tienen paginacion y limites de envio.
- Regar, sembrar arboles, cultivar y limpiar gastan insumos virtuales. Las ayudas
  de visitantes requieren confirmacion del propietario y su permiso vigente.
  Cada labor tiene un descanso minimo de 20 horas. Tras siete dias sin cuidados,
  la vitalidad disminuye gradualmente; se puede recuperar y nunca borra contenido.
- Cada favor confirmado recibido inicia una cadena. Ayudar a tres propietarios
  diferentes, excluyendo al ayudante original, completa la cadena y entrega una
  sola recompensa virtual de 3 agua, 2 semillas y 1 material. Ayudarse a uno mismo
  o repetir el mismo destinatario no aumenta ese progreso. No hay pagos reales.
- SQLite serializa sus transacciones locales; PostgreSQL bloquea por propietario
  y cadena, no mediante una cola global de todas las personas.

No hay chat en tiempo real ni avatares de superficie simultaneos sincronizados.
Las publicaciones se actualizan al abrir, recargar o realizar una accion. La comprobacion por cuentas,
permisos, confirmaciones y limites reduce abusos, pero no prueba que dos cuentas
pertenezcan a personas distintas ni sustituye la moderacion humana.

## Viajes como cometas

Al salir al mapa desde un planeta y entrar en otro, el avatar se representa como
un cometa con estela durante el traslado. La camara acompana el recorrido y al
llegar se monta el planeta de destino. Un control permite llegar antes; el
historial del navegador cancela el traslado y recupera el mapa anterior.

Las cuentas autenticadas pueden compartir este movimiento. El feed publico
solo transmite un identificador aleatorio del viaje, origen, destino y tiempos:
no incluye nombres, identidad, contactos ni ubicacion fisica. Los invitados
conservan su animacion local, pero no generan trafico publico ficticio.

El mapa consulta viajes cada cuatro segundos aproximadamente y pausa las
consultas al ocultarse o abrir un dialogo. El servidor agrupa consultas publicas
coincidentes, entrega hasta 32 viajes cercanos y limita los envios por cuenta.
Cada cuenta conserva una sola fila temporal; los viajes terminados dejan de
mostrarse y una limpieza periodica elimina los registros caducados. No se
utilizan estos movimientos para otorgar insumos, favores ni recompensas.

Se interpolan posiciones entre consultas usando el reloj del servidor. Es
presencia aproximada, no sincronizacion multijugador exacta ni un registro
historico de recorridos. La animacion comparte tres llamadas instanciadas de
dibujo para hasta 32 cometas remotos y uno propio; sin viajes, el mapa vuelve a
renderizar bajo demanda. La preferencia de movimiento reducido acorta el viaje.

## Rendimiento

Cada planeta es finito. El mapa se expande por sectores procedurales reproducibles:
ventana de hasta 9 sistemas / 108 mundos, con un maximo de 12 vistas detalladas.
Las coordenadas logicas se mantienen separadas del origen flotante de WebGL. El
rango numerico de sectores es +/-1.000.000.000; no se afirma infinitud literal.
El zoom es continuo dentro del mapa y de la orbita; entrar/salir de un planeta
es una accion explicita, no una transicion infinita sin limites de camara.

El mapa guarda posicion, zoom y seleccion en memoria durante la sesion. El boton
de regreso y el historial del navegador recuperan ese punto; al recargar solo se
conserva el planeta del fragmento `#world=sectorX:sectorZ:slot`, no la camara previa.
No hay propietarios ficticios ni asignaciones automaticas. Los cuatro paisajes cambian las
paletas, vegetacion, rocas, tamano de la fuente y distribucion reproducible.

Mapa y planeta se montan alternativamente: el renderer anterior y sus recursos
se liberan antes de abrir el siguiente. El mapa renderiza bajo demanda y comparte
geometrias/materiales mediante instancias; no envia ni simula conexiones de usuarios.

Three.js y Cannon se descargan solamente al entrar en Muro o `/planeta.html`. No se
precarga el modulo 3D con la instalacion PWA ni con el inicio del buscador.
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
