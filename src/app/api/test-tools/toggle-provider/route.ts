import { NextRequest, NextResponse } from "next/server";
import { verifyAdminPassword } from "@/lib/auth";
import { toggleProviderSchema } from "@/lib/validation/schemas";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!verifyAdminPassword(req)) {
    return NextResponse.json({ error: "Unauthorized: invalid admin password" }, { status: 401 });
  }

  try {
    const body = await req.json().catch(() => null);
    const parsed = toggleProviderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const updated = await prisma.provider.update({
      where: { providerNumber: parsed.data.providerNumber },
      data: { isActive: parsed.data.isActive },
    });

    return NextResponse.json({
      providerNumber: updated.providerNumber,
      name: updated.name,
      isActive: updated.isActive,
    });
  } catch (err) {
    console.error("POST /api/test-tools/toggle-provider error:", err);
    return NextResponse.json({ error: "Failed to update provider status" }, { status: 500 });
  }
}
