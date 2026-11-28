import { ApiError } from '../_shared/api/errors.ts';
import { budgetedHttp } from '../_shared/places/budget.ts';
import { createServiceClient } from './serviceClient.ts';

export type LimitScope =
  'create' | 'start' | 'refresh' | 'discover' | 'discover_photo' | 'discover_location';
export async function checkUserLimit(scope: LimitScope, userId: string, pickId?: string) {
  const { data, error } = await createServiceClient().rpc('consume_user_limit', {
    p_scope: scope,
    p_user_id: userId,
    p_pick_id: pickId ?? null,
  });
  if (error) {
    if (error.code === 'PT403') throw new ApiError(403, 'FORBIDDEN', 'Only the host can do this');
    throw new ApiError(503, 'LIMITS_UNAVAILABLE', 'Usage limits unavailable');
  }
  if (data !== true) {
    const message = scope === 'discover_location'
      ? 'Daily location search limit reached. Try again tomorrow (UTC).'
      : 'Request limit reached';
    throw new ApiError(429, 'RATE_LIMITED', message);
  }
}

function googleBudget(rpc: 'consume_provider_call' | 'consume_location_provider_call') {
  return budgetedHttp(async () => {
    // Conservative default; 0 explicitly disables all paid calls. Invalid config fails closed.
    const cap = Number(Deno.env.get('GOOGLE_DAILY_CALL_CAP') ?? 100);
    if (!Number.isInteger(cap) || cap < 0 || cap > 2_147_483_647) return false;
    const args: { p_limit: number; p_location_limit?: number } = { p_limit: cap };
    if (rpc === 'consume_location_provider_call') {
      const configured = Deno.env.get('GOOGLE_LOCATION_DAILY_CALL_CAP') ?? '150';
      if (!/^\d+$/.test(configured)) return false;
      const locationCap = Number(configured);
      if (locationCap > 2_147_483_647) return false;
      args.p_location_limit = locationCap;
    }
    const { data, error } = await createServiceClient().rpc(rpc, args);
    if (error) throw new ApiError(503, 'LIMITS_UNAVAILABLE', 'Provider usage unavailable');
    return data === true;
  });
}

export const googleHttp = googleBudget('consume_provider_call');
export const googleLocationHttp = googleBudget('consume_location_provider_call');
