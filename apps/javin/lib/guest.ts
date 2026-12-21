import "server-only";

import { createHmac } from "node:crypto";

// Logged-out visitors get a few messages a day so they can try Javin before
// signing up. Each visitor is a "guest" tier row in the User table whose id is
// derived from their IP, so clearing cookies does not reset the allowance and
// the IP itself is never stored.

const positiveInt = (value: string | undefined, fallback: number) => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback;
};

export const GUEST_MESSAGE_LIMIT = positiveInt(
  process.env.GUEST_USER_MESSAGE_LIMIT,
  5
);

// Ceiling across all guests, so scripted traffic cannot run up the AI bill.
export const GUEST_DAILY_TOTAL_LIMIT = positiveInt(
  process.env.GUEST_DAILY_TOTAL_LIMIT,
  200
);

export const GUEST_MAX_REQUEST_CHARS = 200_000;

export function getGuestId(request: Request): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is required for guest access");

  // On Vercel x-real-ip is set by the platform and cannot be spoofed.
  const ip =
    request.headers.get("x-real-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
    "unknown";

  const hex = createHmac("sha256", secret).update(`guest:${ip}`).digest("hex");
  // Shape the hash as a UUID (version 8: custom) to fit the User.id column.
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `8${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join("-");
}
