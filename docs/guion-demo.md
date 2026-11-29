# Guion de la demo y lista de comprobación (issue #62)

Entrega: **jueves 3 de diciembre de 2026**. Este documento sirve para ensayar y para presentar. Lo que dice "verificado" se probó en la demo desplegada; lo demás está marcado como no verificado.

## Direcciones y cuentas

| Qué | Dirección |
| --- | --- |
| Sitio público del negocio demo | https://citaglam-cliente.vercel.app/demo-glam |
| Panel (negocio y superadmin) | https://citaglam-panel.vercel.app/login |
| API (comprobación de salud) | https://citaglam-production.up.railway.app/auth/config/public |

| Rol | Correo | Contraseña |
| --- | --- | --- |
| Administrador del negocio demo | `demo@citaglam.test` | la de `DEMO_ADMIN_PASSWORD` (archivo local `.env.demo.local`) |
| Superadmin de CitaGlam | `admin@cgbg.com` | la de `SEED_ADMIN_PASSWORD` (archivo local `.env.demo.local`) |

Las contraseñas **no** se escriben en el repositorio. Ten a la mano tu `.env.demo.local` o apúntalas aparte.

**Datos del negocio demo:** "Demo Glam", sucursal "Centro" (hora de Ciudad de México), abierta de lunes a sábado de 10:00 a 18:00 (domingo cerrado). Servicios: Corte de cabello (30 min, $150), Peinado de evento (60 min, $450) y Color completo (90 min, $800).

## Antes de presentar (30 minutos antes)

1. **Despertar y comprobar los servicios.** Abre la dirección de salud de la API: debe responder JSON con `systemName`. Abre el sitio público y el panel.
2. **Revisar Railway.** Los servicios `backend` y `worker` deben estar *Active*. Revisa que quede crédito (panel de Railway → uso) y que el *Deploy Logs* del worker no muestre errores.
3. **Reserva de calentamiento.** Haz una reserva completa con tu correo de Resend (ver abajo) y bórrala después, o déjala como cita pendiente. Sirve para despertar la base de Neon, que se suspende sin uso, y para confirmar que el correo llega.
4. **Probar el correo.** El correo debe llegar en menos de un minuto. Revisa también **Spam**: el remitente es `onboarding@resend.dev`.
5. **Tener a la mano:** la bandeja del correo de Resend, una imagen PNG o JPG pequeña (el "comprobante") y las contraseñas.
6. **Navegador:** una ventana limpia, con el zoom al 100 % y sin extensiones que bloqueen contenido.

## Guion (unos 8 minutos)

### 1. Qué es CitaGlam (30 s)
SaaS de agenda para barberos, estilistas y maquillistas independientes. Cada negocio tiene su página pública y su panel. Hay un superadmin que administra los negocios y las suscripciones.

### 2. El cliente reserva (2 min)
1. Abre el sitio público del negocio demo.
2. Elige un servicio (por ejemplo **Corte de cabello**), la sucursal y una fecha a partir de mañana. Pulsa **Ver horarios**. Los horarios salen de la disponibilidad real y respetan la duración del servicio.
3. Elige un horario y llena nombre, apellido, **correo** y teléfono.
4. Acepta los términos, espera a que el captcha se resuelva y pulsa **Confirmar reserva**.
5. Muestra la confirmación: "Tu cita quedó pendiente de pago", la fecha y hora de la sucursal, el monto y el aviso del correo con vigencia de 60 minutos.

**Importante:** usa como correo el de tu cuenta de **Resend**. Sin dominio verificado, Resend solo puede entregar a esa dirección (ver "Límites").

### 3. El link de pago llega por correo (1 min)
1. Abre el correo "Confirma tu cita en Demo Glam". Muestra el servicio, la fecha y la hora de la sucursal, y la vigencia del link.
2. Pulsa **Subir comprobante** y sube la imagen.
3. Muestra el mensaje "Comprobante recibido. Tu cita queda pendiente de aprobación". Si reabres el mismo link, ya no sirve (se usa una sola vez).

### 4. El negocio aprueba (2 min)
1. Entra al panel como `demo@citaglam.test`.
2. En **Citas**, abre la cita nueva y pulsa **Ver comprobante**: se muestra en un diálogo dentro del panel, con opción de descargar.
3. Aprueba el pago. La cita pasa a *Autorizada*.
4. Abre el **Calendario**: la cita aparece con su inicio y fin en la hora de la sucursal.

### 5. Otras funciones del panel (1 min, opcional)
- **Clientes:** lista y alta de clientes (el teléfono es único por negocio). Verificado en local contra el backend real; **no verificado en la demo desplegada**.
- **Reprogramar:** desde el calendario o desde la lista; el horario actual de la cita aparece libre. Verificado en local; **no verificado en la demo desplegada**.
- **Servicios y Negocio:** gestión de servicios y horarios. **No verificado en la demo desplegada**; pruébalo en el ensayo antes de mostrarlo.

### 6. El superadmin (1 min, opcional)
Entra con `admin@cgbg.com`; debería abrir el panel de estadísticas del sistema. **No verificado en la demo desplegada**: pruébalo en el ensayo antes de incluirlo. Si funciona, menciona los paquetes de suscripción, las solicitudes de negocios y los pagos de suscripción.

## Qué se verificó (resultados de la prueba de punta a punta)

| Paso | Estado |
| --- | --- |
| Sitio público carga el negocio, sucursal y servicios desde la API | verificado |
| Horarios por duración del servicio y zona horaria de la sucursal | verificado |
| Reserva pública con captcha desde el navegador | verificado |
| Correo con el link de pago, enviado por la API de Resend a la primera | verificado |
| Subir el comprobante con el link (un solo uso) | verificado |
| Ver el comprobante y aprobar la cita en el panel | verificado |
| Reintento del correo con enlace nuevo si falla el envío | verificado en local con un servidor de correo simulado |
| La restricción contra citas encimadas en la base de Neon | verificado |
| Migraciones aplicadas en la base de Neon | verificado (14) |

## Límites conocidos (decirlos con honestidad si preguntan)

- **Correo solo al titular de Resend.** Sin un dominio propio verificado, Resend solo entrega al correo de la cuenta. Con otro correo, el envío falla y la cita se crea igual, pero el cliente no recibe el link.
- **Captcha de pruebas.** Usamos las llaves de prueba de Cloudflare: aparece el aviso "Solo para pruebas" y el captcha siempre aprueba.
- **Comprobantes en disco temporal.** Si Railway reinicia el backend, los comprobantes subidos se pierden. Para la demo basta; para producción haría falta almacenamiento de objetos.
- **Login con error.** Si se teclea mal la contraseña, el botón se queda en "Cargando…" y no muestra el mensaje (issue #88, de pareja 3). Recarga la página para reintentar.
- **WhatsApp** no está incluido (issue #61, opcional).
- **Primera reserva tras un reinicio.** En local contra Neon la primera reserva podía dar 500 (issue #70); no se observó en Railway, pero conviene la reserva de calentamiento.
- **Costos:** la prueba de Railway dura 30 días o hasta gastar 5 USD de crédito.

## Si algo falla en vivo

| Síntoma | Qué hacer |
| --- | --- |
| La página no carga datos o dice error de conexión | Abre la dirección de salud de la API. Si no responde, revisa Railway: servicio `backend`, *Deploy Logs* |
| La reserva da error | Reintenta con otro horario. Si dice "verificación de seguridad", recarga y espera a que el captcha termine |
| El correo no llega | Revisa **Spam** y la sección *Emails* del panel de Resend. Si no hay envío, revisa el log del `worker` en Railway. Los enlaces solo se guardan con hash y no se pueden recuperar. Plan B: usa la reserva del ensayo (ya con comprobante subido) para enseñar la aprobación en el panel, y explica que el correo no llegó |
| "Ver comprobante" no muestra nada | Recarga con `Ctrl+Shift+R` (puede ser la versión anterior en caché) |
| Login no responde tras un error | Recarga la página |
| Todo lo anterior falla | Ten una captura de pantalla o un video corto del flujo completo como respaldo |

## Después de la entrega: dar de baja todo

Este proyecto no se desplegará de forma permanente. Al terminar:

1. **Railway:** borra los servicios `backend` y `worker` y el proyecto.
2. **Vercel:** borra los proyectos `citaglam-cliente` y `citaglam-panel`. Borra también el repositorio privado `citaglam-cliente` que Vercel creó en GitHub (ya no se usa).
3. **Neon:** borra el proyecto (contiene los datos de la demo).
4. **Resend:** elimina la clave de API que creaste.
5. **Archivos locales:** borra `.env.demo.local`, `.env.railway.local`, `.env.worker.local` y `.env.local` (git los ignora, pero contienen secretos).
6. Si usaste una contraseña de aplicación de Google, revócala en tu cuenta.
