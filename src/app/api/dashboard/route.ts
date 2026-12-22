import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentIstMonth } from "@/lib/time";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const search = (searchParams.get("search") ?? "").trim();
    const serviceCode = (searchParams.get("serviceCode") ?? "ALL").trim();
    const page = Math.max(1, Number.parseInt(searchParams.get("page") ?? "1", 10) || 1);
    const pageSize = Math.min(
      20,
      Math.max(1, Number.parseInt(searchParams.get("pageSize") ?? "5", 10) || 5)
    );

    const currentMonth = getCurrentIstMonth();

    const providers = await prisma.provider.findMany({
      orderBy: { providerNumber: "asc" },
      include: {
        providerServices: {
          include: { service: true },
          orderBy: { service: { code: "asc" } },
        },
        _count: {
          select: { assignments: true },
        },
      },
    });

    const leadFilter: Prisma.LeadWhereInput = {};
    if (serviceCode && serviceCode !== "ALL") {
      leadFilter.service = { code: serviceCode };
    }
    if (search) {
      leadFilter.OR = [
        { customerName: { contains: search, mode: "insensitive" } },
        { mobile: { contains: search, mode: "insensitive" } },
        { city: { contains: search, mode: "insensitive" } },
        { description: { contains: search, mode: "insensitive" } },
      ];
    }

    const providerData = await Promise.all(
      providers.map(async (p) => {
        const whereAssignment: Prisma.AssignmentWhereInput = {
          providerId: p.id,
          ...(Object.keys(leadFilter).length > 0 ? { lead: leadFilter } : {}),
        };

        const [totalMatched, assignments] = await Promise.all([
          prisma.assignment.count({ where: whereAssignment }),
          prisma.assignment.findMany({
            where: whereAssignment,
            orderBy: { createdAt: "desc" },
            skip: (page - 1) * pageSize,
            take: pageSize,
            include: {
              lead: {
                include: { service: true },
              },
              notification: {
                select: { status: true, attempts: true, lastError: true },
              },
            },
          }),
        ]);

        const effectiveUsedQuota = p.quotaMonth === currentMonth ? p.usedQuota : 0;
        const remainingQuota = Math.max(0, p.monthlyQuota - effectiveUsedQuota);

        return {
          id: p.id,
          providerNumber: p.providerNumber,
          name: p.name,
          email: p.email,
          isActive: p.isActive,
          subscriptionStatus: p.subscriptionStatus,
          monthlyQuota: p.monthlyQuota,
          usedQuota: effectiveUsedQuota,
          remainingQuota,
          quotaMonth: currentMonth,
          servicesOffered: p.providerServices.map((ps) => ({
            code: ps.service.code,
            name: ps.service.name,
          })),
          totalLeadsReceived: p._count.assignments,
          pagination: {
            page,
            pageSize,
            totalMatched,
            totalPages: Math.max(1, Math.ceil(totalMatched / pageSize)),
          },
          leads: assignments.map((a) => ({
            assignmentId: a.id,
            leadId: a.lead.id,
            isMandatory: a.isMandatory,
            customerName: a.lead.customerName,
            mobile: a.lead.mobile,
            city: a.lead.city,
            serviceCode: a.lead.service.code,
            serviceName: a.lead.service.name,
            description: a.lead.description,
            receivedAt: a.createdAt,
            notificationStatus: a.notification?.status ?? "PENDING",
          })),
        };
      })
    );

    return NextResponse.json(
      {
        providers: providerData,
        timestamp: new Date().toISOString(),
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
        },
      }
    );
  } catch (err) {
    console.error("GET /api/dashboard error:", err);
    return NextResponse.json({ error: "Failed to load dashboard data" }, { status: 500 });
  }
}
