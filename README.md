# CréditoPE · Sistema de Consulta y Análisis de Historial Crediticio – Perú

Plataforma web Full Stack construida exclusivamente con **Next.js (App Router)**, **TypeScript**, **React**, **Tailwind CSS**, **PostgreSQL (SQL directo con `pg`, sin Prisma)**, **Recharts** y **Zod**, para centralizar y analizar historiales crediticios por **DNI** en el Perú bajo estricto cumplimiento de la **Ley N.° 29733 (LPDP)**, la **Ley N.° 27489 (CEPIR)** y la **Resolución SBS N.° 11356-2008**.

## Principios de integración (Zero-Mock / Zero-Scraping)

- En el Perú **no existen APIs públicas abiertas** de historial crediticio por DNI.
- Ningún adaptador simula datos ni realiza scraping de portales privados ni evasión de CAPTCHA.
- Los adaptadores B2B (**SBS Finanzas Abiertas**, **Equifax/Infocorp**, **Sentinel/Experian**, **Xchange/CCL**, **RENIEC KYC**) se activan automáticamente al definir sus credenciales oficiales en `.env.local`; de lo contrario reportan explícitamente `NOT_CONFIGURED`.
- Como canal real inmediato autorizado por el titular, la plataforma permite cargar e ingestar el **PDF oficial del Reporte de Deudas descargado desde Servicios SBS en Línea** o un archivo **JSON estructurado** de reportes propios, procesándolos con el mismo **Motor de Consolidación Crediticia**.

## Configuración inicial

1. Copiar las variables de entorno:

```bash
cp .env.example .env.local
```

2. Configurar en `.env.local`:
   - `DATABASE_URL`: cadena de conexión a tu instancia PostgreSQL existente.
   - `DATA_ENCRYPTION_KEY`, `DNI_HMAC_SECRET`, `SESSION_SECRET`: claves aleatorias de 32 bytes (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).
   - Opcionalmente, credenciales B2B de proveedores autorizados.

3. Ejecutar las migraciones SQL en PostgreSQL:

```bash
npm run db:migrate
```

4. Iniciar en desarrollo:

```bash
npm run dev
```

Abre `http://localhost:3000`, ingresa directamente tu **DNI de 8 dígitos** (sin crear cuenta ni iniciar sesión), acepta la autorización Ley N.° 29733 y consulta o analiza tu reporte crediticio.

## Comandos disponibles

- `npm run dev` — servidor de desarrollo Next.js.
- `npm run db:migrate` — aplica migraciones SQL idempotentes (`db/migrations/*.sql`).
- `npm run typecheck` — verificación de tipos TypeScript.
- `npm run lint` — análisis estático ESLint.
- `npm test` — pruebas unitarias del motor de consolidación y validaciones DNI.
- `npm run build` — compilación de producción.

## Estructura del proyecto

- `db/migrations/` — esquema relacional PostgreSQL (usuarios, sesiones, titulares cifrados, consentimientos Ley 29733, consultas, snapshots, informes consolidados, obligaciones, historial de pagos, discrepancias, auditoría y rate limiting).
- `src/app/` — rutas App Router, Server Components, Server Actions (`src/app/actions/`) y Route Handlers (`src/app/api/`).
- `src/components/` — componentes visuales y gráficos Recharts.
- `src/lib/` — pool PostgreSQL (`pg`), cifrado AES-256-GCM / HMAC-SHA256, autenticación por sesiones en servidor, rate limiting y formateo.
- `src/services/` — adaptadores de proveedores (`providers/`), orquestador de consultas, parser de ingesta oficial y motor de consolidación crediticia.
- `src/repositories/` — consultas SQL directas parametrizadas.
- `src/schemas/` — validaciones Zod.
- `src/types/` — tipos e interfaces de dominio.
