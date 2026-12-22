import { NextRequest, NextResponse } from "next/server";
import { enquirySchema } from "@/lib/validation/schemas";
import { createAndDistributeLead, DuplicateLeadError } from "@/lib/services/allocation";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body) {
      return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
    }

    const parsed = enquirySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Validation failed",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const result = await createAndDistributeLead(parsed.data);

    return NextResponse.json(
      {
        message:
          result.status === "ASSIGNED"
            ? "Your enquiry has been submitted and assigned to 3 service providers."
            : "Your enquiry has been saved and is pending provider allocation.",
        leadId: result.leadId,
        status: result.status,
        pendingReason: result.pendingReason,
        assignedProviders: result.assignedProviders,
        notificationSummary: result.notificationSummary,
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof DuplicateLeadError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    console.error("POST /api/leads error:", err);
    return NextResponse.json(
      { error: "Unable to process your enquiry right now. Please try again." },
      { status: 500 }
    );
  }
}
