import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { createAndDistributeLead, DuplicateLeadError } from "@/lib/services/allocation";
import {
  createPendingSubscriptionPayment,
  processPaymentWebhook,
  signWebhookPayload,
} from "@/lib/services/payments";

const hasDb = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);

describe.skipIf(!hasDb)("PostgreSQL Integration: Concurrency, Quota & Webhooks", () => {
  it("prevents duplicate (mobile, serviceId) and allows same mobile for different services", async () => {
    const mobile = `98${Math.floor(10000000 + Math.random() * 89999999)}`;
    const first = await createAndDistributeLead({
      customerName: "Test Dup",
      mobile,
      city: "Pune",
      serviceCode: "SERVICE_1",
      description: "First enquiry",
    });
    expect(first.leadId).toBeTruthy();

    await expect(
      createAndDistributeLead({
        customerName: "Test Dup",
        mobile,
        city: "Pune",
        serviceCode: "SERVICE_1",
        description: "Duplicate enquiry",
      })
    ).rejects.toThrow(DuplicateLeadError);

    const diffService = await createAndDistributeLead({
      customerName: "Test Dup",
      mobile,
      city: "Pune",
      serviceCode: "SERVICE_2",
      description: "Different service enquiry",
    });
    expect(diffService.leadId).toBeTruthy();
  });

  it("handles 20 simultaneous leads without exceeding quota of 10", async () => {
    const base = Math.floor(7000000000 + Math.random() * 1000000000);
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, (_, i) =>
        createAndDistributeLead({
          customerName: `Concurrent ${i}`,
          mobile: String(base + i).slice(0, 10),
          city: "Mumbai",
          serviceCode: "SERVICE_2",
          description: `Concurrent lead ${i}`,
        })
      )
    );

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    expect(fulfilled.length).toBe(20);

    const providers = await prisma.provider.findMany({
      where: { providerNumber: { in: [5, 6, 7, 8] } },
    });
    for (const p of providers) {
      expect(p.usedQuota).toBeGreaterThanOrEqual(0);
      expect(p.usedQuota).toBeLessThanOrEqual(10);
    }
  });

  it("processes payment webhook once and ignores duplicate webhook events", async () => {
    const secret = process.env.WEBHOOK_SECRET ?? "test-secret";
    const payment = await createPendingSubscriptionPayment(5, 999);
    const eventId = `evt_test_${Date.now()}`;
    const raw = JSON.stringify({
      eventId,
      eventType: "payment_succeeded",
      paymentId: payment.id,
      providerNumber: 5,
    });
    const sig = signWebhookPayload(raw, secret);

    const first = await processPaymentWebhook(raw, sig);
    expect(first.httpStatus).toBe(200);
    expect(first.body.status).toBe("subscription_activated");

    const second = await processPaymentWebhook(raw, sig);
    expect(second.httpStatus).toBe(200);
    expect(second.body.status).toBe("duplicate_ignored");
  });
});
