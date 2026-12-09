# Registro de implementación · 2026-10-15

Estados reales. "Pendiente" significa no implementado o no verificado.

| ID | Estado / evidencia |
|---|---|
| F01 | Corregido (código): updateUser/deleteUser exigen role_within sobre todos los roles del objetivo antes de usar el cliente privilegiado. users.functions.ts. Sin prueba con cuentas sintéticas. |
| F02 | Corregido: migración 0016 versiona funciones/triggers activos post-0014 (idempotente). Ensayo de reconstrucción desde cero: pendiente (sin entorno desechable). |
| F03 | Pendiente: no abordado en esta intervención. |
| F04 | Pendiente: no abordado en esta intervención. |
| F05 | Corregido: set_user_access (0016) y updateUser/deleteUser bloquean quitar/desactivar/eliminar al último super_admin. |
| F06 | Corregido (servidor): can_access_tenant/can_access_campaign exigen active salvo super_admin (0016). Consulta histórica de suspendidas: pendiente. |
| F07 | Corregido: se revocó INSERT de learning_events a clientes; XP solo desde submit_quiz. recordActivity ya no se usa. |
| F08 | Pendiente: no abordado en esta intervención. |
| F09 | Pendiente: no abordado en esta intervención. |
| F10 | Pendiente: no abordado en esta intervención. |
| F11 | Corregido: el centro de campaña calcula solo avance personal desde lesson_progress y quiz_attempts propios. |
| F12 | Corregido (servidor+UI): campaign_stages + campaign_stage_courses con vínculo explícito y orden; save_campaign_route valida que cada curso sea de la misma campaña/cuenta. Guardado positivo en pantalla: pendiente (sin sesión de administrador de QA). |
| F13 | Corregido parcial: tipos Cursos y Declaración (aceptación con versión/usuario/fecha vía accept_stage); etapas obligatorias bloquean las siguientes en la vista; publicar falla con etapa vacía. Encuestas: pendiente (no se anuncia). |
| F14 | Corregido: "Gestionar cursos de esta campaña" fija la campaña activa antes de abrir el creador. |
| F15 | Pendiente: no abordado en esta intervención. |
| F16 | Pendiente: no abordado en esta intervención. |
| F17 | Pendiente: no abordado en esta intervención. |
| F18 | Corregido: src/lib/progress.ts courseProgress usado por Inicio, Mi aprendizaje, Campaña, Dashboard y Reportes (vía personStats). |
| F19 | Corregido: personStats solo atribuye institucionales a personas del mismo tenant. |
| F20 | Corregido: vencidas deduplicadas por persona-curso, fecha más temprana, y curso completo (también sin quiz) no vence. |
| F21 | Corregido (servidor): submit_quiz solo emite certificado si no quedan lecciones; trigger issue_after_lessons lo emite al leer la última lección tras aprobar. |
| F22 | Corregido parcial (servidor): respuestas/explicaciones solo se devuelven al aprobar o agotar intentos. Modo práctica separado: pendiente. |
| F23 | Pendiente: no abordado en esta intervención. |
| F24 | Pendiente: no abordado en esta intervención. |
| F25 | Corregido parcial: submit_quiz falla explícitamente si una pregunta no tiene clave. Validación de publicación: pendiente. |
| F26 | Pendiente: no abordado en esta intervención. |
| F27 | Pendiente: no abordado en esta intervención. |
| F28 | Pendiente: no abordado en esta intervención. |
| F29 | Pendiente: no abordado en esta intervención. |
| F30 | Pendiente: no abordado en esta intervención. |
| F31 | Pendiente: no abordado en esta intervención. |
| F32 | Pendiente: no abordado en esta intervención. |
| F33 | Pendiente: no abordado en esta intervención. |
| F34 | Pendiente: no abordado en esta intervención. |
| F35 | Pendiente: no abordado en esta intervención. |
| F36 | Pendiente: no abordado en esta intervención. |
| F37 | Corregido: clone_course (0016) descarta adjuntos que no pertenecen a la cuenta/campaña destino. |
| F38 | Pendiente: no abordado en esta intervención. |
| F39 | Pendiente: no abordado en esta intervención. |
| F40 | Pendiente: no abordado en esta intervención. |
| F41 | Pendiente: no abordado en esta intervención. |
| F42 | Pendiente: no abordado en esta intervención. |
| F43 | Pendiente: no abordado en esta intervención. |
| F44 | Pendiente: no abordado en esta intervención. |
| F45 | Corregido parcial: la página pública ya no ofrece descarga y muestra "firma pendiente" si el participante no firmó. |
| F46 | Corregido: verify_certificate ya no devuelve imágenes de firma. |
| F47 | Pendiente: no abordado en esta intervención. |
| F48 | Pendiente: no abordado en esta intervención. |
| F49 | Pendiente: no abordado en esta intervención. |
| F50 | Pendiente: no abordado en esta intervención. |
| F51 | Pendiente: no abordado en esta intervención. |
| F52 | Corregido: csvCell neutraliza celdas que empiezan por = + - @. |
| F53 | Pendiente: no abordado en esta intervención. |
| F54 | Pendiente: no abordado en esta intervención. |
| F55 | Pendiente: no abordado en esta intervención. |
| F56 | Pendiente: no abordado en esta intervención. |
| F57 | Pendiente: no abordado en esta intervención. |
| F58 | Pendiente: no abordado en esta intervención. |
| F59 | Pendiente: no abordado en esta intervención. |
| F60 | Pendiente: no abordado en esta intervención. |
| F61 | Corregido: Configurar campaña > Datos generales (nombre por configuradores; país/estado solo súper; traslado de cuenta bloqueado con explicación) vía update_campaign_general. |
| F62 | Pendiente: no abordado en esta intervención. |
| F63 | Pendiente: no abordado en esta intervención. |
| F64 | Pendiente: no abordado en esta intervención. |
| F65 | Corregido: verificación distingue error de servicio (con Reintentar) de certificado inexistente. |
| F66 | Pendiente: no abordado en esta intervención. |
| F67 | Corregido parcial: Campañas es la segunda pestaña. Navegación lateral/grupos: pendiente. |
| F68 | Pendiente: no abordado en esta intervención. |

## Migraciones
- 0015_reconcile_live_security_and_suspension.sql: vacía (SELECT 1), aplicada por error de envío; inocua.
- 0016_reconcile_live_security_v2.sql: reconciliación + F05/F06/F07/F37.
- 0017_campaign_route_builder_and_quiz_rules.sql: rutas por campaña (etapas, vínculos, versión, borrador/publicación, archivo, declaraciones), permiso configure_campaign (solo super_admin/admin activado), reglas de certificado/revelado y verificación mínima.

## Pruebas 2026-10-16
- tsgo limpio; vitest 11/11.
- Cuenta sintética demo (asesor, otra cuenta): ve solo su campaña; save_campaign_route, update_campaign_general e INSERT directo en etapas denegados; no ve rutas.
- Pendiente: guardado/publicación positivo y conflicto de versión en pantalla con un administrador de QA (no hay sesión disponible).

## Matriz QA (U01..A01)
Todos pendientes: no se ejecutaron con cuentas sintéticas en esta intervención.

## Ampliaciones (práctica, rutas/cohortes, encuestas, banco de preguntas, auditoría, versiones, etc.)
Pendientes.
