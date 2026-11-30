# Despliegue en Vercel

1. **Supabase:** crea el proyecto, aplica las migraciones con `scripts/apply-migrations.sh` (conexión directa, puerto 5432) y, en Authentication → URL Configuration, pon la URL de Vercel en Site URL y `https://TU-APP.vercel.app/**` en Redirect URLs.
2. **Vercel:** importa el repositorio de GitHub. Root Directory: `apps/web`, con «Include source files outside of the Root Directory» activado. Node 22.x.
3. **Variables de entorno:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SITE_URL`, opcional `APP_TIMEZONE` (por defecto America/La_Paz). `SUPABASE_SERVICE_ROLE_KEY` solo si hace falta y nunca con prefijo `NEXT_PUBLIC_`.
4. Deploy. Cambiar variables exige Redeploy.

## Error conocido: «do not have the required package(s) installed: typescript»
Vercel instala desde `apps/web` y no ve las devDependencies de la raíz. `typescript` y `@types/node` están ahora declarados también en `apps/web/package.json` (entrega 42).

## Error conocido: «Cannot find module 'vitest'» durante «Running TypeScript»
`next build` también revisa los tipos de `apps/web/test`. Vercel instalaba solo parte del monorepo. Entrega 43: `vitest` se declara en `apps/web/package.json` y `apps/web/vercel.json` fuerza la instalación desde la raíz (`cd ../.. && npm ci`).

## Rendimiento (entrega 46)
- Región: pon la Function Region de Vercel (Settings → Functions) en la misma región que tu Supabase (p. ej. Supabase `us-east-1` ↔ Vercel `iad1`; São Paulo ↔ `gru1`). Si no coinciden, cada consulta paga la distancia entre regiones.
- La sesión se lee de las claims del token (`lib/supabase/session.ts`) y no con `auth.getUser()`, que hace una llamada de red a Auth en cada pantalla. La pantalla del proyecto lanza sus consultas en paralelo (2 rondas).
