import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { verifyAdminPassword } from "@/lib/auth";
import { webhookActionSchema } from "@/lib/validation/schemas";
import {
  createPendingSubscriptionPayment,
  processPaymentWebhook,
  signWebhookPayload,
} from "@/lib/services/payments";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!verifyAdminPassword(req)) {
    return NextResponse.json({ error: "Unauthorized: invalid admin password" }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => null);
    const parsed = webhookActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const secret = process.env.WEBHOOK_SECRET;
    if (!secret) {
      return NextResponse.json({ error: "WEBHOOK_SECRET is not set" }, { status: 500 });
    }

    const { providerNumber, mode } = parsed.data;
    const paymentId =
      parsed.data.paymentId ??
      (await createPendingSubscriptionPayment(providerNumber, 999)).id;

    const eventId =
      parsed.data.eventId ?? `evt_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;

    const eventType = mode === "failed" ? "payment_failed" : "payment_succeeded";
    const rawPayload = JSON.stringify({
      eventId,
      eventType,
      paymentId,
      providerNumber,
    });

    if (mode === "invalid_signature") {
      const res = await processPaymentWebhook(rawPayload, "invalid_tampered_signature_0000");
      return NextResponse.json({
        mode,
        paymentId,
        eventId,
        webhookStatus: res.httpStatus,
        response: res.body,
      });
    }

    const signature = signWebhookPayload(rawPayload, secret);

    if (mode === "duplicate") {
      const first = await processPaymentWebhook(rawPayload, signature);
      const second = await processPaymentWebhook(rawPayload, signature);
      return NextResponse.json({
        mode,
        paymentId,
        eventId,
        firstCall: { status: first.httpStatus, body: first.body },
        secondCall: { status: second.httpStatus, body: second.body },
      });
    }

    const res = await processPaymentWebhook(rawPayload, signature);
    return NextResponse.json({
      mode,
      paymentId,
      eventId,
      webhookStatus: res.httpStatus,
      response: res.body,
    });
  } catch (err) {
    console.error("POST /api/test-tools/webhook error:", err);
    return NextResponse.json({ error: "Failed to simulate webhook" }, { status: 500 });
  }
}
