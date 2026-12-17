# CréditoPE Personal · Consolidador de Historial Crediticio Propio (Perú)

Plataforma web Full Stack en **Next.js (App Router)**, **TypeScript**, **React**, **Tailwind CSS**, **SQL directo (Turso / libSQL, sin Prisma)**, **Recharts**, **Zod**, **unpdf** y **Tesseract.js (OCR)** diseñada exclusivamente para que una persona en Perú importe y consolide sus propios reportes crediticios usando su **DNI**.

## Arquitectura Personal (sin APIs B2B ni scraping)

- **Sin dependencias B2B:** No solicita convenios, APIs empresariales ni credenciales privadas de SBS, Equifax/Infocorp, Sentinel, Experian, Xchange, CCL ni RENIEC.
- **Importación real de documentos propios:** Soporta **PDF** (extracción de texto con `unpdf`), **Imágenes PNG/JPG/WEBP** (OCR en español con `tesseract.js`), texto copiado y registro manual desde documentos físicos.
- **Fuentes soportadas:** Reporte de Deudas SBS, reportes propios de Equifax/Infocorp, Sentinel, estados de cuenta bancarios, reportes de préstamos/tarjetas y otros documentos financieros.
- **Integridad y privacidad (Ley N.° 29733):**
  - Valida que el DNI detectado en cada documento coincida con el titular.
  - Detecta documentos duplicados mediante huella `SHA-256`.
  - Cifra el DNI y textos extraídos con `AES-256-GCM` y utiliza índice `HMAC-SHA256`.
  - Nunca asume que una obligación está vigente o cancelada si el documento no lo demuestra (`NO_DETERMINADO`) ni inventa puntajes estimados.

## Uso local

1. Configura `.env.local` (basado en `.env.example`).
2. Aplica las migraciones SQL: `npm run db:migrate`.
3. Inicia la plataforma: `npm run dev` y abre `http://localhost:3000`.

## Comandos

- `npm run dev` — servidor de desarrollo.
- `npm run db:migrate` — aplica migraciones SQL (`db/migrations/*.sql`).
- `npm run typecheck` — verificación TypeScript.
- `npm test` — pruebas unitarias del motor de consolidación.
- `npm run lint` — ESLint.
- `npm run build` — compilación de producción.
