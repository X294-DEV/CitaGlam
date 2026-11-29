// #89: envío de correo por API HTTPS (Brevo o Resend) cuando el SMTP está bloqueado.
// node --test apps/cgbg-backend/test/email-api.security.cjs   (no necesita base de datos ni red)
require('ts-node/register');
require('tsconfig-paths/register');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readEmailApiConfig, sendViaEmailApi } = require('../../../libs/email/src/providers/email-api');
const { NodemailerProvider } = require('../../../libs/email/src/providers/nodemailer.provider');

const KEY = 'clave-secreta-de-prueba-123';
const msg = { fromName: 'CitaGlam', to: 'cliente@example.test', subject: 'Hola', html: '<p>cuerpo</p>' };
const okFetch = calls => async (url, init) => { calls.push({ url, init, body: JSON.parse(init.body) }); return { ok: true, status: 201, text: async () => '' }; };

test('configuración: sin proveedor no hay API; valores inválidos o incompletos fallan', () => {
  assert.equal(readEmailApiConfig({}), null);
  assert.equal(readEmailApiConfig({ EMAIL_API_PROVIDER: '  ' }), null);
  assert.throws(() => readEmailApiConfig({ EMAIL_API_PROVIDER: 'mailgun', EMAIL_API_KEY: KEY, EMAIL_FROM: 'a@b.c' }), /inválido/);
  assert.throws(() => readEmailApiConfig({ EMAIL_API_PROVIDER: 'brevo', EMAIL_FROM: 'a@b.c' }), /EMAIL_API_KEY/);
  assert.throws(() => readEmailApiConfig({ EMAIL_API_PROVIDER: 'resend', EMAIL_API_KEY: KEY }), /EMAIL_FROM/);
  assert.deepEqual(readEmailApiConfig({ EMAIL_API_PROVIDER: 'Brevo', EMAIL_API_KEY: KEY, EMAIL_FROM: 'a@b.c' }), { provider: 'brevo', apiKey: KEY, fromEmail: 'a@b.c' });
});

test('Brevo: URL, cabecera api-key y cuerpo; la clave no viaja en el cuerpo', async () => {
  const calls = [];
  await sendViaEmailApi({ provider: 'brevo', apiKey: KEY, fromEmail: 'remite@example.test' }, msg, okFetch(calls));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.brevo.com/v3/smtp/email');
  assert.equal(calls[0].init.headers['api-key'], KEY);
  assert.deepEqual(calls[0].body, { sender: { name: 'CitaGlam', email: 'remite@example.test' }, to: [{ email: 'cliente@example.test' }], subject: 'Hola', htmlContent: '<p>cuerpo</p>' });
  assert.ok(!calls[0].init.body.includes(KEY));
});

test('Resend: URL, Bearer y cuerpo', async () => {
  const calls = [];
  await sendViaEmailApi({ provider: 'resend', apiKey: KEY, fromEmail: 'onboarding@resend.dev' }, msg, okFetch(calls));
  assert.equal(calls[0].url, 'https://api.resend.com/emails');
  assert.equal(calls[0].init.headers.authorization, `Bearer ${KEY}`);
  assert.deepEqual(calls[0].body, { from: 'CitaGlam <onboarding@resend.dev>', to: ['cliente@example.test'], subject: 'Hola', html: '<p>cuerpo</p>' });
  assert.ok(!calls[0].init.body.includes(KEY));
});

test('un error de la API se propaga con el estado y sin filtrar la clave ni el correo', async () => {
  const bad = async () => ({ ok: false, status: 401, text: async () => '{"message":"Key is invalid"}' });
  await assert.rejects(sendViaEmailApi({ provider: 'brevo', apiKey: KEY, fromEmail: 'a@b.c' }, msg, bad), e => {
    assert.match(e.message, /brevo.*401/);
    assert.ok(!e.message.includes(KEY));
    assert.ok(!e.message.includes('cuerpo'));
    return true;
  });
});

test('NodemailerProvider: con EMAIL_API_PROVIDER envía el correo del link de pago por la API', async () => {
  const saved = { ...process.env };
  Object.assign(process.env, { EMAIL_API_PROVIDER: 'brevo', EMAIL_API_KEY: KEY, EMAIL_FROM: 'remite@example.test' });
  const realFetch = global.fetch;
  const calls = [];
  global.fetch = okFetch(calls);
  try {
    const prisma = { globalConfig: { findFirst: async () => null } };
    const provider = new NodemailerProvider(prisma);
    await provider.sendEmail({
      to: 'cliente@example.test', subject: 'Confirma tu cita', template: 'payment-link', throwOnError: true,
      context: { user_name: 'Ana', business_name: 'Demo Glam', service_name: 'Corte', appointment_date: 'miércoles', appointment_time: '10:00', link_expires_at: 'hoy', cta_text: 'Subir comprobante', cta_url: 'https://cliente.example/upload-receipt/TOKEN-DE-PRUEBA' },
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://api.brevo.com/v3/smtp/email');
    assert.equal(calls[0].body.to[0].email, 'cliente@example.test');
    assert.match(calls[0].body.htmlContent, /upload-receipt\/TOKEN-DE-PRUEBA/);
    assert.match(calls[0].body.htmlContent, /Subir comprobante/);
    assert.ok(!/\{\{[^}]*\}\}/.test(calls[0].body.htmlContent), 'sin placeholders sin reemplazar');
    // Un fallo de la API con throwOnError se propaga (pg-boss reintenta).
    global.fetch = async () => ({ ok: false, status: 500, text: async () => 'error' });
    await assert.rejects(provider.sendEmail({ to: 'cliente@example.test', subject: 's', template: 'payment-link', throwOnError: true, context: {} }), /500/);
  } finally {
    global.fetch = realFetch;
    for (const k of ['EMAIL_API_PROVIDER', 'EMAIL_API_KEY', 'EMAIL_FROM']) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
  }
});

test('NodemailerProvider: sin EMAIL_API_PROVIDER y sin SMTP sigue fallando como antes (throwOnError)', async () => {
  const saved = { ...process.env };
  for (const k of ['EMAIL_API_PROVIDER', 'EMAIL_API_KEY', 'EMAIL_FROM', 'SMTP_HOST', 'SMTP_USER', 'SMTP_PASS']) delete process.env[k];
  const realFetch = global.fetch;
  let used = false;
  global.fetch = async () => { used = true; return { ok: true, status: 200, text: async () => '' }; };
  try {
    const provider = new NodemailerProvider({ globalConfig: { findFirst: async () => null } });
    await assert.rejects(provider.sendEmail({ to: 'a@b.c', subject: 's', template: 'payment-link', throwOnError: true, context: {} }), /SMTP transporter is not configured/);
    assert.equal(used, false, 'no debe llamar a ninguna API');
  } finally { global.fetch = realFetch; Object.assign(process.env, saved); }
});
