# Pendientes consolidados · 2026-10-15

Documento exclusivamente de inventario. **Nada de lo descrito aquí se implementó al crear este archivo.** Las frases en imperativo describen trabajo futuro; cada implementación será un encargo acotado independiente. Ningún punto se da por corregido por estar documentado.

- Estado base: commit `42ab525bdabf6cb872d113ae3df77cb16eaa461c`.
- Contrastar con `docs/AUDITORIA_IMPLEMENTACION_2026-10-15.md` (se conserva sin cambios) y con el código/BD vigentes antes de actuar.
- Totales: 3 defectos nuevos (N01–N03), 51 hallazgos pendientes o parciales, 17 hallazgos con cambios que siguen pendientes de validación.

## 1. Defectos nuevos confirmados (NO resueltos)

| ID | Problema | Necesidad futura | Prueba de aceptación futura |
|---|---|---|---|
| N01 (corregido 0018, falta prueba positiva admin) | `save_campaign_route` modifica las etapas y vínculos compartidos al guardar un borrador de una ruta publicada, y mantiene `status = published`. | Borrador separado del snapshot publicado, promoción atómica e historial de versiones. | La V1 publicada sigue visible para participantes mientras la V2 solo está guardada como borrador. |
| N02 (parcial: UI y accept_stage; URL directa de curso sigue abierta) | El candado de prerrequisitos es solo visual: los `Link` de cursos siguen habilitados y `accept_stage` no valida etapas anteriores. | Política explícita de acceso libre/restringido, aplicada en servidor y UI, incluidas URL y RPC directas, sin bloquear usos independientes legítimos. | Con acceso restringido, una URL o RPC directa a una etapa posterior se rechaza; con acceso libre, se permite. |
| N03 (corregido) | `routeQuery` consulta `stage_acceptances` sin `user_id` y crea `Set(stage_id:version)`, mezclando aceptaciones de terceros visibles al staff. | Consulta personal filtrada por usuario, caché personal y seguimiento del equipo separado. | La aceptación de A no marca como completada la etapa para B ni para el staff. |

## 2. Inventario de hallazgos pendientes o parciales (51)

| ID | Prioridad | Problema | Corrección futura | Aceptación futura |
|---|---|---|---|---|
| F03 | P1 (corregido 0019–0020; prueba SQL con rollback aprobada) | Permisos: Roles y permisos aún son globales | Definir plantillas globales y personalizaciones por cuenta, con rol/acción/recurso/alcance y delegación sin autoescalamiento. | Cambiar permisos de una cuenta no cambia ninguna otra; la tabla indica claramente el ámbito. |
| F04 | P1 (parcial: perfil se refresca cada minuto y al volver a la pestaña) | Sesión / permisos: Revocación en servidor no equivale a refresco inmediato de pantalla | Refrescar permisos activos, cerrar acciones revocadas, definir vencimiento de enlaces firmados y mostrar quién cambió el acceso. | Dos sesiones abiertas: al revocar una acción, la siguiente escritura es negada y la UI se actualiza; documentar el periodo residual de enlaces ya firmados. |
| F08 (corregido 0022: save_course_full transaccional con control de concurrencia; falta prueba admin) | P1 | Cursos: Guardar metadatos y estructura no es una sola transacción | Guardar metadatos, estructura, claves y revisión de versión en un único RPC transaccional con control de concurrencia. | Si una pregunta o documento es inválido, no cambia ningún metadato ni estructura del curso. |
| F09 (corregido: valida rol y guarda acceso antes de tocar credenciales; resultado por parte) | P1 | Usuarios: Guardar usuario puede completar solo la primera parte | Validar todo antes de modificar Auth; definir operación coordinada y respuesta por componente con compensación verificable. | Elegir un rol no autorizado no modifica datos personales ni credenciales y el usuario recibe un resultado claro. |
| F10 | P1 (parcial: delete_content ya visible en la matriz) | Permisos / UI: Las acciones disponibles no coinciden con el nuevo control del servidor | Derivar botones del permiso efectivo y alcance del objeto; separar ver usuarios, editar acceso y eliminar. | Un perfil ve únicamente acciones ejecutables; delete_content se puede administrar y un rol con solo eliminación sigue el flujo definido. |
| F13 | P1 | Campañas: La ruta promete orden, encuestas y declaración, pero no lo implementa (parcial) | Definir tipos de etapa: curso, encuesta, certificación, histórico y declaración; requisitos de desbloqueo y evidencia por tipo. | Una etapa obligatoria no se supera vacía; la declaración conserva versión, aceptación y fecha. No confundirla con una firma de certificado. |
| F15 | P2 | Inicio: Repasar con tarjetas no abre tarjetas | Implementar preguntas con revelado, autoevaluación y programación de repasos, o renombrar temporalmente el botón. | Al pulsarlo aparece una tarjeta real con pregunta, respuesta y seguimiento. |
| F16 | P2 | Inicio: El laboratorio no garantiza un escenario interactivo | Crear escenarios ramificados configurables o generar el texto del bloque según la actividad real. | El reto mostrado coincide con la actividad, sus decisiones y su recompensa; desaparece o se deshabilita si no hay contenido. |
| F17 | P2 | Inicio: Indicadores y próxima tarea no representan todas las asignaciones | Unificar catálogo personal, vencimientos, siguiente actividad, duración estimada y criterios de finalización. | La tarea más próxima a vencer aparece primero; los contadores coinciden con Mi aprendizaje. |
| F22 | P1 | Evaluaciones: Se revelan todas las respuestas después de cada intento (parcial) | Separar práctica de examen y configurar revelado inmediato, después de aprobar, al terminar intentos o nunca. | En examen formal, el primer intento fallido no entrega la clave de respuestas. |
| F23 | P1 | Evaluaciones temporizadas: Las preguntas se descargan antes de iniciar el reloj | Para examen temporizado, entregar preguntas mediante inicio de sesión de examen con temporizador del servidor. | Antes de iniciar no se recibe el cuestionario formal; refrescar no reinicia el plazo. |
| F24 | P2 | Evaluaciones: Refrescar pierde las respuestas mientras el reloj continúa | Guardar borrador de respuestas por sesión en servidor o persistencia local por usuario/intento; advertir cambios sin enviar. | Actualizar la página recupera respuestas y el mismo tiempo restante. |
| F25 | P1 | Publicación / validación: La validación completa de preguntas está en el front (parcial) | Validar en servidor tipos, opciones, índices únicos, clave no vacía, títulos y posibilidad de publicar; fallar de forma explícita ante claves ausentes. | Un RPC directo no puede publicar un quiz inválido ni aprobar una pregunta sin clave. Prueba negativa pendiente en entorno aislado. |
| F26 | P2 | Evaluaciones: El vencimiento del reloj exige cerrar el intento manualmente | Definir autoenvío, tolerancia de red y cierre idempotente en servidor; explicar qué se califica. | Una desconexión o pestaña cerrada al vencer no deja una evaluación indefinidamente ambigua. |
| F27 | P2 | Cursos informativos: Completado sin quiz y certificado siguen caminos distintos | Modelar finalización por lectura/aceptación y emisión opcional sin quiz. | Un recurso informativo se completa con su requisito real y puede emitir una constancia si se configura. |
| F28 | P1 | Recursos / enlaces: Los enlaces web genéricos se clasifican como texto | Distinguir enlace web de archivo de texto y dar fallback Abrir externamente cuando el sitio impida embebido. | Un enlace a una página normal abre una vista adecuada o un mensaje útil, nunca un visor vacío. |
| F29 | P1 | Documentos / React: El componente puede cambiar el orden de hooks al denegar acceso | Colocar todos los hooks antes de retornos condicionales y probar rol con pestaña habilitada pero upload revocado. | Esa combinación muestra No tienes permiso sin un error de hooks. Es una revisión de código, no se reprodujo con otro usuario. |
| F30 | P1 | Documentos / borrado: La eliminación por otro administrador puede dejar el archivo huérfano | Borrado coordinado autorizado, cola de limpieza y estado verificable; bloquear borrado de fuentes en uso o versionarlas. | Un administrador elimina un documento de un compañero autorizado sin dejar objetos; si falla una parte, se informa y se recupera. |
| F31 | P1 | Archivos / validación: Límites del front y bucket no equivalen a validación completa | Validar categoría, tamaño, MIME real, extensiones y contenido al ingresar; definir tratamiento de archivos activos y cuotas por cuenta. | No se acepta un documento fuera de la política mediante una subida directa. No afirmar análisis antimalware si no existe. |
| F32 | P1 | Extracción: Los límites recortan contenido sin informar qué se omitió | Rechazar o pedir dividir el documento, informar páginas/caracteres procesados y liberar el lector. | Un PDF de 101 páginas no se convierte silenciosamente en una guía incompleta. |
| F33 | P2 | IA / multimedia: Subir audio, imagen o video no lo vuelve fuente semántica | Mostrar capacidad por formato: visualizar, extraer texto, OCR o transcribir; incorporar OCR/transcripción solo cuando estén implementados. | El usuario conoce antes de subir si el archivo servirá para generar una guía o solo para visualizarse. |
| F34 | P1 | Recursos / asignación: La biblioteca no tiene asignación granular por persona | Definir biblioteca pública dentro de campaña frente a recurso asignado, y conectar permisos de lectura/aceptación a destinatarios. | Un recurso asignado solo a dos personas no se muestra a todos los miembros salvo decisión explícita de biblioteca. |
| F35 | P2 | Documentos: Faltan edición, versionado y gestión de uso | Añadir ficha del recurso, versiones, etiquetas, búsqueda por tipo y referencias de uso. | Sustituir una fuente no rompe cursos ni modifica silenciosamente evidencia histórica. |
| F36 | P1 | Editor / historial: La protección nueva de cursos activos todavía no está explicada en la UI | Mostrar curso con actividad en modo protegido y un botón Crear nueva versión/copia; separar cambios cosméticos permitidos. | Antes de escribir, el formador entiende qué puede cambiar y cómo conservar la versión anterior. |
| F38 (parcial: indicador Guardado/Cambios sin guardar, aviso al cambiar de curso y al cerrar; falta borrador recuperable) | P2 | Edición / UX: No hay protección general de cambios sin guardar | Indicador Guardado/Cambios pendientes, aviso al salir y borrador recuperable, sin autoguardar permisos sensibles. | Editar una pregunta y cambiar de curso ofrece guardar o descartar; recuperar un borrador tras recarga. |
| F39 (corregido: si falla el guardado del contenido se elimina el borrador vacío y el asistente conserva contexto y fuentes) | P1 | IA / cursos: La creación del borrador puede quedar a medias | Crear borrador/estructura de forma atómica y retornar un resultado inequívoco; conservar contexto/fuentes ante error. | Un error de persistencia no cierra el asistente ni pierde el texto y no deja un curso vacío inesperado. |
| F40 | P2 | Editor / validación: Faltan validaciones claras de títulos, lecciones y enlaces | Esquema de entrada común de front y servidor con errores al lado del campo y revisión antes de publicar. | No publicar título vacío, módulos vacíos obligatorios, URL inválida ni puntaje fuera de rango. |
| F41 | P2 | Editor / pedagogía: No hay ordenamiento visible ni estructura pedagógica rica | Añadir orden por teclado/botones y actividades de aplicación con resultados evaluables. | Se pueden ordenar contenidos sin borrarlos ni perder sus IDs/progresos. Las actividades prácticas tienen criterios claros. |
| F42 | P1 | Asignaciones: Persona + rol + campaña tiene una precedencia poco clara | Diseñar modos excluyentes o explicar intersección/precedencia y resolverla igual en UI, SQL y reportes. | Una selección combinada produce exactamente los destinatarios previsualizados. |
| F43 (corregido 0021 + UI; falta prueba admin) | P2 | Asignaciones: Destinatarios no se filtran por alcance del curso | Filtrar por cuenta y campaña del curso, mostrar N destinatarios y detectar asignaciones sin posibilidad de acceso. | No se puede asignar un curso de A a personas de B o sin campaña requerida; se explica por qué antes de guardar. |
| F44 (corregido 0021 + UI; falta prueba admin) | P1 | Asignaciones: Los errores de lectura y retirada pueden ocultarse | Propagar errores, bloquear doble envío y usar clave idempotente; distinguir vacío de error y confirmar retirada. | Una retirada denegada no parece exitosa; dos pulsaciones no duplican asignaciones. |
| F45 | P1 | Certificados / firma: La descarga pública elude el requisito local de firma (parcial) | Distinguir verificación pública de documento descargable y exigir estado de emisión/firmas en servidor cuando sea obligatorio. | Un certificado pendiente de firma se verifica como pendiente y no se descarga como final desde otra ruta. |
| F47 | P2 | Firmas / envío: Enviar no confirma persistencia ni entrega | Habilitar compartir después de guardar firma y nombrarlo Compartir enlace; si se necesita correo real, implementar cola, destinatario y estado de entrega. | No se comunica Firmado antes de persistir; cancelar compartir no muestra éxito. No enviar mensajes durante QA. |
| F48 | P2 | Certificaciones: Un diseño conserva un marcador no soportado | Validar marcadores al guardar y vincular datos de responsables a campos reales. | Ningún certificado emitido o vista previa muestra llaves sin resolver. |
| F49 | P2 | Certificaciones / identidad: Galería y editor pueden previsualizar identidades distintas | Definir si el diseño hereda identidad o la fija; previsualizar y exportar la misma versión. | La miniatura, el editor, la vista de impresión y el PDF muestran la misma institución y logo. |
| F50 | P2 | Certificaciones / ciclo de vida: Faltan revocación, caducidad y versiones explícitas | Añadir estados y evidencia de cambios; conservar códigos y certificados emitidos. | Un certificado revocado conserva trazabilidad y la página pública muestra su estado vigente. |
| F51 | P2 | Firmas pendientes: El listado se corta a 100 sin navegación posterior | Paginación, filtros de estado/cuenta/campaña y cola por responsable. | El certificado 101 se encuentra y se puede firmar sin consultar la BD manualmente. |
| F53 | P2 | Reportes / rendimiento: Se cargan registros completos y se corta el historial visual | Agregar agregaciones y paginación de servidor con totales verificables, filtros por fecha y exportación completa. | Con más de 1000 registros, cifras y exportaciones coinciden con la BD y cada página indica su cobertura. |
| F54 | P2 | Reportes / semántica: Personas y promedio no describen claramente qué se cuenta | Rotular participantes evaluados, asignados, mejor/último/todos los intentos y alcance de filtros. | La UI explica el denominador y cambiar un filtro altera las secciones anunciadas. |
| F55 | P2 | Dashboard: Falta seguimiento operativo y temporal | Añadir filtros comunes y gráficos de avance/aprobación/vencimiento con drilldown y acciones de seguimiento autorizadas. | Filtrar última semana por país/campaña muestra asignados, iniciados, completados, aprobados y pendientes con sus denominadores. |
| F56 (corregido: rechazo estructural + reportes descargables; falta prueba con archivo real) | P2 | Usuarios / CSV: El parser acepta comillas sin cerrar y el lote se limita de forma parcial | Validar estructura, columnas y encoding; vista de errores descargable y lotes paginados. | CSV malformado no crea usuarios; todos los registros del archivo quedan explicados como importados, rechazados o pendientes. |
| F57 (parcial: cuenta elegida antes del lote, campañas deduplicadas y de otra cuenta marcadas; contraseñas en CSV se mantienen, invitaciones pendientes por no enviar correos) | P2 | Usuarios / carga masiva: La prevalidación no distingue bien campañas/cuentas y duplicados | Seleccionar cuenta antes del lote, deduplicar campañas y validar el alcance en la previsualización. Preferir invitaciones a contraseñas compartidas en CSV. | Un lote marca la fila problemática antes de enviarla y no exige almacenar contraseñas legibles para operar. |
| F58 (corregido: cuenta obligatoria para súper, fija para admin, validada en servidor) | P2 | Usuarios / alta: La cuenta destino se infiere en lugar de elegirse explícitamente | Cuenta obligatoria visible para súper y fija para admin; permitir alta sin campaña como pendiente, con instrucciones claras. | Crear una persona sin campaña en la cuenta B no la coloca por accidente en A. |
| F59 | P2 | Usuarios / escalabilidad: La carga y los estados carecen de idempotencia y paginación de negocio | Job de importación con ID de lote, reintento por fila, estado verificable y lectura de estados solo de personas autorizadas. | Reintentar un lote no duplica personas y una falla parcial se puede resolver sin rehacerlo todo. |
| F60 | P2 | Países: Código y orden de país tienen validación incompleta | Validar código canónico y conservar orden en edición; avisar si se actualiza o crea. | Editar Colombia no cambia su orden y un código numérico/inválido se rechaza. |
| F62 | P2 | Cuentas / alta: Crear cuenta no ofrece un onboarding completo | Asistente Cuenta -> identidad -> país/campaña -> administrador -> revisión. | Una cuenta nueva queda utilizable sin depender de inferencias del tenant del súper. |
| F63 | P2 | Identidad: Guardar identidad realiza dos operaciones y modifica varias plantillas | Operación transaccional o resultado por paso; permitir heredar identidad sin sobrescribir cada diseño y conservar snapshots ya emitidos. | El guardado informa el alcance y no deja institución guardada con diseños parcialmente actualizados. |
| F64 | P2 | Acceso / recuperación: Se informa envío de recuperación sin comprobar error | Unificar política y gestionar éxito/error/rate limit con mensaje que no revele si existe una cuenta; añadir confirmación y busy. | Un proveedor de correo fallido no se presenta como envío confirmado. No se enviaron correos durante esta auditoría. |
| F66 | P2 | Accesibilidad: Varias acciones dependen de iconos, ratón o placeholders | Nombres accesibles, foco gestionado, teclado, lectura de errores y contraste; revisar táctil y zoom. | Completar los flujos solo con teclado y lector de pantalla; probar móvil real y zoom 200%. No se afirma esa prueba realizada. |
| F67 | P2 | Navegación: Trece pestañas horizontales mezclan aprendizaje y administración (parcial: Campañas ya es segunda) | Navegación por tareas/perfil, menú lateral o grupos colapsables y contexto Cuenta/País/Campaña siempre visible. | Asesor encuentra su ruta en pocas acciones y formador/admin distingue aprender, crear, medir y administrar. |
| F68 | P2 | Preferencias / regionalización: La cuenta no define zona horaria ni experiencia regional completa | Definir zona horaria y lenguaje por cuenta, fechas límite con hora explícita y política de movimiento reducido común. | La misma fecha límite se presenta correctamente en Colombia y Perú; usuarios con movimiento reducido conservan toda la funcionalidad. |

## 3. Marcados "corregidos" que siguen pendientes de validación (17)

Tienen cambios de código/BD, pero no cuentan como verificados hasta completar QA integrada:

F01, F02, F05, F06, F07, F11, F12, F14, F18, F19, F20, F21, F37, F46, F52, F61, F65.

## 4. Comprobaciones pendientes

**Pruebas negativas ya realizadas** (fixtures sintéticos/rollback o cuenta demo): asesor de otra cuenta solo ve su campaña; se le niegan `save_campaign_route`, `update_campaign_general` e INSERT directo en etapas; pruebas SQL previas de aislamiento, delegación superior, create sin edit y protección de cursos con actividad.

**Pruebas positivas y de integración aún pendientes:**
- Guardado, publicación y conflicto de versión de rutas como administrador de QA.
- Escenario con dos cuentas y varias campañas para asesor, formador y superadmin.
- Validación en servidor y persistencia (lectura de vuelta) de cada guardado.
- Reconstrucción de migraciones desde cero en entorno desechable.
- Exámenes temporizados: reintentos, cortes de red y refresco.
- Requisitos de certificado en ambos órdenes (leer y luego aprobar / aprobar y luego leer).
- Privacidad de firmas en verificación pública y vistas de staff.
- Archivos y enlaces por formato (PDF, imagen, audio, video, enlace web, YouTube).
- Datos completos, paginación y exportación con volúmenes reales.
- Móvil, teclado y movimiento reducido.

## 5. Ampliaciones pendientes

Tarjetas y repaso real, cohortes, encuestas, banco de preguntas, auditoría administrativa, versiones de cursos y fuentes, seguimiento y estado de conversiones. No crear pestañas vacías para ellas.

**Referencias de aceptación de producto:**
- Formador y roles autorizados suben fuentes, generan borradores de guías, editan preguntas manualmente y asignan recursos dentro de su cuenta/campañas.
- Asesor y BO aprenden según su acceso.
- Permisos granulares delegables por el superadmin, por cuenta.

## 6. Backlog futuro por bloques (no ejecutado)

1. **Rutas de campaña:** N01, N02, N03 (y cierre de F12/F13).
2. **Permisos por cuenta:** F03, F04, F10.
3. **Guardados y asignaciones:** F08, F09, F38, F39, F40, F42, F43, F44, F56, F57, F58, F59.
4. **Evaluaciones y certificados:** F22, F23, F24, F25, F26, F27, F45, F47, F48, F49, F50, F51.
5. **Biblioteca y autoría:** F28, F29, F30, F31, F32, F33, F34, F35, F36, F41.
6. **Repaso y aprendizaje:** F15, F16, F17.
7. **UX, reportes y administración:** F53, F54, F55, F60, F62, F63, F64, F66, F67, F68.

Cada bloque mantiene además la validación pendiente de los 17 IDs de la sección 3 que le correspondan.

## Avance 2026-10-16 — Bloque 4 (migración 0023)
- F25: la publicación valida en servidor enunciados, opciones, clave de respuesta e índices; configuración de evaluación válida.
- F23: en evaluaciones temporizadas las preguntas solo se entregan con sesión iniciada y dentro del plazo.
- F50: certificados con estado vigente/revocado, motivo, responsable y fecha; revoke_certificate (sign_certificates, alcance, sin autorrevocación); caducidad opcional.
- F45: verificación pública muestra revocado/vencido y firmas de participante y responsable; el participante no puede abrir/descargar uno revocado.
- F51: gestión de certificados paginada (25) con filtros Sin mi firma / Vigentes / Revocados.
- Pendientes del bloque: F22 (modos práctica/examen), F24, F26, F27, F47, F48, F49; QA positiva con sesión admin.
- 2026-10-16 (cont.): F24 respuestas guardadas localmente por persona/curso/sesión; F26 envío automático único al vencer el tiempo; F48 campos no soportados se rechazan al guardar diseño y nunca se muestran con llaves.

## Matriz vigente — Bloque A: estabilidad del configurador de campañas (16 oct 2026)
| Problema | Estado | Archivos | Prueba | Limitación |
|---|---|---|---|---|
| Refetch sobrescribía la edición | Implementado sin verificar en UI | CampaignConfigurator.tsx | Revisión de código | Falta QA con sesión admin |
| Conflicto de concurrencia | Implementado sin verificar en UI | CampaignConfigurator.tsx, route-editor.ts | Test isRouteConflict; servidor ya rechaza versión vieja (0017) | Sin fusión de cambios: solo conservar o cargar versión actual |
| Reinicio al cambiar de campaña | Implementado | campanas.$slug.tsx (key) | Revisión | — |
| Cambios sin guardar (ruta y datos), cancelar, restablecer, aviso de salida | Implementado sin verificar en UI | CampaignConfigurator.tsx, route-editor.ts | Test stagesEqual | No se recupera tras recargar |
| try/catch/finally, doble envío, red | Implementado | CampaignConfigurator.tsx | Revisión | — |
| Estados cargando/error/vacío | Implementado | CampaignConfigurator.tsx | Revisión | "Sin acceso" lo resuelve la página de campaña |
| Orden accesible de cursos por etapa | Implementado | CampaignConfigurator.tsx, route-editor.ts | Test moveItem | — |
| Botón cerrar en español | Implementado | ui/dialog.tsx | — | — |
| Publicar obligatoria con cursos no publicados | Parcial (solo cliente) | CampaignConfigurator.tsx | — | Falta validación en servidor (siguiente bloque) |
| Prerrequisitos por URL/RPC directo a cursos | Pendiente | — | — | Siguiente bloque |

## Matriz vigente — Bloque B: prerrequisitos y publicación de rutas en servidor (16 oct 2026)
Política: un curso es libre si no aparece en ninguna ruta publicada de una campaña accesible para la persona. Si aparece, se abre cuando en al menos una de esas rutas todas las etapas obligatorias anteriores están cumplidas (cursos reutilizados: basta una ruta abierta). Quien edita el curso o hace seguimiento no queda bloqueado.
| Problema | Estado | Archivos/migración | Prueba | Limitación |
|---|---|---|---|---|
| Avance de lecciones saltando la ruta | Verificado en BD | 0024 (course_route_open, guard_route_sequence) | Fixture con rollback: bloqueado antes, permitido tras completar etapa 1 | — |
| Iniciar/enviar examen saltando la ruta | Verificado en BD (inicio); envío por mismo disparador | 0024 | Fixture: inicio de sesión bloqueado | Envío completo no probado con sesión real |
| Publicar etapa obligatoria con curso sin publicar/sin contenido/de otra campaña | Verificado en BD | 0024 (guard_route_publish) | Fixture: publicación rechazada | — |
| Aviso en la pantalla del curso | Implementado sin verificar en UI | aprendizaje.$courseId.tsx | Typecheck | La lectura de lecciones sigue visible (solo presentación); el avance se bloquea |

## Matriz vigente — Bloque C: práctica separada y revelado configurable (16 oct 2026)
| Problema | Estado | Archivos/migración | Prueba | Limitación |
|---|---|---|---|---|
| Revelado configurable (al aprobar o agotar / solo al aprobar / nunca) | Verificado en BD | 0025, 0026 (submit_quiz, save_course_full), creador.tsx | Fixture: intento fallido con intentos restantes no entrega claves; agotado sí (política por defecto) | UI del editor sin probar con sesión |
| Práctica sin intentos ni certificados | Verificado en BD | 0025 (practice_quiz), aprendizaje.$courseId.tsx | Fixture: práctica bloqueada antes del examen; después 0 intentos nuevos y 0 certificados; con "nunca" no entrega claves | Solo disponible tras terminar el examen formal (evita filtrar claves); práctica previa al examen queda para el repaso con tarjetas |
| Preguntas temporizadas visibles para practicar tras terminar | Implementado | 0026 (qq read + formal_quiz_finished) | Revisión | — |

## Matriz vigente — Bloque D: repaso con tarjetas (16 oct 2026)
| Problema | Estado | Archivos/migración | Prueba | Limitación |
|---|---|---|---|---|
| "Repasar con tarjetas" llevaba al listado | Implementado | inicio.tsx, repaso.tsx, AppShell.tsx (menú Repaso) | Typecheck | UI sin probar con sesión |
| Tarjetas: pregunta → revelar → explicación/fuente → dificultad → próximo repaso | Verificado en BD | 0027 (review_cards, review_log, review_deck, review_card) | Fixture: "No la sabía" = 10 min; "Bien" = 1 día | Programación SM-2 simplificada |
| Resumen pendientes/repasadas/difíciles | Verificado en BD | 0027 (review_summary) | Fixture: difíciles=1, repasadas=1 | — |
| Historial de errores y retomar | Verificado en BD | 0027 (review_mistakes, review_retake) | Fixture: aparece en historial y vuelve al mazo al retomar | Solo registra errores del repaso, no por pregunta del examen formal (no se guardan respuestas individuales) |
| No filtrar claves del examen formal | Verificado en BD | 0027 | Fixture: sin tarjetas ni calificación antes de terminar el examen | Cursos con política "Nunca" no generan tarjetas |

## Bloque E — Recuperación y envío seguro de exámenes (16 oct 2026)
| Problema | Estado | Archivos / migraciones | Prueba | Resultado | Limitación |
|---|---|---|---|---|---|
| Envío duplicado (doble clic, recarga, otra ventana, red caída) | Verificado en servidor | 0031 `submit_quiz_once` + `quiz_attempts.client_token/result`; aprendizaje.$courseId.tsx | Fixture con rollback: mismo token dos veces | 1 intento; el reenvío devuelve el resultado guardado (`replayed`) | UI no probada con sesión |
| Revelado tras primer fallo | Verificado | submit_quiz (sin cambios) | Fixture | Sin claves con intentos restantes | — |
| Envío tras aprobar | Verificado | submit_quiz | Fixture | Rechazado | — |
| Borrador pisado por estado vacío / mezcla de sesiones | Implementado sin verificar | aprendizaje.$courseId.tsx (`loadedKey`) | Typecheck | Se restaura antes de escribir; se guarda también al desmarcar todo | Falta QA en navegador |
| Autoenvío bloqueado si falla la red | Implementado sin verificar | aprendizaje.$courseId.tsx | Typecheck | Botón «Reintentar envío» y reintento al reconectar con el mismo token | Si la pestaña se cierra, el intento vencido se cierra al volver (servidor puntúa 0 si venció) |
| Reinicio al cambiar de curso | Implementado sin verificar | aprendizaje.$courseId.tsx | Typecheck | Se limpian resultado, sesión, práctica y referencias | — |
| Autor y nota por versión de documento | Implementado sin verificar | 0031 replace_document/restore_document_version; DocumentVersions.tsx | Typecheck | Versiones previas al cambio muestran «Sin registro» | — |
| Zona horaria de recordatorios por cuenta | Verificado (lógica) | 0031 `review_reminder_prefs.timezone` + validación; review-reminder.ts; ReminderSettings.tsx | Test unitario Bogotá | Correcto | UI no probada con sesión |

## QA con cuentas demo (16 oct 2026) — navegador, escritorio 1280 px
| Prueba | Resultado |
|---|---|
| 8 cuentas demo × 16 pantallas | Sin errores de página; las pantallas sin permiso redirigen a «Sin acceso» según rol |
| Aislamiento de cuentas (Andina) | Solo ve su campaña y su curso; /campanas/directv-co → «No tienes acceso» |
| Ruta DIRECTV publicada (asesor.uno) | Declaración aceptada v1, curso completado, avance 42 % |
| Ruta WOM en borrador (asesor.dos) | Ve aviso «ruta aún no publicada» y lista de cursos |
| Curso completo bo.peru (Movistar) | Lecciones leídas, respuestas restauradas tras recargar (4/4), doble clic → 1 intento, 100 %, certificado EA4A8C63B0 vigente con diseño congelado |
| Verificación pública | «Certificado emitido · firma del participante pendiente», sin descarga |
| Repaso | 3 tarjetas tras el examen; revelar → 4 grados → contadores actualizados |
| Pendiente | Móvil 360/768, teclado, movimiento reducido; firma y descarga (no se firmó); supervisor tiene pestañas de autoría por la plantilla global de permisos (decisión del propietario) |
