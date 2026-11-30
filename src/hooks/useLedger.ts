import { useInfiniteQuery } from '@tanstack/react-query';
import { fetchCampaignLedger } from '../api/ledger';

const PAGE_SIZE = 20;

export function useLedger(campaignId?: string, warbandId?: string) {
  return useInfiniteQuery({
    queryKey: ['ledger', campaignId, warbandId ?? 'all'],
    queryFn: ({ pageParam }) => fetchCampaignLedger(campaignId!, { warbandId, before: pageParam, limit: PAGE_SIZE }),
    enabled: !!campaignId,
    staleTime: 60_000,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (entries) => {
      const last = entries[entries.length - 1];
      return entries.length === PAGE_SIZE && last ? `${last.last_at}|${last.id}` : undefined;
    },
  });
}
