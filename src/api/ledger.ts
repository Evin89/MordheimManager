import { supabase } from '../lib/supabaseClient';
import { isDemoMode } from '../dev/demoMode';
import * as demo from '../dev/demoApi';
import type { LedgerSnapshot } from '../lib/ledger';

export type LedgerEntry = {
  id: number;
  warband_id: string;
  campaign_id: string;
  owner_id: string;
  source: 'battle' | 'undo' | 'edit';
  before: LedgerSnapshot;
  after: LedgerSnapshot;
  edit_count: number;
  first_at: string;
  last_at: string;
};

type LedgerOptions = { warbandId?: string; before?: string; limit?: number };

export async function fetchCampaignLedger(
  campaignId: string,
  { warbandId, before, limit = 20 }: LedgerOptions = {},
): Promise<LedgerEntry[]> {
  if (isDemoMode()) return demo.fetchCampaignLedger(campaignId, { warbandId, before, limit });
  let query = supabase.from('warband_ledger').select('*').eq('campaign_id', campaignId);
  if (warbandId) query = query.eq('warband_id', warbandId);
  if (before) {
    const [time, id] = before.split('|');
    query = id ? query.or(`last_at.lt.${time},and(last_at.eq.${time},id.lt.${id})`) : query.lt('last_at', time);
  }
  const { data, error } = await query.order('last_at', { ascending: false })
    .order('id', { ascending: false }).limit(limit);
  if (error) throw error;
  return data as LedgerEntry[];
}
