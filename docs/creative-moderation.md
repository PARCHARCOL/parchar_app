# Moderacion del Muro creativo

## Activacion en Render

En el servicio parchar-app, Environment, configurar OPENAI_API_KEY con una clave
del proyecto OpenAI del propietario. No guardarla en Git, archivos publicos ni chats.
La clave solo se usa en el servidor con https://api.openai.com/v1/moderations y
omni-moderation-latest. WALL_AI_MODERATION=off desactiva el envio externo.
Sin clave o ante errores, las creaciones NO se publican automaticamente.

## Flujo

- Autenticacion, validacion de trazos, limite de tamano y frecuencia.
- Duplicados propios recientes: no se crea otra publicacion identica.
- Posibles correos, telefonos/identificaciones, direcciones particulares, enlaces,
  spam, amenazas y lenguaje que necesita contexto: revision humana, sin envio externo.
- Texto que sugiera material sexual con menores: revision humana sin envio a OpenAI.
  Este filtro no sustituye salvaguardas especializadas de proteccion de menores.
- El servidor renderiza los trazos validados; no confia en miniaturas del navegador.
- Solo se envian nombre publico, texto y el dibujo. No se envian datos de la cuenta.
- La interfaz informa del tratamiento. Los clientes antiguos sin el indicador de
  divulgacion conservan revision manual; no se reenvian publicaciones anteriores.
- El multiverso exige autorizacion explicita antes de crear mensajes o comentarios.
  Puede recordarse por cuenta en el dispositivo, con opcion de desactivarla.
  Rechazarla no crea una publicacion ni una solicitud manual.
- Publicacion y alta en la cola se guardan en una misma transaccion.
- Cola persistente con reclamacion atomica de hasta 16 trabajos por lote y hasta
  dos solicitudes simultaneas por proceso. Los textos se agrupan sin rasterizarlos;
  los dibujos se analizan individualmente. El orden y numero de resultados deben
  coincidir exactamente con las entradas antes de aplicar cualquier decision.
- El trabajador continua mientras hay trabajo, cediendo el event loop entre ciclos.
  Recupera leases interrumpidos y renueva los activos entre tandas cortas.
- Respuesta incompleta, timeout, rechazo del proveedor, error de imagen o falta de
  configuracion: nunca aprobar. Reintentos persistentes con espera exponencial
  hasta 15 minutos y respeto a Retry-After (hasta 24 horas). Los fallos tecnicos NO
  se convierten en solicitudes de revision humana al tercer intento.
- Los errores tecnicos de la version anterior pueden reanudarse si el registro
  prueba un intento previo de OpenAI y no existe una decision humana. No se
  reenvian mensajes antiguos sin autorizacion ni retenciones de los filtros locales.
- Al iniciar, una frase fija sin datos personales comprueba la conexion real,
  sin crear publicaciones ni usuarios. /api/creative/policy distingue entre
  automaticConfigured (clave guardada) y automaticAvailable (proveedor comprobado).
- Clasificaciones y puntuaciones se registran con version de politica y modelo.
- El contenido claramente grave puede retirarse; los casos dudosos quedan pendientes.
  No hay bloqueos permanentes automaticos de autores.
- Las decisiones humanas, retiros del autor y bloqueos prevalecen sobre respuestas
  tardias de la IA. Desbloquear no republica contenido.

WALL_MODERATION_REVIEW_THRESHOLD ajusta el umbral conservador de puntuaciones
(por defecto 0.2; rango 0.05-0.8). Estas puntuaciones no son probabilidades
calibradas: evaluar resultados reales y falsos positivos antes de relajar el umbral.
La IA y las heuristicas no garantizan detectar todos los incumplimientos ni
comprueban derechos de autor, veracidad o identidad.

Admin separa excepciones humanas, trabajos automaticos, reintentos y reportes.
Los contadores de notificaciones solo incluyen excepciones y reportes, no cada
mensaje que esta siendo analizado. Las excepciones locales de privacidad y los
casos ambiguos del modelo todavia requieren intervencion humana. Los avisos
se agregan al sondeo existente, no se reproduce un sonido por cada publicacion.
Los endpoints de moderacion siguen restringidos a admin y asesor.

La politica 2 no cambia el proceso de aprobacion de establecimientos. No garantiza
una capacidad de 100000 mensajes simultaneos: la cola es durable y acotada en memoria,
pero el rendimiento real depende del plan de Render, PostgreSQL y los limites del
proveedor. Hace falta una prueba de carga antes de anunciar esa capacidad.

Documentacion: https://developers.openai.com/api/docs/guides/moderation
