import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PaymentLinkService, PrismaService } from '@cgbg/prisma';
import { unlinkSync } from 'fs';
import { resolveStoredFile, saveUploadedFile, streamStoredFile } from './stored-files';

@Injectable()
export class ReceiptsService {
  constructor(
    private prisma: PrismaService,
    private paymentLinks: PaymentLinkService,
  ) {}

  async validateToken(token: string) {
    const { appointmentId } = await this.paymentLinks.validate(token);

    const appointment = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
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

    if (!appointment) {
      throw new NotFoundException('Cita no encontrada.');
    }

    return {
      id: appointment.id,
      tenantName: appointment.tenant.name,
      serviceName: appointment.service.name,
      branchName: appointment.branch.name,
      timezone: appointment.branch.timezone,
      amount: appointment.payment?.amount ?? appointment.service.price,
      startTime: appointment.startTime,
      status: appointment.status,
    };
  }

  async upload(token: string, file: Express.Multer.File) {
    // Valida el contenido real (JPG, PNG o PDF) y genera el nombre en el servidor.
    // Se guarda la ruta interna; el archivo solo se entrega por GET /receipts/:appointmentId/file.
    const receiptUrl = saveUploadedFile('receipts', 'receipt', file);
    let appointmentId: string;
    try {
      appointmentId = await this.prisma.$transaction(async (tx) => {
        const claimed = await this.paymentLinks.consume(token, tx);
        const appointment = await tx.appointment.findUnique({
          where: { id: claimed.appointmentId },
          select: { id: true, payment: { select: { id: true } } },
        });
        if (!appointment) throw new NotFoundException('Cita no encontrada.');
        await tx.appointment.update({
          where: { id: appointment.id },
          data: {
            status: 'WAITING_APPROVAL',
            payment: appointment.payment
              ? { update: { receiptUrl } }
              : { create: { amount: 0, method: 'TRANSFER', receiptUrl } },
          },
        });
        return appointment.id;
      });
    } catch (error) {
      const filePath = resolveStoredFile('receipts', receiptUrl);
      if (filePath) unlinkSync(filePath);
      throw error;
    }

    return {
      message: 'Comprobante recibido. Tu cita queda pendiente de aprobación.',
      appointmentId,
    };
  }

  /**
   * Comprobante de una cita para el panel. El tenant sale del JWT: si la cita es
   * de otro negocio responde 404, igual que si no existiera.
   */
  async getReceiptFile(appointmentId: string, tenantId: string) {
    const appointment = await this.prisma.appointment.findFirst({
      where: { id: appointmentId, tenantId },
      select: { id: true, payment: { select: { receiptUrl: true } } },
    });
    if (!appointment) throw new NotFoundException('Comprobante no encontrado.');

    const filePath = resolveStoredFile('receipts', appointment.payment?.receiptUrl);
    return streamStoredFile(filePath, `comprobante-${appointment.id}`);
  }
}
