import { fetchJson } from '@/lib/net';
import { getToken } from '@/lib/profile';

/**
 * Asks the server for a Founder number for this account. Returns null when all founder
 * slots are already taken. Throws when the server cannot be reached, so the pet is not made
 * without a fair chance at the Founder look.
 */
export async function claimFounder(): Promise<number | null> {
  const token = await getToken();
  const res = await fetchJson<{ number: number | null }>('/founder', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
  });
  return res.number;
}
