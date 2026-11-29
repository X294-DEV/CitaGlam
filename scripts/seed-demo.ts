/**
 * Datos de demostración: un negocio ficticio con sucursal, horario, servicios y su administrador.
 * Es idempotente: se puede ejecutar varias veces sin duplicar nada.
 *
 * Requisitos previos (una sola vez por base de datos):
 *   npx prisma migrate deploy --schema=libs/prisma/prisma/schema.prisma
 *   npx prisma db seed            # paquetes de suscripción y superadmin (necesita SEED_ADMIN_PASSWORD)
 *
 * Uso:
 *   DEMO_ADMIN_PASSWORD='...' npx tsx scripts/seed-demo.ts
 *
 * Variables:
 *   DATABASE_URL         base de datos destino (obligatoria)
 *   DEMO_ADMIN_PASSWORD  contraseña del administrador del negocio demo (obligatoria, sin valor por defecto)
 *   DEMO_ADMIN_EMAIL     opcional, por defecto demo@citaglam.test
 *   DEMO_SLUG            opcional, por defecto demo-glam (página pública /demo-glam)
 */
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

function required(name: string): string {
  const value = process.env[name];
  if (!value || !value.trim()) throw new Error(`Falta la variable de entorno ${name}.`);
  return value;
}

async function main() {
  required('DATABASE_URL');
  const password = required('DEMO_ADMIN_PASSWORD');
  const email = (process.env.DEMO_ADMIN_EMAIL || 'demo@citaglam.test').toLowerCase();
  const slug = (process.env.DEMO_SLUG || 'demo-glam').toLowerCase();

  const pkg = await prisma.subscriptionPackage.findFirst({ orderBy: { price: 'asc' } });
  if (!pkg) {
    throw new Error('No hay paquetes de suscripción. Ejecuta antes "npx prisma db seed".');
  }

  const tenant = await prisma.tenant.upsert({
    where: { slug },
    update: {},
    create: { slug, name: 'Demo Glam', packageId: pkg.id, isActive: true },
  });

  await prisma.tenantConfig.upsert({
    where: { tenantId: tenant.id },
    update: {},
    create: {
      tenantId: tenant.id,
      primaryColor: '#7A3B5C',
      secondaryColor: '#C89F83',
      welcomeMessage: 'Bienvenida a Demo Glam. Elige tu servicio y reserva en un minuto.',
    },
  });

  let branch = await prisma.branch.findFirst({ where: { tenantId: tenant.id, name: 'Centro' } });
  if (!branch) {
    branch = await prisma.branch.create({
      data: {
        tenantId: tenant.id,
        name: 'Centro',
        address: 'Av. Ejemplo 123, Ciudad de México',
        timezone: 'America/Mexico_City',
      },
    });
  }

  // Lunes a sábado de 10:00 a 18:00; domingo cerrado.
  for (let dayOfWeek = 0; dayOfWeek < 7; dayOfWeek++) {
    const isOpen = dayOfWeek !== 0;
    await prisma.businessSchedule.upsert({
      where: { dayOfWeek_branchId: { dayOfWeek, branchId: branch.id } },
      update: {},
      create: { branchId: branch.id, dayOfWeek, isOpen, openTime: '10:00', closeTime: '18:00' },
    });
  }

  const services = [
    { name: 'Corte de cabello', description: 'Corte y peinado.', durationMin: 30, price: 150 },
    { name: 'Peinado de evento', description: 'Peinado para ocasiones especiales.', durationMin: 60, price: 450 },
    { name: 'Color completo', description: 'Tinte completo con tratamiento.', durationMin: 90, price: 800 },
  ];
  for (const service of services) {
    const exists = await prisma.service.findFirst({ where: { tenantId: tenant.id, name: service.name } });
    if (!exists) await prisma.service.create({ data: { tenantId: tenant.id, ...service } });
  }

  const hash = await argon2.hash(password);
  await prisma.user.upsert({
    where: { email },
    update: { password: hash, isActive: true, tenantId: tenant.id, role: 'ADMIN' },
    create: {
      email,
      password: hash,
      firstName: 'Admin',
      lastName: 'Demo',
      role: 'ADMIN',
      isActive: true,
      tenantId: tenant.id,
    },
  });

  console.log(`Demo lista: /${slug} (negocio "${tenant.name}"), administrador ${email}.`);
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
