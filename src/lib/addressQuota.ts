import "server-only";
import { logError } from "@/lib/errorLog";
import { createServiceClient } from "@/lib/supabase/server";

/** Google Places and Geocoding calls one rider may make a day. Typing an address makes several searches. */
export const ADDRESS_LIMITS = {
  address_search: 300,
  place_details: 60,
  reverse_geocode: 60,
} as const;

export type AddressCall = keyof typeof ADDRESS_LIMITS;

export const OVER_ADDRESS_LIMIT = "You've looked up a lot of addresses today. Try again tomorrow.";

function limitFor(kind: AddressCall) {
  // ADDRESS_SEARCHES_PER_USER_PER_DAY scales all three limits (default 300 searches a day).
  const searches = Number(process.env.ADDRESS_SEARCHES_PER_USER_PER_DAY);
  if (!searches || searches <= 0) return ADDRESS_LIMITS[kind];
  return Math.max(1, Math.round((ADDRESS_LIMITS[kind] * searches) / ADDRESS_LIMITS.address_search));
}

/**
 * Counts one address call for this rider and says whether it is within today's limit. If the count
 * itself fails, the call is allowed (address search matters more than a missed count) and logged.
 */
export async function withinAddressLimit(userId: string, kind: AddressCall): Promise<boolean> {
  const { data, error } = await createServiceClient().rpc("use_api_quota", { p_user: userId, p_kind: kind, p_limit: limitFor(kind) });
  if (error) {
    await logError("[places] couldn't count address lookups:", error.message);
    return true;
  }
  if (data === false) await logError(`[places] rider ${userId} reached the daily ${kind} limit`);
  return data !== false;
}
