import { NextRequest, NextResponse } from "next/server";
import { subscribeSchema } from "@/lib/validation/schemas";
import { createPendingSubscriptionPayment } from "@/lib/services/payments";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    const parsed = subscribeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const payment = await createPendingSubscriptionPayment(
      parsed.data.providerNumber,
      parsed.data.amount ?? 999
    );

    return NextResponse.json(
      {
        message: "Pending subscription payment created. Waiting for payment webhook confirmation.",
        payment: {
          id: payment.id,
          externalRef: payment.externalRef,
          providerNumber: payment.provider.providerNumber,
          amount: payment.amount,
          currency: payment.currency,
          status: payment.status,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/subscribe error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create subscription payment" },
      { status: 500 }
    );
  }
}
