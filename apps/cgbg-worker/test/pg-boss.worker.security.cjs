require('ts-node/register');
require('tsconfig-paths/register');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { AppService } = require('../src/app.service');

test('#57: el worker configura reintentos y limpieza programada con pg-boss', async () => {
  const calls = [];
  const boss = {
    on: (event) => calls.push(['on', event]),
    start: async () => calls.push(['start']),
    createQueue: async (name, options) => calls.push(['createQueue', name, options]),
    work: async (name) => calls.push(['work', name]),
    schedule: async (name, cron) => calls.push(['schedule', name, cron]),
  };
  const service = Object.create(AppService.prototype);
  service.boss = boss;
  service.logger = { error() {}, log() {} };
  service.prisma = { paymentLink: { findFirst: async () => ({ id: 'existing' }) } };
  service.paymentLinks = { create: async () => assert.fail('No debe crear otro enlace') };

  await service.onModuleInit();

  assert.deepEqual(calls, [
    ['on', 'error'],
    ['start'],
    ['createQueue', 'appointment.created', {
      name: 'appointment.created', retryLimit: 3, retryDelay: 60, retryBackoff: true,
    }],
    ['createQueue', 'appointments.cleanup-expired', {
      name: 'appointments.cleanup-expired', retryLimit: 3, retryDelay: 60, retryBackoff: true,
    }],
    ['work', 'appointment.created'],
    ['work', 'appointments.cleanup-expired'],
    ['schedule', 'appointments.cleanup-expired', '0 * * * *'],
  ]);

  await service.createPaymentLink({ appointmentId: 'appointment', tenantId: 'tenant' });
});
