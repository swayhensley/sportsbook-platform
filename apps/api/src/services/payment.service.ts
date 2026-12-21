import { prisma, PaymentTransaction } from "@repo/db";
import { MpesaService } from "./mpesa.service.js";

export class PaymentService {
  private mpesaService: MpesaService;

  constructor() {
    this.mpesaService = new MpesaService();
  }

  /**
   * Initiate M-Pesa STK Push deposit — delegates to MpesaService.
   * Returns the PaymentTransaction so the existing /payments/deposit route stays compatible.
   */
  async initiateDeposit(data: {
    userId: string;
    amount: number;
    phone: string;
    idempotencyKey: string;
  }): Promise<PaymentTransaction> {
    const { userId, amount, phone, idempotencyKey } = data;

    // Caller-supplied idempotency key — return existing record if present
    const existing = await prisma.paymentTransaction.findUnique({
      where: { idempotencyKey },
    });
    if (existing) return existing;

    const { transactionId } = await this.mpesaService.initiateDeposit(userId, amount, phone);

    // Attach the caller's idempotencyKey so future calls with the same key dedup correctly
    return prisma.paymentTransaction.update({
      where: { id: transactionId },
      data: { idempotencyKey },
    });
  }

  /**
   * Fetch payment transaction status
   */
  async getTransactionStatus(transactionId: string): Promise<PaymentTransaction | null> {
    return prisma.paymentTransaction.findUnique({
      where: { id: transactionId },
    });
  }
}
