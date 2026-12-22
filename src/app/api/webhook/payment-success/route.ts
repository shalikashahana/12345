import { NextRequest, NextResponse } from "next/server";
import { processPaymentWebhook } from "@/lib/services/payments";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signature = req.headers.get("x-webhook-signature");

    const result = await processPaymentWebhook(rawBody, signature);
    return NextResponse.json(result.body, { status: result.httpStatus });
  } catch (err) {
    console.error("POST /api/webhook/payment-success error:", err);
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}
