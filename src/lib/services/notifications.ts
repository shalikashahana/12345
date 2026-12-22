import { NotificationStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";

interface SendNotificationOptions {
  simulateFailure?: boolean;
}

/**
 * Simulates sending email notifications for all assignments of a lead that don't yet have a SENT notification.
 * Runs AFTER the allocation transaction commits so notification failures never roll back or lose the lead.
 */
export async function sendLeadNotifications(
  leadId: string,
  options: SendNotificationOptions = {}
): Promise<{ sent: number; failed: number }> {
  const assignments = await prisma.assignment.findMany({
    where: { leadId },
    include: {
      provider: true,
      lead: { include: { service: true } },
      notification: true,
    },
  });

  let sent = 0;
  let failed = 0;

  for (const assignment of assignments) {
    if (assignment.notification?.status === NotificationStatus.SENT) {
      continue;
    }

    const subject = `New Lead for ${assignment.lead.service.name}: ${assignment.lead.customerName}`;
    const body = `Customer: ${assignment.lead.customerName}, Mobile: ${assignment.lead.mobile}, City: ${assignment.lead.city}, Requirement: ${assignment.lead.description}`;

    const shouldFail = Boolean(options.simulateFailure);

    if (shouldFail) {
      failed++;
      await prisma.notification.upsert({
        where: { assignmentId: assignment.id },
        update: {
          status: NotificationStatus.FAILED,
          attempts: { increment: 1 },
          lastError: "Simulated SMTP delivery failure",
        },
        create: {
          leadId: assignment.leadId,
          providerId: assignment.providerId,
          assignmentId: assignment.id,
          recipientEmail: assignment.provider.email,
          subject,
          body,
          status: NotificationStatus.FAILED,
          attempts: 1,
          lastError: "Simulated SMTP delivery failure",
        },
      });
    } else {
      sent++;
      await prisma.notification.upsert({
        where: { assignmentId: assignment.id },
        update: {
          status: NotificationStatus.SENT,
          attempts: { increment: 1 },
          lastError: null,
          sentAt: new Date(),
        },
        create: {
          leadId: assignment.leadId,
          providerId: assignment.providerId,
          assignmentId: assignment.id,
          recipientEmail: assignment.provider.email,
          subject,
          body,
          status: NotificationStatus.SENT,
          attempts: 1,
          lastError: null,
          sentAt: new Date(),
        },
      });
    }
  }

  return { sent, failed };
}

/**
 * Retries all FAILED notifications without creating any duplicate assignments.
 */
export async function retryFailedNotifications(): Promise<{
  retried: number;
  sent: number;
  failed: number;
}> {
  const failedNotifications = await prisma.notification.findMany({
    where: { status: NotificationStatus.FAILED },
    orderBy: { createdAt: "asc" },
  });

  let sent = 0;
  let failed = 0;

  for (const notif of failedNotifications) {
    try {
      await prisma.notification.update({
        where: { id: notif.id },
        data: {
          status: NotificationStatus.SENT,
          attempts: { increment: 1 },
          lastError: null,
          sentAt: new Date(),
        },
      });
      sent++;
    } catch (err) {
      failed++;
      await prisma.notification.update({
        where: { id: notif.id },
        data: {
          attempts: { increment: 1 },
          lastError: err instanceof Error ? err.message : "Retry failed",
        },
      });
    }
  }

  return {
    retried: failedNotifications.length,
    sent,
    failed,
  };
}
