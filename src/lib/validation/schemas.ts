import { z } from "zod";

export const SERVICE_CODES = ["SERVICE_1", "SERVICE_2", "SERVICE_3"] as const;
export type ServiceCode = (typeof SERVICE_CODES)[number];

export const enquirySchema = z.object({
  customerName: z
    .string()
    .trim()
    .min(2, "Customer name must be at least 2 characters")
    .max(100, "Customer name must be under 100 characters"),
  mobile: z
    .string()
    .trim()
    .regex(/^[0-9]{10}$/, "Mobile number must be exactly 10 digits"),
  city: z
    .string()
    .trim()
    .min(2, "City must be at least 2 characters")
    .max(80, "City must be under 80 characters"),
  serviceCode: z.enum(SERVICE_CODES, {
    errorMap: () => ({ message: "Please select a valid service (Service 1, Service 2, or Service 3)" }),
  }),
  description: z
    .string()
    .trim()
    .min(5, "Description must be at least 5 characters")
    .max(1000, "Description must be under 1000 characters"),
});

export const subscribeSchema = z.object({
  providerNumber: z.coerce.number().int().min(1).max(8),
  amount: z.coerce.number().int().positive().default(999).optional(),
});

export const toggleProviderSchema = z.object({
  providerNumber: z.coerce.number().int().min(1).max(8),
  isActive: z.boolean(),
});

export const simulateLeadsSchema = z.object({
  count: z.union([z.literal(1), z.literal(10), z.literal(20)]),
  serviceCode: z.enum(["SERVICE_1", "SERVICE_2", "SERVICE_3", "MIXED"]).default("MIXED"),
  simulateNotificationFailure: z.boolean().default(false),
});

export const webhookActionSchema = z.object({
  providerNumber: z.coerce.number().int().min(1).max(8),
  paymentId: z.string().optional(),
  eventId: z.string().optional(),
  mode: z.enum(["success", "failed", "duplicate", "invalid_signature"]),
});
