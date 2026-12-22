import { NextRequest, NextResponse } from "next/server";
import { verifyAdminPassword } from "@/lib/auth";
import { retryFailedNotifications } from "@/lib/services/notifications";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!verifyAdminPassword(req)) {
    return NextResponse.json({ error: "Unauthorized: invalid admin password" }, { status: 401 });
  }

  try {
    const result = await retryFailedNotifications();
    return NextResponse.json(result);
  } catch (err) {
    console.error("POST /api/test-tools/retry-notifications error:", err);
    return NextResponse.json({ error: "Failed to retry failed notifications" }, { status: 500 });
  }
}
