require('ts-node/register');
require('tsconfig-paths/register');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ReceiptsService } = require('../src/receipts/receipts.service');

test('#41: validación de comprobante devuelve la zona sin datos personales', async () => {
  let query;
  const appointment = {
    id: 'appointment-id',
    startTime: new Date('2026-12-01T18:00:00.000Z'),
    status: 'PENDING_PAYMENT',
    tenant: { name: 'Negocio ficticio' },
    service: { name: 'Corte', price: 250 },
    branch: { name: 'Sucursal Pacífico', timezone: 'America/Tijuana' },
    payment: null,
  };
  const service = Object.create(ReceiptsService.prototype);
  service.prisma = {
    appointment: {
      findUnique: async value => {
        query = value;
        return appointment;
      },
    },
  };
  service.paymentLinks = { validate: async () => ({ appointmentId: appointment.id }) };

  const result = await service.validateToken('token-ficticio');

  assert.deepEqual(query, {
    where: { id: appointment.id },
    select: {
      id: true,
      startTime: true,
      status: true,
      tenant: { select: { name: true } },
      service: { select: { name: true, price: true } },
      branch: { select: { name: true, timezone: true } },
      payment: { select: { amount: true } },
    },
  });
  assert.deepEqual(result, {
    id: appointment.id,
    tenantName: 'Negocio ficticio',
    serviceName: 'Corte',
    branchName: 'Sucursal Pacífico',
    timezone: 'America/Tijuana',
    amount: 250,
    startTime: appointment.startTime,
    status: 'PENDING_PAYMENT',
  });
  assert.ok(!JSON.stringify(result).includes('email'));
  assert.ok(!JSON.stringify(result).includes('phone'));
});
