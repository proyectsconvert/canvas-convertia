# Roadmap
- [x] Ordered course editor: information/resources, assessment/certificate settings, questions, review/assignment
- [x] Guided AI creation: context, sources/upload/manual text, generation, editable draft and extra questions
- [x] Countries/accounts module with editable system name and tagline
- [x] Global institution identity (logo/colors/fonts) and editable AI certificate composition
- [x] Campaign-wide filtering and database isolation audit/fixes
- [x] Verify authenticated authoring, extra questions, identity save/read-back, AI certificate save, campaign filter and seven automated tests
- [x] Five editable certificate templates and visual design editor
- [x] Course certificate selection and detailed awarded certificates with PDF
- [x] Certification permissions and end-to-end checks
- [x] 11 tabs in agreed order, real data only (no hardcoded content)
- [x] 2 demo courses
- [x] End-to-end flow test in the app (upload → create → publish → assign → learn → quiz → certificate → dashboard)
- [x] Remove duplicated logic; everything serves the LMS purpose
- [x] Super admin can delete users; deletion is a permission assignable to other roles
- [x] Custom roles with module (tab) + action permissions; direct links blocked without permission
- [x] Quiz: once passed it can't be retaken; when attempts run out the start button disappears
- [x] Reorder tabs logically (Usuarios next to Permisos por rol, etc.)
- [x] Campaign page explains its purpose and links to where content/campaign data is edited
- [x] Real brand identity applied (logo, colors, editorial font) and sample certificate rendered
- [x] Test account (Cuenta Demo Andina / Ecuador / Demo Andina Ecuador) with isolated login verified
- [x] AI writes certificate texts from the selected template
- [x] Digital signature (participant before download; trainer/coordinator/manager co-sign), save and send
- [x] Course templates with fixed lessons/videos/questions, editable and publishable

## Auditoría de seguridad y evaluación (2026-10-15)
- [ ] Aislar resources/resource_assignments y storage por cuenta/campaña
- [ ] Permisos por cuenta (globales solo super_admin), sin autoescalamiento
- [ ] Separar crear/editar/eliminar; set_user_access limitado a poderes del actor
- [ ] Revocación inmediata en servidor y refresco de UI
- [ ] Evaluación formal/práctica, revelado de respuestas, lecciones obligatorias
- [ ] Reproductor: lección activa, anterior/siguiente, repaso de errores
- [ ] Límites explícitos en extracción de documentos
- [ ] Campañas como segunda pestaña
- [ ] Validación de rutas y pruebas de aislamiento con rollback
- [x] Borradores IA sin quedar a medias; aviso de cambios sin guardar; cuenta obligatoria al crear usuario

## En curso
- [x] Biblioteca: hooks Documentos, filtros, uso en cursos, protección, validación servidor, enlaces web
- [x] Repaso: filtros por estado y curso
- [x] Repaso: errores de examen al historial (sin revelar con intentos restantes)
- [x] Recordatorio en la plataforma de tarjetas pendientes

## Verificación integral de cuentas demo (2026-10-17)
- [ ] Recorrer todas las pantallas con las ocho cuentas demo y registrar controles disponibles/denegados
- [ ] Probar acciones de lectura, navegación, filtros, exportación y cambios reversibles con datos demo
- [ ] Corregir fallos reproducidos y ejecutar pruebas de regresión
- [ ] Consolidar resultados y límites: sin correos, cambios de credenciales, firmas ni publicación
