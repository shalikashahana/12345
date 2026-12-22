import { describe, expect, it } from "vitest";
import { enquirySchema } from "@/lib/validation/schemas";
import { ALLOCATION_RULES, selectRotatingProviders } from "@/lib/services/allocation";
import { signWebhookPayload, verifyWebhookSignature } from "@/lib/services/payments";

function makeProviderMap(overrides: Record<number, { isActive?: boolean; usedQuota?: number }> = {}) {
  const map = new Map<
    number,
    {
      id: number;
      providerNumber: number;
      name: string;
      email: string;
      isActive: boolean;
      monthlyQuota: number;
      usedQuota: number;
      quotaMonth: string;
    }
  >();
  for (let n = 1; n <= 8; n++) {
    map.set(n, {
      id: n,
      providerNumber: n,
      name: `Provider ${n}`,
      email: `provider${n}@prowider.test`,
      isActive: overrides[n]?.isActive ?? true,
      monthlyQuota: 10,
      usedQuota: overrides[n]?.usedQuota ?? 0,
      quotaMonth: "2026-12",
    });
  }
  return map;
}

describe("Validation: enquirySchema", () => {
  it("accepts a valid enquiry", () => {
    const res = enquirySchema.safeParse({
      customerName: "Aarav Sharma",
      mobile: "9999999999",
      city: "Bengaluru",
      serviceCode: "SERVICE_1",
      description: "Need plumbing repair for kitchen sink",
    });
    expect(res.success).toBe(true);
  });

  it("rejects invalid mobile number and missing service", () => {
    const res = enquirySchema.safeParse({
      customerName: "Aarav",
      mobile: "12345",
      city: "Delhi",
      serviceCode: "",
      description: "Test description",
    });
    expect(res.success).toBe(false);
  });
});

describe("Allocation Rules & Fair Rotation", () => {
  it("defines exact mandatory and rotating pools for all 3 services", () => {
    expect(ALLOCATION_RULES.SERVICE_1).toEqual({
      mandatory: [1],
      rotatingPool: [2, 3, 4],
      rotatingCount: 2,
    });
    expect(ALLOCATION_RULES.SERVICE_2).toEqual({
      mandatory: [5],
      rotatingPool: [6, 7, 8],
      rotatingCount: 2,
    });
    expect(ALLOCATION_RULES.SERVICE_3).toEqual({
      mandatory: [1, 4],
      rotatingPool: [2, 3, 5, 6, 7, 8],
      rotatingCount: 1,
    });
  });

  it("rotates fairly across Service 1 pool [2, 3, 4]", () => {
    const map = makeProviderMap();
    const first = selectRotatingProviders([2, 3, 4], 0, 2, map, new Set([1]));
    expect(first.map((p) => p.providerNumber)).toEqual([2, 3]);

    const second = selectRotatingProviders([2, 3, 4], 3, 2, map, new Set([1]));
    expect(second.map((p) => p.providerNumber)).toEqual([4, 2]);

    const third = selectRotatingProviders([2, 3, 4], 2, 2, map, new Set([1]));
    expect(third.map((p) => p.providerNumber)).toEqual([3, 4]);
  });

  it("skips inactive or quota-exhausted providers and returns fewer if insufficient", () => {
    const map = makeProviderMap({
      2: { isActive: false },
      3: { usedQuota: 10 },
    });
    const chosen = selectRotatingProviders([2, 3, 4], 0, 2, map, new Set([1]));
    expect(chosen.map((p) => p.providerNumber)).toEqual([4]);
  });
});

describe("Webhook Security (HMAC SHA-256 + timingSafeEqual)", () => {
  const secret = "super-secret-key";
  const payload = JSON.stringify({
    eventId: "evt_123",
    eventType: "payment_succeeded",
    paymentId: "pay_123",
  });

  it("accepts a valid HMAC SHA-256 signature", () => {
    const sig = signWebhookPayload(payload, secret);
    expect(verifyWebhookSignature(payload, sig, secret)).toBe(true);
    expect(verifyWebhookSignature(payload, `sha256=${sig}`, secret)).toBe(true);
  });

  it("rejects tampered payload or invalid signature", () => {
    const sig = signWebhookPayload(payload, secret);
    expect(verifyWebhookSignature(`${payload} `, sig, secret)).toBe(false);
    expect(verifyWebhookSignature(payload, "deadbeef", secret)).toBe(false);
    expect(verifyWebhookSignature(payload, null, secret)).toBe(false);
  });
});
