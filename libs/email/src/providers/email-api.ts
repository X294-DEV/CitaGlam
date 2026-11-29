/**
 * Envío de correo por API HTTPS (Brevo o Resend), para plataformas que bloquean el SMTP saliente
 * (por ejemplo Railway en los planes de prueba y Hobby).
 *
 * Se activa con EMAIL_API_PROVIDER=brevo|resend. Sin esa variable se usa SMTP como siempre.
 *   EMAIL_API_KEY   clave de la API del proveedor (obligatoria si hay proveedor)
 *   EMAIL_FROM      dirección del remitente (obligatoria; en Brevo debe estar verificada, en Resend
 *                   debe pertenecer a un dominio verificado, o ser onboarding@resend.dev para pruebas)
 */
export type EmailApiProvider = 'brevo' | 'resend';

export interface EmailApiConfig {
  provider: EmailApiProvider;
  apiKey: string;
  fromEmail: string;
}

export interface EmailApiMessage {
  fromName: string;
  to: string;
  subject: string;
  html: string;
}

type FetchLike = (url: string, init: any) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

/** Devuelve null si no hay API configurada; lanza si la configuración es incompleta o inválida. */
export function readEmailApiConfig(env: NodeJS.ProcessEnv = process.env): EmailApiConfig | null {
  const raw = (env.EMAIL_API_PROVIDER ?? '').trim().toLowerCase();
  if (!raw) return null;
  if (raw !== 'brevo' && raw !== 'resend') {
    throw new Error(`EMAIL_API_PROVIDER inválido: "${raw}" (usa "brevo" o "resend").`);
  }
  const apiKey = (env.EMAIL_API_KEY ?? '').trim();
  const fromEmail = (env.EMAIL_FROM ?? '').trim();
  if (!apiKey) throw new Error('Falta EMAIL_API_KEY para enviar correo por API.');
  if (!fromEmail) throw new Error('Falta EMAIL_FROM para enviar correo por API.');
  return { provider: raw, apiKey, fromEmail };
}

const TIMEOUT_MS = 15000;

export async function sendViaEmailApi(
  config: EmailApiConfig,
  message: EmailApiMessage,
  fetchImpl: FetchLike = fetch as unknown as FetchLike,
): Promise<void> {
  const request =
    config.provider === 'brevo'
      ? {
          url: 'https://api.brevo.com/v3/smtp/email',
          headers: { 'api-key': config.apiKey, 'content-type': 'application/json', accept: 'application/json' },
          body: {
            sender: { name: message.fromName, email: config.fromEmail },
            to: [{ email: message.to }],
            subject: message.subject,
            htmlContent: message.html,
          },
        }
      : {
          url: 'https://api.resend.com/emails',
          headers: { authorization: `Bearer ${config.apiKey}`, 'content-type': 'application/json' },
          body: {
            from: `${message.fromName} <${config.fromEmail}>`,
            to: [message.to],
            subject: message.subject,
            html: message.html,
          },
        };

  const response = await fetchImpl(request.url, {
    method: 'POST',
    headers: request.headers,
    body: JSON.stringify(request.body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    // Se incluye un fragmento de la respuesta del proveedor; nunca la clave ni el contenido del correo.
    const detail = (await response.text().catch(() => '')).slice(0, 200);
    throw new Error(`La API de correo (${config.provider}) respondió ${response.status}: ${detail}`);
  }
}
