# Despliegue de la demo — Vercel, Neon y Railway

Guía para publicar CitaGlam como demo (issue #65). Todo lo marcado como **verificado** se probó en local con la imagen y la base reales; lo marcado como **por probar** necesita las cuentas de cada plataforma.

## Arquitectura

```
Cliente público (Next.js) ─┐
                           ├─> Backend NestJS ──> PostgreSQL (Neon)
Panel (Angular) ───────────┘        ▲
                                    │ pg-boss (cola en la misma base)
                              Worker NestJS ──> SMTP (correo)
```

| Pieza | Dónde | Cómo |
| --- | --- | --- |
| Cliente público | Vercel | Proyecto con raíz `apps/cgbg-client` |
| Panel | Vercel | Proyecto con raíz `apps/cgbg-admin` (`vercel.json` ya incluido) |
| Backend y worker | Railway | `docker/Dockerfile.prod`, dos servicios con la misma imagen |
| Base de datos | Neon | Dos URLs: agrupada y directa |
| Cola y token de pago | PostgreSQL | pg-boss y tabla `PaymentLink`. **No hay Redis ni RabbitMQ.** |

El backend no cabe en Vercel: es un servidor continuo y guarda comprobantes en disco.

## Cuentas necesarias

1. **Neon** (hecho en el proyecto de pruebas; para la demo conviene un proyecto nuevo).
2. **Vercel** (dos proyectos).
3. **Railway** (dos servicios: `backend` y `worker`). Prueba única de 5 USD sin tarjeta durante 30 días; después, plan Hobby de 5 USD al mes. Confirma las cifras en railway.com/pricing.
4. **Proveedor SMTP** para el correo del link de pago (Gmail con contraseña de aplicación, Resend, Brevo…).
5. **Cloudflare Turnstile** con las llaves reales y el dominio de la demo.

## Orden de trabajo (evita URLs circulares)

1. Crear la base en Neon y copiar las dos URLs.
2. Migrar y sembrar la base (sección siguiente).
3. Crear el servicio **backend** (aún sin conocer las URLs de Vercel, poner valores provisionales en `FRONTEND_URL` y `WEB_URL`).
4. Crear el proyecto de Vercel del **cliente** y el del **panel** con la URL pública del backend.
5. Volver al backend y poner las URLs reales de Vercel en `FRONTEND_URL` y `WEB_URL`; reiniciar.
6. Crear el servicio **worker**.
7. Configurar Turnstile y la prueba de punta a punta.

## 1. Base de datos en Neon

En **Connect** del proyecto copia dos cadenas, misma base y mismo rol:

- `DATABASE_URL`: la agrupada (host con `-pooler`).
- `DIRECT_URL`: la directa (host sin `-pooler`).

Ambas con `sslmode=require`. Verificado en un proyecto de pruebas (PostgreSQL 18): las 14 migraciones se aplican con `DIRECT_URL`; `btree_gist` y la restricción `appointment_no_overlap` quedan instaladas; el pooler acepta transacciones de Prisma sin `pgbouncer=true`; **pg-boss funciona a través del pooler** (arranca en menos de 2 s y el worker recibe los trabajos).

Migrar y sembrar, desde tu equipo con las URLs en un `.env.local` (git lo ignora):

```powershell
node --env-file=.env.local node_modules/prisma/build/index.js migrate deploy --schema=libs/prisma/prisma/schema.prisma
$env:SEED_ADMIN_PASSWORD = "<contraseña del superadmin>"
node --env-file=.env.local -r tsx/cjs libs/prisma/prisma/seed.ts
$env:DEMO_ADMIN_PASSWORD = "<contraseña del administrador demo>"
node --env-file=.env.local -r tsx/cjs scripts/seed-demo.ts
```

- `seed.ts` crea los paquetes y el superadmin `admin@cgbg.com`.
- `scripts/seed-demo.ts` crea el negocio ficticio `/demo-glam` (sucursal "Centro" en `America/Mexico_City`, lunes a sábado de 10:00 a 18:00, tres servicios) y el administrador `demo@citaglam.test`. Es idempotente y se niega a correr sin contraseña. **Verificado.**

El backend también aplica las migraciones pendientes al arrancar (ver más abajo), así que el primer paso solo es necesario para sembrar.

## 2. Backend y worker en Railway (imagen `docker/Dockerfile.prod`)

Una sola imagen; cada servicio cambia el comando. **Verificado en local:** la imagen compila, el backend migra solo y responde, el worker arranca y pg-boss crea sus colas. **Por probar:** el despliegue en Railway.

| Servicio | Comando de arranque |
| --- | --- |
| backend | Ninguno: usa el de la imagen (`prisma migrate deploy` y luego la API) |
| worker | `node apps/cgbg-worker/dist/apps/cgbg-worker/src/main.js` |

Pasos en Railway:

1. **New Project → Deploy from GitHub repo** y elige este repositorio. Crea el primer servicio (`backend`).
2. En el servicio, **Settings → Build**: Builder = *Dockerfile*. Si Railway no encuentra el archivo, agrega la variable `RAILWAY_DOCKERFILE_PATH=docker/Dockerfile.prod`. El `railway.json` de la raíz declara lo mismo como respaldo; si Railway lo ignora, la variable basta. Contexto: la raíz del repositorio (no cambies el *Root Directory*).
3. **Settings → Networking → Generate Domain**: obtienes una URL `https://….up.railway.app`. Esa es la URL pública del backend. Railway define `PORT` solo; el backend ya lo lee.
4. **Settings → Deploy → Healthcheck Path**: `/auth/config/public` (solo en el backend).
5. **Variables**: las de la tabla de abajo.
6. Duplica el servicio (o crea otro con el mismo repositorio) y llámalo `worker`. En **Settings → Deploy → Custom Start Command** pon el comando del worker. **Sin dominio público y sin healthcheck**: el worker no atiende HTTP.
7. Las variables son por servicio: copia las que apliquen al worker o usa referencias del tipo `${{backend.WEB_URL}}`.

Con un comando personalizado en una imagen Docker, Railway no expande variables de entorno; el del worker no las necesita.

Los scripts `start:prod` de los `package.json` de backend y worker apuntan a `dist/main`, que no existe; no los uses. La ruta correcta es la de la tabla.

### Variables de entorno

| Variable | Backend | Worker | Valor |
| --- | :---: | :---: | --- |
| `DATABASE_URL` | sí | sí | URL **agrupada** de Neon |
| `DIRECT_URL` | sí | — | URL **directa** de Neon (la usa `migrate deploy`) |
| `JWT_SECRET` | sí | — | Cadena larga y aleatoria, solo para esta demo |
| `FRONTEND_URL` | sí | — | URL del panel en Vercel, sin `/` final (CORS) |
| `WEB_URL` | sí | sí | URL del cliente público en Vercel, sin `/` final (CORS y link del correo) |
| `NODE_ENV` | `production` | `production` | La imagen ya lo fija |
| `EMAIL_API_PROVIDER`, `EMAIL_API_KEY`, `EMAIL_FROM` | opcional | sí | Correo por API HTTPS (`brevo` o `resend`). **Obligatorio en Railway**, que bloquea el SMTP. Ver sección 5 |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | opcional | opcional | Solo si la plataforma permite SMTP saliente (Railway no lo permite en prueba ni Hobby) |
| `API_URL` | opcional | — | URL pública del backend (para el logo en los correos) |
| `ADMIN_URL`, `SYSTEM_ADMIN_EMAIL`, `JWT_ACCESS_EXPIRATION`, `JWT_REFRESH_EXPIRATION` | opcional | — | Ver el código si se necesitan |

`WEB_URL`, `FRONTEND_URL`, `DATABASE_URL` y `JWT_SECRET` son obligatorias: sin ellas el servicio no arranca y dice cuál falta. No hay valores de respaldo para secretos.

## 3. Cliente público (Vercel)

- **Root Directory:** `apps/cgbg-client`. Deja activada la opción de incluir archivos fuera del directorio raíz (necesaria por `@cgbg/shared-types`, un paquete del monorepo).
- **Framework:** Next.js (se detecta solo). Comandos por defecto.
- **Variables:**
  - `NEXT_PUBLIC_API_URL` = URL pública del backend.
  - `API_INTERNAL_URL` = la misma URL pública (en Vercel no hay red interna con el backend).

**Cuidado:** si falta alguna de las dos, el cliente usa `localhost` o `cgbg-backend` sin avisar. Revisa las dos variables antes de desplegar.

## 4. Panel (Vercel)

- **Root Directory:** `apps/cgbg-admin`. `vercel.json` ya define el comando (`npm run build:prod`), la carpeta de salida (`dist/cgbg-admin/browser`) y la reescritura de SPA.
- **Variable:** `CGBG_API_URL` = URL pública del backend, con `https`. Si falta, la compilación falla a propósito: una demo publicada no debe apuntar a `localhost`.

## 5. Turnstile y correo

- **Turnstile:** con `NODE_ENV=production`, la reserva pública y el registro de negocios responden **503 si no hay llave secreta**. Como superadmin, guarda la clave del sitio y la clave secreta de Cloudflare (Turnstile) en la configuración de integraciones, y agrega el dominio del cliente y del panel en Cloudflare. Para pruebas existen llaves oficiales de Cloudflare (la que siempre pasa es `1x00000000000000000000AA` para el sitio).
- **Correo:** **Railway bloquea el SMTP saliente** (puertos 25, 465, 587 y 2525) en los planes de prueba y Hobby, así que el correo se envía por la API HTTPS de un proveedor (issue #89). Sin proveedor configurado, el correo del link de pago falla y pg-boss lo reintenta 3 veces; el cliente no recibiría el link. Prueba con una reserva real antes de la demo.
  - **Brevo** (`EMAIL_API_PROVIDER=brevo`): plan gratuito de 300 correos al día. Crea la clave en *SMTP & API → API Keys* y verifica el remitente en *Senders*. `EMAIL_FROM` debe ser un remitente verificado. Confirma en tu cuenta si acepta verificar una sola dirección sin dominio.
  - **Resend** (`EMAIL_API_PROVIDER=resend`): plan gratuito de 100 correos al día. Sin dominio verificado solo puede enviar al correo de tu propia cuenta, con `EMAIL_FROM=onboarding@resend.dev`; sirve para la demo si reservas con tu propio correo.
  - Variables en el servicio `worker`: `EMAIL_API_PROVIDER`, `EMAIL_API_KEY`, `EMAIL_FROM`. La clave se guarda solo en Railway, nunca en el repositorio.
  - El botón de correo de prueba del panel sigue usando SMTP.

## 6. Comprobación de punta a punta

1. `GET <backend>/auth/config/public` responde 200.
2. Entra al panel con el administrador demo y revisa el calendario.
3. En `<cliente>/demo-glam` reserva una cita (el captcha debe resolverse).
4. Llega el correo con el link, con la hora de la sucursal.
5. Sube un comprobante con el link; la cita pasa a "pendiente de aprobación".
6. Apruébala desde el panel.
7. Reutilizar el link da "no disponible o expiró".

## Límites conocidos

- **Comprobantes en disco temporal:** el contenedor pierde los archivos en cada reinicio. Para la demo basta; después conviene almacenamiento de objetos.
- **Primera reserva tras un arranque contra Neon:** puede dar 500 (issue #70, transacción que expira). Haz una reserva de calentamiento antes de la demo, o espera a que se corrija.
- **Crédito de Railway:** la prueba de 5 USD dura 30 días o hasta gastarse. Con backend y worker encendidos solo la semana de la entrega alcanza de sobra; si la demo debe seguir en línea después, hace falta el plan Hobby. Revisa el consumo en el panel de Railway.
- **Dominio:** no hace falta comprar uno. Vercel da `*.vercel.app` y Railway da `*.up.railway.app`. No verificado: si Cloudflare Turnstile acepta esos dominios para llaves reales; si no, para la demo se pueden usar las llaves de prueba oficiales de Cloudflare, que funcionan en cualquier dominio.
- **WhatsApp** no está incluido (issue #61, opcional).
- Las URLs de Neon muestran un aviso de `pg` sobre `sslmode=require`; es informativo. Con `sslmode=verify-full` desaparece.
