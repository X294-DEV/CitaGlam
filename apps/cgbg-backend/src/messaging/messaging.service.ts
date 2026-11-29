import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import PgBoss = require('pg-boss');
import { requireEnv } from '../config/required-env';

export interface AppointmentCreatedPayload {
  appointmentId: string;
  tenantId: string;
  customerId: string;
  dateTime: string;
  amount: string | number;
}

@Injectable()
export class MessagingService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MessagingService.name);
  private readonly boss = new PgBoss(requireEnv('DATABASE_URL'));
  private started = false;

  private static readonly appointmentCreatedQueue = 'appointment.created';

  async onModuleInit() {
    this.boss.on('error', (error) => {
      this.logger.error(`pg-boss error: ${error.message}`);
    });
    try {
      await this.boss.start();
      await this.boss.createQueue(MessagingService.appointmentCreatedQueue, {
        name: MessagingService.appointmentCreatedQueue,
        retryLimit: 3,
        retryDelay: 60,
        retryBackoff: true,
      });
      this.started = true;
    } catch (error) {
      this.logger.warn(`pg-boss unavailable; reservations will continue: ${(error as Error).message}`);
    }
  }

  async onModuleDestroy() {
    if (this.started) await this.boss.stop();
  }

  async emitAppointmentCreated(payload: AppointmentCreatedPayload): Promise<void> {
    try {
      if (!this.started) throw new Error('pg-boss is not started');
      await this.boss.send(MessagingService.appointmentCreatedQueue, payload, {
        singletonKey: payload.appointmentId,
      });
      this.logger.log(`appointment.created enqueued for ${payload.appointmentId}`);
    } catch (error) {
      this.logger.warn(`pg-boss unavailable; appointment event skipped: ${(error as Error).message}`);
    }
  }
}
