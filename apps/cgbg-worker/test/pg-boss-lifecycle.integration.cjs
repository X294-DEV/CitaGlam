require('ts-node/register');
require('tsconfig-paths/register');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PrismaClient } = require('@prisma/client');
const { MessagingService } = require('../../cgbg-backend/src/messaging/messaging.service');
const { AppService } = require('../src/app.service');
const { PaymentLinkService } = require('../../../libs/prisma/src/payment-link.service');
const { withLocalApiDatabase } = require('../../cgbg-backend/test/local-api-fixture.cjs');

test('#57: backend y worker inician pg-boss contra PostgreSQL real', async () => {
  await withLocalApiDatabase(13057, async ({ migrate, url }) => {
    migrate(() => true);
    const originalDatabaseUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = url;
    const prisma = new PrismaClient({ datasources: { db: { url } } });
    const messaging = new MessagingService();
    const worker = new AppService(prisma, new PaymentLinkService(prisma));
    try {
      await messaging.onModuleInit();
      await worker.onModuleInit();
      assert.equal(await messaging.boss.isInstalled(), true);
      assert.equal(await worker.boss.isInstalled(), true);
    } finally {
      await worker.onModuleDestroy();
      await messaging.onModuleDestroy();
      await prisma.$disconnect();
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
  });
});
