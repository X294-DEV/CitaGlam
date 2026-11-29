require('ts-node/register');
require('tsconfig-paths/register');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { AppService } = require('../src/app.service');

test('#58: un reintento crea otro enlace y no registra el token', async () => {
  const originalWebUrl = process.env.WEB_URL;
  process.env.WEB_URL = 'https://cliente.ejemplo';
  const sent = [];
  const tokens = ['primer-token-secreto', 'segundo-token-secreto'];
  const service = Object.create(AppService.prototype);
  service.logger = { log(message) { assert.ok(!message.includes('token-secreto')); } };
  service.prisma = {
    appointment: {
      findFirst: async () => ({
        customer: { firstName: 'Ana', email: 'ana@example.test' },
        tenant: { name: 'Salón ficticio' },
        service: { name: 'Corte' },
        branch: { timezone: 'America/Tijuana' },
        startTime: new Date('2026-12-01T18:00:00.000Z'),
      }),
    },
  };
  service.paymentLinks = {
    create: async () => ({ token: tokens.shift(), expiresAt: new Date('2026-12-01T19:00:00.000Z') }),
  };
  service.emailProvider = {
    sendEmail: async (options) => {
      sent.push(options);
      if (sent.length === 1) throw new Error('SMTP temporalmente no disponible');
    },
  };

  try {
    await assert.rejects(
      service.createPaymentLink({ appointmentId: 'appointment', tenantId: 'tenant' }),
      /SMTP temporalmente no disponible/,
    );
    await service.createPaymentLink({ appointmentId: 'appointment', tenantId: 'tenant' });
  } finally {
    process.env.WEB_URL = originalWebUrl;
  }

  assert.equal(sent.length, 2);
  assert.equal(sent[0].context.cta_url, 'https://cliente.ejemplo/upload-receipt/primer-token-secreto');
  assert.equal(sent[1].context.cta_url, 'https://cliente.ejemplo/upload-receipt/segundo-token-secreto');
  assert.equal(sent[0].throwOnError, true);
  assert.match(sent[1].context.appointment_time, /10:00/);
  assert.match(sent[1].context.link_expires_at, /11:00/);
});
