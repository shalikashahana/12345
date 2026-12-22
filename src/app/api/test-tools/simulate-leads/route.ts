import { NextRequest, NextResponse } from "next/server";
import { verifyAdminPassword } from "@/lib/auth";
import { SERVICE_CODES, ServiceCode, simulateLeadsSchema } from "@/lib/validation/schemas";
import { createAndDistributeLead } from "@/lib/services/allocation";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!verifyAdminPassword(req)) {
    return NextResponse.json({ error: "Unauthorized: invalid admin password" }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => null);
    const parsed = simulateLeadsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { count, serviceCode, simulateNotificationFailure } = parsed.data;
    const baseMobile = Math.floor(6000000000 + Math.random() * 3000000000);

    const tasks = Array.from({ length: count }, (_, idx) => {
      const chosenService: ServiceCode =
        serviceCode === "MIXED"
          ? SERVICE_CODES[idx % SERVICE_CODES.length]
          : serviceCode;
      const mobile = String(baseMobile + idx).slice(0, 10);
      return createAndDistributeLead({
        customerName: `LoadTest User ${idx + 1}`,
        mobile,
        city: ["Bengaluru", "Mumbai", "Delhi", "Hyderabad"][idx % 4],
        serviceCode: chosenService,
        description: `Simultaneous test lead #${idx + 1} for ${chosenService}`,
        simulateNotificationFailure,
      });
    });

    const settled = await Promise.allSettled(tasks);

    let assigned = 0;
    let pending = 0;
    let errors = 0;
    const details = settled.map((item, idx) => {
      if (item.status === "fulfilled") {
        if (item.value.status === "ASSIGNED") assigned++;
        else pending++;
        return {
          index: idx + 1,
          outcome: item.value.status,
          leadId: item.value.leadId,
          pendingReason: item.value.pendingReason,
          providers: item.value.assignedProviders.map((p) => p.name),
          notifications: item.value.notificationSummary,
        };
      }
      errors++;
      return {
        index: idx + 1,
        outcome: "ERROR",
        error: item.reason instanceof Error ? item.reason.message : "Unknown error",
      };
    });

    return NextResponse.json({
      requested: count,
      assigned,
      pending,
      errors,
      details,
    });
  } catch (err) {
    console.error("POST /api/test-tools/simulate-leads error:", err);
    return NextResponse.json({ error: "Failed to simulate leads" }, { status: 500 });
  }
}
