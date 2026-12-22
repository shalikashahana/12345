import { PrismaClient, SubscriptionStatus } from "@prisma/client";
import { getCurrentIstMonth } from "../src/lib/time";

const prisma = new PrismaClient();

const SERVICES = [
  {
    code: "SERVICE_1",
    name: "Service 1",
    description: "Home Plumbing & Water Systems",
  },
  {
    code: "SERVICE_2",
    name: "Service 2",
    description: "Electrical & Power Backup Solutions",
  },
  {
    code: "SERVICE_3",
    name: "Service 3",
    description: "AC, HVAC & Appliance Maintenance",
  },
] as const;

const PROVIDERS = [
  { number: 1, services: ["SERVICE_1", "SERVICE_3"] },
  { number: 2, services: ["SERVICE_1", "SERVICE_3"] },
  { number: 3, services: ["SERVICE_1", "SERVICE_3"] },
  { number: 4, services: ["SERVICE_1", "SERVICE_3"] },
  { number: 5, services: ["SERVICE_2", "SERVICE_3"] },
  { number: 6, services: ["SERVICE_2", "SERVICE_3"] },
  { number: 7, services: ["SERVICE_2", "SERVICE_3"] },
  { number: 8, services: ["SERVICE_2", "SERVICE_3"] },
] as const;

async function main() {
  const currentMonth = getCurrentIstMonth();

  const serviceByCode = new Map<string, number>();

  for (const s of SERVICES) {
    const service = await prisma.service.upsert({
      where: { code: s.code },
      update: { name: s.name, description: s.description },
      create: {
        code: s.code,
        name: s.name,
        description: s.description,
      },
    });
    serviceByCode.set(s.code, service.id);

    await prisma.rotationState.upsert({
      where: { serviceId: service.id },
      update: {},
      create: {
        serviceId: service.id,
        lastProviderNumber: 0,
      },
    });
  }

  for (const p of PROVIDERS) {
    const code = `PROVIDER_${p.number}`;
    const provider = await prisma.provider.upsert({
      where: { code },
      update: {
        providerNumber: p.number,
        name: `Provider ${p.number}`,
        email: `provider${p.number}@prowider.test`,
      },
      create: {
        code,
        providerNumber: p.number,
        name: `Provider ${p.number}`,
        email: `provider${p.number}@prowider.test`,
        isActive: true,
        monthlyQuota: 10,
        usedQuota: 0,
        quotaMonth: currentMonth,
        subscriptionStatus: SubscriptionStatus.ACTIVE,
      },
    });

    for (const sCode of p.services) {
      const serviceId = serviceByCode.get(sCode);
      if (!serviceId) {
        throw new Error(`Missing service ${sCode}`);
      }
      await prisma.providerService.upsert({
        where: {
          providerId_serviceId: {
            providerId: provider.id,
            serviceId,
          },
        },
        update: {},
        create: {
          providerId: provider.id,
          serviceId,
        },
      });
    }
  }

  console.log("Seed completed: 3 services, 8 providers, rotation states.");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
