# Convertia · Campus Vivo (V1)

Plataforma corporativa multi-cuenta de aprendizaje, evaluación, repaso y certificación digital para los equipos y campañas de **Convertia**.

---

## Características principales

### Aprendizaje, rutas y campañas
- **Selector de campaña activa**: filtra cursos, recursos, métricas y reportes según la campaña seleccionada.
- **Rutas formativas por campaña**: organización versionada de etapas y cursos por campaña, con títulos y descripciones personalizables.
- **Catálogo de cursos y plantillas**: soporte para cursos publicados y plantillas reutilizables (`is_template`) clonables de forma transaccional.
- **Visor multimedia y documental**: lectura de documentos PDF, DOCX, enlaces y recursos embebidos.

### Evaluaciones y repaso
- **Evaluación formal y práctica separadas**: fases y borradores independientes para evitar envíos accidentales en modo práctica.
- **Calificación segura en servidor**: el puntaje, control de intentos y emisión de certificados se ejecutan exclusivamente en la base de datos (`submit_quiz`); las claves de respuesta permanecen aisladas en tablas de solo edición.
- **Módulo de repaso y recordatorios**: seguimiento de errores y tarjetas pendientes con filtros por estado y curso, además de recordatorios configurables dentro de la plataforma.

### Autoría de cursos con IA
- **Editor guiado por etapas**: configuración ordenada de información, recursos, evaluación, certificado, preguntas y asignación.
- **Asistente IA integrado**: generación de borradores de cursos, preguntas y textos de certificados a partir de contexto, documentos cargados (PDF/DOCX) o texto manual mediante salidas estructuradas (`ai` + `@ai-sdk/openai`).

### Certificaciones digitales y verificación
- **Diseñador visual de certificados**: plantillas editables con bloques estructurados en JSON, identidad institucional (logo, colores y tipografía) y motor SVG compartido para vista previa y exportación a PDF (`jsPDF`).
- **Instantánea inmutable al emitir**: al otorgar un certificado se congela el diseño y los datos del participante/curso para que ediciones futuras no alteren certificados ya emitidos.
- **Firmas digitales**: captura de firma del participante antes de descargar y co-firma de responsables con permiso `sign_certificates`.
- **Verificación pública**: validación de autenticidad mediante código único en `/verificar/:code`.

### Analítica, gobernanza y seguridad (Multi-tenant & RBAC)
- **Dashboard y reportes unificados**: métricas por persona, curso y campaña compartidas desde una única capa de consultas (`personStats`).
- **Aislamiento multi-cuenta (países/cuentas)**: separación por `tenant_id` reforzada con políticas RLS (Row Level Security) en PostgreSQL/Supabase.
- **Roles y permisos granulares**: permisos por pestaña (`tab_*`) y por acción (`manage_users`, `delete_users`, `sign_certificates`, etc.), con soporte para sobrescrituras por cuenta sobre la plantilla global.

---

## Stack tecnológico

| Capa | Tecnologías |
| :--- | :--- |
| **Framework & Routing** | TanStack Start, TanStack Router, TanStack Query, Nitro |
| **Frontend & UI** | React 19, TypeScript, Tailwind CSS v4, Radix UI, Lucide Icons, Recharts, Framer Motion |
| **Backend & Base de datos** | Supabase (Auth, PostgreSQL, RLS, Storage), Drizzle ORM & migraciones SQL |
| **Inteligencia Artificial** | Vercel AI SDK (`ai`, `@ai-sdk/openai`) |
| **Documentos & PDF** | `jspdf`, `pdfjs-dist`, `mammoth` |
| **Calidad & Testing** | Vitest, Testing Library, ESLint, Prettier |

---

## Estructura del proyecto

```text
├── docs/                      # Auditorías e informes técnicos
├── drizzle/
│   ├── migrations/            # Migraciones SQL incrementales de PostgreSQL/Supabase
│   └── schema.ts              # Esquema Drizzle
├── public/                    # Activos estáticos
├── scripts/
│   └── setup-selfhosted.mjs   # Bootstrap idempotente (migraciones, bucket y super_admin)
├── src/
│   ├── components/
│   │   ├── campus/            # Componentes de dominio (AppShell, CertificateCanvas, CourseAiWizard, SignaturePad, etc.)
│   │   └── ui/                # Primitivas de interfaz (Radix + Tailwind)
│   ├── hooks/                 # Hooks personalizados
│   ├── integrations/          # Clientes e integraciones externas (Supabase)
│   ├── lib/                   # Lógica compartida (campus.ts, certificates.ts, guard.ts, ai/, users.functions.ts, etc.)
│   ├── routes/
│   │   ├── _authenticated/    # Vistas protegidas (inicio, campanas, aprendizaje, repaso, creador, certificaciones, dashboard, reportes, usuarios, permisos, paises, etc.)
│   │   ├── auth.tsx           # Inicio de sesión
│   │   ├── reset-password.tsx # Recuperación de contraseña
│   │   └── verificar.$code.tsx# Verificación pública de certificados
│   └── test/                  # Pruebas unitarias y de integración (Vitest)
├── supabase/                  # Configuración local de Supabase
├── AGENTS.md                  # Reglas y convenciones de arquitectura del repositorio
└── vite.config.ts             # Configuración de Vite, TanStack Start y Nitro
```

---

## Requisitos previos

- **Node.js** 20 o superior
- **npm** (o **Bun**, opcional)
- Proyecto de **Supabase** (cloud o self-hosted) con Auth, PostgreSQL y Storage habilitados
- Clave de API de **OpenAI** (para las funciones de generación asistida por IA)

---

## Variables de entorno

Crea un archivo `.env` en la raíz del proyecto (este archivo está ignorado por Git y nunca debe subirse al repositorio):

```env
# Supabase (servidor y funciones privilegiadas)
SUPABASE_URL=https://tu-proyecto.supabase.co
SUPABASE_PUBLISHABLE_KEY=tu_anon_o_publishable_key
SUPABASE_SERVICE_ROLE_KEY=tu_service_role_key

# Supabase (cliente Vite)
VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=tu_anon_o_publishable_key

# Inteligencia Artificial
OPENAI_API_KEY=sk-...
OPENAI_MODEL=gpt-4.1-mini
```

Para inicializar un entorno self-hosted con `scripts/setup-selfhosted.mjs`, define además:

```env
DATABASE_URL=postgresql://usuario:clave@host:5432/postgres
SUPERADMIN_EMAIL=admin@tu-dominio.com
SUPERADMIN_PASSWORD=tu_password_seguro
SUPERADMIN_NAME="Super Administrador"
```

---

## Instalación y desarrollo local

1. **Clonar el repositorio**
   ```sh
   git clone https://github.com/proyectsconvert/canvas-convertia.git
   cd canvas-convertia
   ```

2. **Instalar dependencias**
   ```sh
   npm install
   ```

3. **Configurar variables de entorno**
   Crea tu archivo `.env` siguiendo la sección anterior.

4. **(Opcional) Inicializar base de datos, bucket y usuario administrador**
   ```sh
   node scripts/setup-selfhosted.mjs
   ```
   Este script aplica de forma idempotente las migraciones de `drizzle/migrations/`, crea el bucket privado `documents` en Supabase Storage y configura el usuario `super_admin`.

5. **Iniciar el servidor de desarrollo**
   ```sh
   npm run dev
   ```
   La aplicación quedará disponible en `http://localhost:8080`.

---

## Scripts disponibles

| Comando | Descripción |
| :--- | :--- |
| `npm run dev` | Inicia el servidor de desarrollo en `http://localhost:8080`. |
| `npm run build` | Genera la compilación de producción (TanStack Start + Nitro). |
| `npm run build:dev` | Genera la compilación en modo desarrollo. |
| `npm run preview` | Previsualiza la compilación de producción localmente. |
| `npm run lint` | Ejecuta ESLint sobre todo el proyecto. |
| `npm run format` | Formatea el código con Prettier. |
| `npm run test` | Ejecuta la suite de pruebas con Vitest (`vitest run`). |
| `npm run test:watch` | Ejecuta Vitest en modo observador. |

---

## Convenciones de arquitectura

- **Seguridad en base de datos primero**: las vistas autenticadas consultan datos con el cliente del navegador para que las políticas RLS decidan la visibilidad real.
- **Capa de datos centralizada**: las consultas compartidas viven en `src/lib/campus.ts` y propagan errores mediante `must()` hacia `RouteError`.
- **Navegación sin bloqueos de red**: el gate `_authenticated` valida sesión local sin bloquear `beforeLoad`; las rutas precargan consultas con `warm()`.
- **Operaciones administrativas controladas**: la creación y edición de cuentas de terceros pasa por funciones de servidor en `src/lib/users.functions.ts` con verificación previa de permisos.

Consulta [AGENTS.md](./AGENTS.md) para ver el listado completo de invariantes arquitectónicas.

---

## Versión

- **V1 (`v1.0.0`)**: versión inicial completa de **Convertia · Campus Vivo** lista para despliegue y evolución iterativa.
