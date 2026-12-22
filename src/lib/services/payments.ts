import crypto from "crypto";
import { PaymentStatus, Prisma, SubscriptionStatus, WebhookStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentIstMonth } from "@/lib/time";

export interface WebhookPayload {
  eventId: string;
  eventType: "payment_succeeded" | "payment_failed";
  paymentId: string;
  providerNumber?: number;
  amount?: number;
}

/**
 * Computes HMAC SHA-256 hex signature for a raw payload string.
 */
export function signWebhookPayload(rawBody: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
}

/**
 * Verifies HMAC SHA-256 signature using timingSafeEqual.
 */
export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string
): boolean {
  if (!signatureHeader || !secret) {
    return false;
  }
  const normalized = signatureHeader.startsWith("sha256=")
    ? signatureHeader.slice(7)
    : signatureHeader;

  const expectedHex = signWebhookPayload(rawBody, secret);
  const expectedBuf = Buffer.from(expectedHex, "utf8");
  const providedBuf = Buffer.from(normalized, "utf8");

  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

/**
 * Creates a PENDING payment record when a provider requests a subscription.
 */
export async function createPendingSubscriptionPayment(providerNumber: number, amount = 999) {
  const provider = await prisma.provider.findUnique({
    where: { providerNumber },
  });
  if (!provider) {
    throw new Error(`Provider ${providerNumber} not found`);
  }

  const externalRef = `pay_${providerNumber}_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  const payment = await prisma.payment.create({
    data: {
      providerId: provider.id,
      amount,
      currency: "INR",
      status: PaymentStatus.PENDING,
      externalRef,
    },
    include: { provider: true },
  });

  return payment;
}

/**
 * Processes a payment webhook idempotently inside a transaction.
 */
export async function processPaymentWebhook(
  rawBody: string,
  signatureHeader: string | null
): Promise<{
  httpStatus: number;
  body: Record<string, unknown>;
}> {
  const secret = process.env.WEBHOOK_SECRET;
  if (!secret) {
    return {
      httpStatus: 500,
      body: { error: "WEBHOOK_SECRET is not configured on the server" },
    };
  }

  const signatureValid = verifyWebhookSignature(rawBody, signatureHeader, secret);

  let parsed: WebhookPayload;
  try {
    parsed = JSON.parse(rawBody) as WebhookPayload;
  } catch {
    return { httpStatus: 400, body: { error: "Invalid JSON payload" } };
  }

  if (!parsed?.eventId || !parsed?.eventType || !parsed?.paymentId) {
    return {
      httpStatus: 400,
      body: { error: "Missing required webhook fields: eventId, eventType, paymentId" },
    };
  }

  if (!signatureValid) {
    // Log rejected attempt if eventId not already logged
    await prisma.webhookEvent
      .create({
        data: {
          eventId: `rej_${parsed.eventId}_${Date.now()}`,
          paymentId: null,
          eventType: parsed.eventType,
          status: WebhookStatus.REJECTED,
          signatureValid: false,
          payload: parsed as unknown as Prisma.InputJsonValue,
          errorMessage: "Invalid HMAC SHA-256 webhook signature",
        },
      })
      .catch(() => undefined);

    return {
      httpStatus: 401,
      body: { error: "Invalid webhook signature" },
    };
  }

  // Check duplicate eventId first
  const existingEvent = await prisma.webhookEvent.findUnique({
    where: { eventId: parsed.eventId },
  });
  if (existingEvent) {
    return {
      httpStatus: 200,
      body: {
        status: "duplicate_ignored",
        message: `Webhook event ${parsed.eventId} was already processed`,
        eventId: parsed.eventId,
      },
    };
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      // Lock payment row
      const payments = await tx.$queryRaw<
        { id: string; providerId: number; status: PaymentStatus }[]
      >`
        SELECT id, "providerId", status
        FROM "Payment"
        WHERE id = ${parsed.paymentId}
        FOR UPDATE
      `;
      const payment = payments[0];

      if (!payment) {
        await tx.webhookEvent.create({
          data: {
            eventId: parsed.eventId,
            paymentId: null,
            eventType: parsed.eventType,
            status: WebhookStatus.FAILED,
            signatureValid: true,
            payload: parsed as unknown as Prisma.InputJsonValue,
            errorMessage: `Payment ${parsed.paymentId} not found`,
          },
        });
        return {
          httpStatus: 404,
          body: { error: `Payment ${parsed.paymentId} not found` },
        };
      }

      if (parsed.eventType === "payment_failed") {
        if (payment.status === PaymentStatus.PENDING) {
          await tx.payment.update({
            where: { id: payment.id },
            data: { status: PaymentStatus.FAILED },
          });
        }
        await tx.webhookEvent.create({
          data: {
            eventId: parsed.eventId,
            paymentId: payment.id,
            eventType: parsed.eventType,
            status: WebhookStatus.PROCESSED,
            signatureValid: true,
            payload: parsed as unknown as Prisma.InputJsonValue,
          },
        });
        return {
          httpStatus: 200,
          body: {
            status: "payment_failed_recorded",
            paymentId: payment.id,
            eventId: parsed.eventId,
          },
        };
      }

      // payment_succeeded
      if (payment.status === PaymentStatus.SUCCEEDED) {
        // Already succeeded via a previous event — do NOT reset quota again
        await tx.webhookEvent.create({
          data: {
            eventId: parsed.eventId,
            paymentId: payment.id,
            eventType: parsed.eventType,
            status: WebhookStatus.IGNORED,
            signatureValid: true,
            payload: parsed as unknown as Prisma.InputJsonValue,
            errorMessage: "Payment already succeeded; quota not reset again",
          },
        });
        return {
          httpStatus: 200,
          body: {
            status: "already_succeeded_ignored",
            message: "Payment already succeeded; quota was not reset again",
            paymentId: payment.id,
            eventId: parsed.eventId,
          },
        };
      }

      const currentMonth = getCurrentIstMonth();
      await tx.payment.update({
        where: { id: payment.id },
        data: { status: PaymentStatus.SUCCEEDED },
      });

      const updatedProvider = await tx.provider.update({
        where: { id: payment.providerId },
        data: {
          subscriptionStatus: SubscriptionStatus.ACTIVE,
          isActive: true,
          usedQuota: 0,
          monthlyQuota: 10,
          quotaMonth: currentMonth,
        },
      });

      await tx.webhookEvent.create({
        data: {
          eventId: parsed.eventId,
          paymentId: payment.id,
          eventType: parsed.eventType,
          status: WebhookStatus.PROCESSED,
          signatureValid: true,
          payload: parsed as unknown as Prisma.InputJsonValue,
        },
      });

      return {
        httpStatus: 200,
        body: {
          status: "subscription_activated",
          paymentId: payment.id,
          eventId: parsed.eventId,
          providerNumber: updatedProvider.providerNumber,
          remainingQuota: updatedProvider.monthlyQuota - updatedProvider.usedQuota,
        },
      };
    });

    return result;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return {
        httpStatus: 200,
        body: {
          status: "duplicate_ignored",
          message: `Webhook event ${parsed.eventId} was already processed`,
          eventId: parsed.eventId,
        },
      };
    }
    throw err;
  }
}
