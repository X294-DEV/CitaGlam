import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PaymentLinkService, PrismaService } from '@cgbg/prisma';
import PgBoss = require('pg-boss');
import { requireEnv } from './config/required-env';

interface AppointmentCreatedPayload {
  appointmentId: string;
  tenantId: string;
  customerId: string;
  dateTime: string;
  amount: string | number;
}

@Injectable()
export class AppService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AppService.name);
  private readonly boss = new PgBoss(requireEnv('DATABASE_URL'));
  private static readonly appointmentCreatedQueue = 'appointment.created';
  private static readonly cleanupQueue = 'appointments.cleanup-expired';

  constructor(
    private prisma: PrismaService,
    private paymentLinks: PaymentLinkService,
  ) {}

  async onModuleInit() {
    this.boss.on('error', (error) => {
      this.logger.error(`pg-boss error: ${error.message}`);
    });
    await this.boss.start();
    await this.boss.createQueue(AppService.appointmentCreatedQueue, {
      name: AppService.appointmentCreatedQueue,
      retryLimit: 3,
      retryDelay: 60,
      retryBackoff: true,
    });
    await this.boss.createQueue(AppService.cleanupQueue, {
      name: AppService.cleanupQueue,
      retryLimit: 3,
      retryDelay: 60,
      retryBackoff: true,
    });
    await this.boss.work<AppointmentCreatedPayload>(
      AppService.appointmentCreatedQueue,
      async (jobs) => {
        for (const job of jobs) await this.createPaymentLink(job.data);
      },
    );
    await this.boss.work(AppService.cleanupQueue, async () => {
      await this.cleanupExpiredAppointments();
    });
    await this.boss.schedule(AppService.cleanupQueue, '0 * * * *');
  }

  async onModuleDestroy() {
    await this.boss.stop();
  }

  getHello(): string {
    return 'CGBG worker running';
  }

  private async createPaymentLink(payload: AppointmentCreatedPayload) {
    const existing = await this.prisma.paymentLink.findFirst({
      where: {
        appointmentId: payload.appointmentId,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: { id: true },
    });
    if (existing) return;
    await this.paymentLinks.create(payload.appointmentId, payload.tenantId);
    this.logger.log(`Payment link issued for appointment ${payload.appointmentId}`);
  }

  private async cleanupExpiredAppointments() {
    const result = await this.prisma.appointment.updateMany({
      where: {
        status: 'PENDING_PAYMENT',
        paymentExpiry: { lt: new Date() },
      },
      data: { status: 'CANCELLED' },
    });

    if (result.count > 0) {
      this.logger.log(`${result.count} appointment(s) cancelled after payment expiry.`);
    }
  }
}
