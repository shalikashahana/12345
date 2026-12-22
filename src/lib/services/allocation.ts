import { LeadStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentIstMonth } from "@/lib/time";
import { ServiceCode } from "@/lib/validation/schemas";
import { sendLeadNotifications } from "@/lib/services/notifications";

interface AllocationRule {
  mandatory: number[];
  rotatingPool: number[];
  rotatingCount: number;
}

export const ALLOCATION_RULES: Record<ServiceCode, AllocationRule> = {
  SERVICE_1: {
    mandatory: [1],
    rotatingPool: [2, 3, 4],
    rotatingCount: 2,
  },
  SERVICE_2: {
    mandatory: [5],
    rotatingPool: [6, 7, 8],
    rotatingCount: 2,
  },
  SERVICE_3: {
    mandatory: [1, 4],
    rotatingPool: [2, 3, 5, 6, 7, 8],
    rotatingCount: 1,
  },
};

export interface CreateLeadInput {
  customerName: string;
  mobile: string;
  city: string;
  serviceCode: ServiceCode;
  description: string;
  simulateNotificationFailure?: boolean;
}

export interface AllocationResult {
  leadId: string;
  status: LeadStatus;
  pendingReason: string | null;
  assignedProviders: { providerId: number; providerNumber: number; name: string; isMandatory: boolean }[];
  notificationSummary?: {
    sent: number;
    failed: number;
  };
}

export class DuplicateLeadError extends Error {
  constructor(message = "An enquiry for this mobile number and service already exists.") {
    super(message);
    this.name = "DuplicateLeadError";
  }
}

interface LockedProvider {
  id: number;
  providerNumber: number;
  name: string;
  email: string;
  isActive: boolean;
  monthlyQuota: number;
  usedQuota: number;
  quotaMonth: string;
}

/**
 * Selects rotating providers in persistent circular order starting after `lastProviderNumber`.
 */
export function selectRotatingProviders(
  pool: number[],
  lastProviderNumber: number,
  neededCount: number,
  providerMap: Map<number, LockedProvider>,
  alreadySelected: Set<number>
): LockedProvider[] {
  const lastIdx = pool.indexOf(lastProviderNumber);
  const startIdx = lastIdx === -1 ? 0 : (lastIdx + 1) % pool.length;

  const orderedPool: number[] = [];
  for (let i = 0; i < pool.length; i++) {
    orderedPool.push(pool[(startIdx + i) % pool.length]);
  }

  const chosen: LockedProvider[] = [];
  for (const num of orderedPool) {
    if (chosen.length >= neededCount) break;
    if (alreadySelected.has(num)) continue;
    const p = providerMap.get(num);
    if (!p) continue;
    if (!p.isActive || p.usedQuota >= p.monthlyQuota) continue;
    chosen.push(p);
  }

  return chosen;
}

async function allocateWithinTransaction(
  tx: Prisma.TransactionClient,
  serviceCode: ServiceCode,
  existingLeadId?: string,
  newLeadData?: Omit<CreateLeadInput, "simulateNotificationFailure" | "serviceCode">
): Promise<AllocationResult> {
  const rule = ALLOCATION_RULES[serviceCode];
  const currentMonth = getCurrentIstMonth();

  // 1. Lock Service row and RotationState row in fixed order
  const services = await tx.$queryRaw<{ id: number; code: string; name: string }[]>`
    SELECT id, code, name
    FROM "Service"
    WHERE code = ${serviceCode}
    FOR UPDATE
  `;
  const service = services[0];
  if (!service) {
    throw new Error(`Service ${serviceCode} not found in database`);
  }

  const rotationRows = await tx.$queryRaw<{ id: number; lastProviderNumber: number }[]>`
    SELECT id, "lastProviderNumber"
    FROM "RotationState"
    WHERE "serviceId" = ${service.id}
    FOR UPDATE
  `;
  let rotation = rotationRows[0];
  if (!rotation) {
    const created = await tx.rotationState.create({
      data: { serviceId: service.id, lastProviderNumber: 0 },
    });
    rotation = { id: created.id, lastProviderNumber: created.lastProviderNumber };
  }

  // 2. If creating a new lead, check duplicate before insert (DB unique constraint also enforces)
  if (!existingLeadId && newLeadData) {
    const dup = await tx.lead.findUnique({
      where: {
        mobile_serviceId: {
          mobile: newLeadData.mobile,
          serviceId: service.id,
        },
      },
      select: { id: true },
    });
    if (dup) {
      throw new DuplicateLeadError();
    }
  }

  // 3. Lock all candidate providers in ascending providerNumber order to prevent deadlocks
  const allCandidateNumbers = Array.from(
    new Set([...rule.mandatory, ...rule.rotatingPool])
  ).sort((a, b) => a - b);

  const lockedProviders = await tx.$queryRaw<LockedProvider[]>`
    SELECT id, "providerNumber", name, email, "isActive", "monthlyQuota", "usedQuota", "quotaMonth"
    FROM "Provider"
    WHERE "providerNumber" IN (${Prisma.join(allCandidateNumbers)})
    ORDER BY "providerNumber" ASC
    FOR UPDATE
  `;

  const providerMap = new Map<number, LockedProvider>();
  for (const p of lockedProviders) {
    if (p.quotaMonth !== currentMonth) {
      await tx.provider.update({
        where: { id: p.id },
        data: { usedQuota: 0, quotaMonth: currentMonth },
      });
      p.usedQuota = 0;
      p.quotaMonth = currentMonth;
    }
    providerMap.set(p.providerNumber, p);
  }

  // 4. Evaluate mandatory providers
  let failureReason: string | null = null;
  const selected: { provider: LockedProvider; isMandatory: boolean }[] = [];
  const selectedNumbers = new Set<number>();

  for (const mandatoryNum of rule.mandatory) {
    const p = providerMap.get(mandatoryNum);
    if (!p) {
      failureReason = `Mandatory Provider ${mandatoryNum} does not exist.`;
      break;
    }
    if (!p.isActive) {
      failureReason = `Mandatory ${p.name} is currently inactive.`;
      break;
    }
    if (p.usedQuota >= p.monthlyQuota) {
      failureReason = `Mandatory ${p.name} has exhausted monthly quota (${p.usedQuota}/${p.monthlyQuota}).`;
      break;
    }
    selected.push({ provider: p, isMandatory: true });
    selectedNumbers.add(p.providerNumber);
  }

  // 5. Evaluate rotating providers if mandatory passed
  let lastSelectedRotatingNumber = rotation.lastProviderNumber;
  if (!failureReason) {
    const rotatingChosen = selectRotatingProviders(
      rule.rotatingPool,
      rotation.lastProviderNumber,
      rule.rotatingCount,
      providerMap,
      selectedNumbers
    );

    if (rotatingChosen.length < rule.rotatingCount) {
      failureReason = `Insufficient eligible rotating providers for ${service.name}: needed ${rule.rotatingCount}, found ${rotatingChosen.length}.`;
    } else {
      for (const p of rotatingChosen) {
        selected.push({ provider: p, isMandatory: false });
        selectedNumbers.add(p.providerNumber);
        lastSelectedRotatingNumber = p.providerNumber;
      }
    }
  }

  // 6. Persist Lead + Assignments (or PENDING)
  if (failureReason || selected.length !== 3) {
    const reason = failureReason ?? "Unable to assign exactly 3 eligible providers.";
    if (existingLeadId) {
      await tx.lead.update({
        where: { id: existingLeadId },
        data: { status: LeadStatus.PENDING, pendingReason: reason },
      });
      return {
        leadId: existingLeadId,
        status: LeadStatus.PENDING,
        pendingReason: reason,
        assignedProviders: [],
      };
    }

    const lead = await tx.lead.create({
      data: {
        customerName: newLeadData!.customerName,
        mobile: newLeadData!.mobile,
        city: newLeadData!.city,
        serviceId: service.id,
        description: newLeadData!.description,
        status: LeadStatus.PENDING,
        pendingReason: reason,
      },
    });
    return {
      leadId: lead.id,
      status: LeadStatus.PENDING,
      pendingReason: reason,
      assignedProviders: [],
    };
  }

  // Success path: 3 providers selected
  let leadId: string;
  if (existingLeadId) {
    await tx.lead.update({
      where: { id: existingLeadId },
      data: { status: LeadStatus.ASSIGNED, pendingReason: null },
    });
    leadId = existingLeadId;
  } else {
    const lead = await tx.lead.create({
      data: {
        customerName: newLeadData!.customerName,
        mobile: newLeadData!.mobile,
        city: newLeadData!.city,
        serviceId: service.id,
        description: newLeadData!.description,
        status: LeadStatus.ASSIGNED,
        pendingReason: null,
      },
    });
    leadId = lead.id;
  }

  for (const item of selected) {
    await tx.assignment.create({
      data: {
        leadId,
        providerId: item.provider.id,
        isMandatory: item.isMandatory,
      },
    });
    await tx.provider.update({
      where: { id: item.provider.id },
      data: {
        usedQuota: { increment: 1 },
      },
    });
  }

  await tx.rotationState.update({
    where: { id: rotation.id },
    data: { lastProviderNumber: lastSelectedRotatingNumber },
  });

  return {
    leadId,
    status: LeadStatus.ASSIGNED,
    pendingReason: null,
    assignedProviders: selected.map((s) => ({
      providerId: s.provider.id,
      providerNumber: s.provider.providerNumber,
      name: s.provider.name,
      isMandatory: s.isMandatory,
    })),
  };
}

/**
 * Creates a lead and distributes it atomically within a single serialized/locked transaction.
 * Sends notifications after the transaction commits.
 */
export async function createAndDistributeLead(input: CreateLeadInput): Promise<AllocationResult> {
  let result: AllocationResult;
  try {
    result = await prisma.$transaction(
      async (tx) =>
        allocateWithinTransaction(tx, input.serviceCode, undefined, {
          customerName: input.customerName,
          mobile: input.mobile,
          city: input.city,
          description: input.description,
        }),
      {
        maxWait: 20000,
        timeout: 20000,
      }
    );
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new DuplicateLeadError();
    }
    throw err;
  }

  if (result.status === LeadStatus.ASSIGNED) {
    result.notificationSummary = await sendLeadNotifications(result.leadId, {
      simulateFailure: input.simulateNotificationFailure,
    });
  }

  return result;
}

/**
 * Retries all PENDING leads in chronological order.
 */
export async function retryPendingAllocations(): Promise<{
  attempted: number;
  assigned: number;
  stillPending: number;
  results: AllocationResult[];
}> {
  const pendingLeads = await prisma.lead.findMany({
    where: { status: LeadStatus.PENDING },
    include: { service: true },
    orderBy: { createdAt: "asc" },
  });

  const results: AllocationResult[] = [];
  let assigned = 0;
  let stillPending = 0;

  for (const lead of pendingLeads) {
    const res = await prisma.$transaction(
      async (tx) =>
        allocateWithinTransaction(tx, lead.service.code as ServiceCode, lead.id),
      {
        maxWait: 20000,
        timeout: 20000,
      }
    );

    if (res.status === LeadStatus.ASSIGNED) {
      assigned++;
      res.notificationSummary = await sendLeadNotifications(res.leadId);
    } else {
      stillPending++;
    }
    results.push(res);
  }

  return {
    attempted: pendingLeads.length,
    assigned,
    stillPending,
    results,
  };
}
