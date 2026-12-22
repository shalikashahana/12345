import crypto from "crypto";
import { NextRequest } from "next/server";

/**
 * Verifies the ADMIN_PASSWORD from the `x-admin-password` header using timing-safe comparison.
 */
export function verifyAdminPassword(req: NextRequest): boolean {
  const expected = process.env.ADMIN_PASSWORD;
  const provided = req.headers.get("x-admin-password");

  if (!expected || !provided) {
    return false;
  }

  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");

  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}
