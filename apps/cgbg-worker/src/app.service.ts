import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PaymentLinkService, PrismaService } from '@cgbg/prisma';
import { EmailProvider } from '@cgbg/email';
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
    @Inject('EmailProvider') private emailProvider: EmailProvider,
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
        for (const job of jobs) {
          try {
            await this.createPaymentLink(job.data);
          } catch (error) {
            this.logger.error(`Payment link email failed for appointment ${job.data.appointmentId}`);
            throw error;
          }
        }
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
    const appointment = await this.prisma.appointment.findFirst({
      where: { id: payload.appointmentId, tenantId: payload.tenantId },
      select: {
        customer: { select: { firstName: true, email: true } },
        tenant: { select: { name: true } },
        service: { select: { name: true } },
        branch: { select: { timezone: true } },
        startTime: true,
      },
    });
    if (!appointment) throw new Error('Appointment not found for payment link email.');

    // Cada reintento genera un token nuevo. Solo vive en memoria para el envío.
    const { token, expiresAt } = await this.paymentLinks.create(payload.appointmentId, payload.tenantId);
    const timezone = appointment.branch.timezone;
    const paymentLink = `${requireEnv('WEB_URL').replace(/\/$/, '')}/upload-receipt/${token}`;
    const format = (value: Date, options: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat('es-MX', { timeZone: timezone, ...options }).format(value);

    await this.emailProvider.sendEmail({
      to: appointment.customer.email,
      subject: `Confirma tu cita en ${appointment.tenant.name}`,
      template: 'payment-link',
      throwOnError: true,
      context: {
        user_name: appointment.customer.firstName,
        business_name: appointment.tenant.name,
        service_name: appointment.service.name,
        appointment_date: format(appointment.startTime, { dateStyle: 'full' }),
        appointment_time: format(appointment.startTime, { timeStyle: 'short', hour12: false }),
        link_expires_at: format(expiresAt, { dateStyle: 'full', timeStyle: 'short', hour12: false }),
        cta_text: 'Subir comprobante',
        cta_url: paymentLink,
      },
    });
    this.logger.log(`Payment link email sent for appointment ${payload.appointmentId}`);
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
