import { NextRequest, NextResponse } from "next/server";
import { verifyAdminPassword } from "@/lib/auth";
import { retryPendingAllocations } from "@/lib/services/allocation";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!verifyAdminPassword(req)) {
    return NextResponse.json({ error: "Unauthorized: invalid admin password" }, { status: 401 });
  }

  try {
    const result = await retryPendingAllocations();
    return NextResponse.json(result);
  } catch (err) {
    console.error("POST /api/test-tools/retry-allocations error:", err);
    return NextResponse.json({ error: "Failed to retry pending allocations" }, { status: 500 });
  }
}
