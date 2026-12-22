import { NextRequest, NextResponse } from "next/server";
import { verifyAdminPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getCurrentIstMonth } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!verifyAdminPassword(req)) {
    return NextResponse.json({ error: "Unauthorized: invalid admin password" }, { status: 401 });
  }

  try {
    const currentMonth = getCurrentIstMonth();
    const [providers, pendingLeads, failedNotifications, recentPayments, recentWebhooks] =
      await Promise.all([
        prisma.provider.findMany({
          orderBy: { providerNumber: "asc" },
          include: { _count: { select: { assignments: true } } },
        }),
        prisma.lead.findMany({
          where: { status: "PENDING" },
          include: { service: true },
          orderBy: { createdAt: "desc" },
          take: 50,
        }),
        prisma.notification.findMany({
          where: { status: "FAILED" },
          include: {
            provider: { select: { name: true, providerNumber: true } },
            lead: { select: { customerName: true, mobile: true } },
          },
          orderBy: { createdAt: "desc" },
          take: 50,
        }),
        prisma.payment.findMany({
          orderBy: { createdAt: "desc" },
          take: 15,
          include: { provider: { select: { name: true, providerNumber: true } } },
        }),
        prisma.webhookEvent.findMany({
          orderBy: { createdAt: "desc" },
          take: 15,
        }),
      ]);

    return NextResponse.json(
      {
        providers: providers.map((p) => {
          const used = p.quotaMonth === currentMonth ? p.usedQuota : 0;
          return {
            id: p.id,
            providerNumber: p.providerNumber,
            name: p.name,
            isActive: p.isActive,
            subscriptionStatus: p.subscriptionStatus,
            monthlyQuota: p.monthlyQuota,
            usedQuota: used,
            remainingQuota: Math.max(0, p.monthlyQuota - used),
            totalAssignments: p._count.assignments,
          };
        }),
        pendingLeads: pendingLeads.map((l) => ({
          id: l.id,
          customerName: l.customerName,
          mobile: l.mobile,
          city: l.city,
          serviceCode: l.service.code,
          serviceName: l.service.name,
          pendingReason: l.pendingReason,
          createdAt: l.createdAt,
        })),
        failedNotifications: failedNotifications.map((n) => ({
          id: n.id,
          leadId: n.leadId,
          customerName: n.lead.customerName,
          providerName: n.provider.name,
          recipientEmail: n.recipientEmail,
          attempts: n.attempts,
          lastError: n.lastError,
          createdAt: n.createdAt,
        })),
        recentPayments,
        recentWebhooks,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("GET /api/test-tools/state error:", err);
    return NextResponse.json({ error: "Failed to load test-tools state" }, { status: 500 });
  }
}
