import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthProvider';
import {
  createCampaign,
  deleteCampaign,
  fetchCampaignMembers,
  fetchCampaignStandings,
  fetchCampaignSummaries,
  fetchMyCampaigns,
  isCampaignNameAvailable,
  joinCampaignByCode,
  regenerateJoinCode,
  removeCampaignMember,
  transferCampaignLeadership,
  grantCampaignLeadership,
  revokeCampaignLeadership,
  updateCampaign,
  type CampaignSettingsPatch,
  setCampaignAnnouncement,
  setCampaignHouseRules,
  setCampaignConcluded,
  fetchClaimableCampaigns,
  claimCampaignLeadership,
} from '../api/campaign';
import { deleteBattle, fetchBattles, fetchPersonalBattles, insertBattle } from '../api/battles';
import { fetchCampaignWarbands, fetchWarbands, type WarbandRecord } from '../api/warbands';
import { pickActiveCampaign, resolveWarbandCampaign, writeActiveCampaignId } from '../lib/activeCampaign';
import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { useWarbandsQuery } from './useWarbands';
import { useDebouncedValue } from './useDebouncedValue';
import { describeError } from '../lib/errorMessage';
import { Campaign, BattleRecord } from '../types';
import { strings } from '../strings';

function warbandsKeyForInvalidate() {
  return ['warbands'] as const;
}

function campaignsKey(userId: string | undefined) {
  return ['campaigns', userId] as const;
}

function battlesKey(campaignId: string | undefined) {
  return ['battles', campaignId] as const;
}

function personalBattlesKey(userId: string | undefined) {
  return ['personalBattles', userId] as const;
}

function membersKey(campaignId: string | undefined) {
  return ['campaignMembers', campaignId] as const;
}

function standingsKey(campaignId: string | undefined, battleCount: number) {
  return ['standings', campaignId, battleCount] as const;
}

/** Every campaign the user leads or has joined. */
/** §10.3.1 — campaigns whose leaders have been away 30+ days, for the claim pop-up. */
export function useClaimableCampaignsQuery() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['claimableCampaigns', user?.id],
    queryFn: fetchClaimableCampaigns,
    enabled: !!user,
    // Presence changes over days, not seconds.
    staleTime: 10 * 60_000,
  });
}

export function useClaimLeadershipMutation() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (campaignId: string) => claimCampaignLeadership(campaignId),
    onSettled: (_ok, _err, campaignId) => {
      queryClient.invalidateQueries({ queryKey: ['claimableCampaigns', user?.id] });
      queryClient.invalidateQueries({ queryKey: campaignsKey(user?.id) });
      queryClient.invalidateQueries({ queryKey: membersKey(campaignId) });
      queryClient.invalidateQueries({ queryKey: ['standings'] });
    },
  });
}

export function useMyCampaignsQuery() {
  const { user } = useAuth();
  return useQuery({
    queryKey: campaignsKey(user?.id),
    queryFn: () => fetchMyCampaigns(user!.id),
    enabled: !!user,
  });
}

/**
 * The one campaign the rest of the app treats as current. Keeps the single-
 * campaign shape the Home screen and post-battle commit were already written
 * against, now that a player can belong to more than one.
 */
export function useMyCampaignQuery() {
  const query = useMyCampaignsQuery();
  return { ...query, data: query.data ? pickActiveCampaign(query.data) : undefined };
}

/**
 * §40.3 — the campaign named in the URL (`/campaigns/:campaignId/…`).
 * `undefined` while loading, `null` when you aren't (or are no longer) a member.
 * Opening one records it as last opened, which is all Home's campaign card and
 * `/campaign` (the old address) read from now.
 */
export function useRouteCampaign() {
  const { campaignId } = useParams<{ campaignId: string }>();
  const query = useMyCampaignsQuery();
  const campaign =
    query.data === undefined || !campaignId ? undefined : (query.data.find((c) => c.id === campaignId) ?? null);
  const openedId = campaign?.id;
  useEffect(() => {
    if (openedId) writeActiveCampaignId(openedId);
  }, [openedId]);
  return { ...query, data: campaign };
}

export function useSetActiveCampaign() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  return (campaignId: string) => {
    writeActiveCampaignId(campaignId);
    // The choice lives outside React Query, so nudge every consumer to re-pick.
    queryClient.invalidateQueries({ queryKey: campaignsKey(user?.id) });
  };
}

/** Every campaign you're in, with role and activity — for the overview screen. */
export function useCampaignSummariesQuery() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['campaignSummaries', user?.id],
    queryFn: () => fetchCampaignSummaries(user!.id),
    enabled: !!user,
  });
}

export function useCreateCampaignMutation() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: ({ name, usesBtb }: { name: string; usesBtb: boolean }) => createCampaign(name, usesBtb),
    // §10.6: the debounced as-you-type check already covers the common case,
    // but the two can still race (another tab, another device) — this is the
    // fallback, surfaced inline by the caller rather than the global banner.
    meta: { suppressGlobalError: true },
    onSuccess: (campaign) => {
      // A campaign you just made is the one you want to be looking at.
      writeActiveCampaignId(campaign.id);
      queryClient.invalidateQueries({ queryKey: campaignsKey(user?.id) });
    },
  });
  return (
    name: string,
    usesBtb: boolean,
    onSuccess?: (campaign: Campaign) => void,
    onError?: (message: string) => void,
  ) =>
    mutation.mutate(
      { name, usesBtb },
      { onSuccess: (campaign) => onSuccess?.(campaign), onError: onError ? (err) => onError(describeError(err)) : undefined },
    );
}

export function useCampaignSettingsMutation(campaign: Campaign) {
  const { user } = useAuth();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (changes: CampaignSettingsPatch) => updateCampaign(campaign, changes),
    meta: { suppressGlobalError: true },
    onSuccess: (updated) => {
      client.setQueryData<Campaign[]>(campaignsKey(user?.id), (current) =>
        current?.map((item) => item.id === updated.id ? updated : item));
      client.invalidateQueries({ queryKey: campaignsKey(user?.id) });
      client.invalidateQueries({ queryKey: ['campaignSummaries', user?.id] });
      client.invalidateQueries({ queryKey: ['ledger', campaign.id] });
    },
  });
}

export function useSaveCampaignMutation() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (campaign: Campaign) => updateCampaign(campaign, {
      name: campaign.name, usesBTB: campaign.usesBTB, notes: campaign.notes,
    }),
    meta: { suppressGlobalError: true },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: campaignsKey(user?.id) }),
  });
  return (campaign: Campaign, onError?: (message: string) => void, onSuccess?: () => void) =>
    mutation.mutate(campaign, {
      onSuccess,
      onError: (err) => (onError ? onError(describeError(err)) : window.alert(describeError(err))),
    });
}

/**
 * §10.6's as-you-type availability check, debounced so a rename in progress
 * doesn't fire one query per keystroke. `excludeCampaignId` lets the rename
 * form check against a name change without flagging the campaign's own
 * current name as taken.
 */
export function useCampaignNameAvailability(name: string, excludeCampaignId?: string) {
  const { user } = useAuth();
  const debouncedName = useDebouncedValue(name.trim(), 400);
  const query = useQuery({
    queryKey: ['campaignNameAvailable', user?.id, debouncedName.toLowerCase(), excludeCampaignId],
    queryFn: () => isCampaignNameAvailable(user!.id, debouncedName, excludeCampaignId),
    enabled: !!user && debouncedName.length > 0,
    staleTime: 10_000,
  });
  return {
    // Pending while the debounce itself hasn't settled yet, not just while the
    // query is in flight — otherwise the "checking" state lags a keystroke
    // behind and a stale "available" can flash before the real check runs.
    checking: debouncedName !== name.trim() || query.isFetching,
    available: query.data,
  };
}

/**
 * §19.3 — pin or clear the campaign announcement. Leader-only at the database;
 * the campaigns list carries the pinned text, so invalidating it re-renders both
 * the banner and the leader's editor.
 */
export function useSetAnnouncementMutation(campaignId: string | undefined) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (text: string | null) => setCampaignAnnouncement(campaignId!, text),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: campaignsKey(user?.id) }),
    onError: () => window.alert(strings.connection.lost),
  });
  return (text: string | null) => mutation.mutate(text);
}

/** Leader-only: set the campaign's optional-rule toggles. */
export function useSetHouseRulesMutation(campaignId: string | undefined) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (houseRules: Record<string, boolean>) => setCampaignHouseRules(campaignId!, houseRules),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: campaignsKey(user?.id) }),
    onError: () => window.alert(strings.connection.lost),
  });
  return (houseRules: Record<string, boolean>) => mutation.mutate(houseRules);
}

/** Leader-only: conclude the campaign (true) or reopen it (false). */
export function useSetConcludedMutation(campaignId: string | undefined) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (concluded: boolean) => setCampaignConcluded(campaignId!, concluded),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: campaignsKey(user?.id) });
      queryClient.invalidateQueries({ queryKey: ['campaignSummaries', user?.id] });
    },
    onError: () => window.alert(strings.connection.lost),
  });
  return (concluded: boolean) => mutation.mutate(concluded);
}

/** Returns the error message on failure (bad code) rather than throwing, so the
 * join form can show it inline instead of via an alert. */
export function useJoinCampaignMutation() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (code: string) => joinCampaignByCode(code),
    onSuccess: (campaignId) => {
      // Switch to what you just joined — otherwise the screen keeps showing the
      // campaign you were already in and the join looks like it did nothing.
      writeActiveCampaignId(campaignId);
      queryClient.invalidateQueries({ queryKey: campaignsKey(user?.id) });
    },
  });
  return async (code: string): Promise<string | null> => {
    try {
      await mutation.mutateAsync(code);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : strings.campaign.joinFailed;
    }
  };
}

export function useRegenerateJoinCodeMutation() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (campaignId: string) => regenerateJoinCode(campaignId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: campaignsKey(user?.id) }),
    onError: () => window.alert(strings.connection.lost),
  });
  return (campaignId: string) => mutation.mutate(campaignId);
}

/**
 * Deletes a campaign, then sends the user back to the campaign list.
 *
 * Refused by the database while other members remain (0011). The error is
 * returned rather than thrown so the screen can explain it inline.
 */
export function useDeleteCampaignMutation() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (campaignId: string) => deleteCampaign(campaignId),
    onSuccess: () => {
      // The active-campaign pick lives outside React Query and may now point
      // at a campaign that no longer exists.
      queryClient.invalidateQueries({ queryKey: campaignsKey(user?.id) });
      queryClient.invalidateQueries({ queryKey: ['campaignSummaries', user?.id] });
      queryClient.invalidateQueries({ queryKey: warbandsKeyForInvalidate() });
    },
  });
  return async (campaignId: string): Promise<string | null> => {
    try {
      await mutation.mutateAsync(campaignId);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Could not delete that campaign.';
    }
  };
}

/** Removes one entry from the shared battle log. Reporter or leader, decided by
 * the policy; the standings key includes the battle count, so both move. */
export function useDeleteBattleMutation(campaignId: string | undefined) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (id: string) => deleteBattle(id),
    onSuccess: () => {
      // No campaign → a personal battle (§34.3), listed from its own query.
      queryClient.invalidateQueries({
        queryKey: campaignId ? battlesKey(campaignId) : personalBattlesKey(user?.id),
      });
      queryClient.invalidateQueries({ queryKey: ['standings'] });
      queryClient.invalidateQueries({ queryKey: ['campaignSummaries'] });
    },
  });
  return (id: string) => mutation.mutate(id);
}

export function useCampaignMembersQuery(campaignId: string | undefined) {
  return useQuery({
    queryKey: membersKey(campaignId),
    queryFn: () => fetchCampaignMembers(campaignId!),
    enabled: !!campaignId,
  });
}

/**
 * Hands leadership to another member.
 *
 * Returns the error message rather than throwing, so the Players list can show
 * it inline — the failures here are all things the user can act on ("that
 * player is not in this campaign"), not connection faults.
 */
export function useTransferLeadershipMutation(campaignId: string | undefined) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (toUserId: string) => transferCampaignLeadership(campaignId!, toUserId),
    onSuccess: () => {
      // Who leads decides what the whole screen offers, so both the member list
      // and the campaign list have to re-read it.
      queryClient.invalidateQueries({ queryKey: membersKey(campaignId) });
      queryClient.invalidateQueries({ queryKey: campaignsKey(user?.id) });
      queryClient.invalidateQueries({ queryKey: ['campaignSummaries', user?.id] });
    },
  });
  return async (toUserId: string): Promise<string | null> => {
    try {
      await mutation.mutateAsync(toUserId);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Could not transfer leadership.';
    }
  };
}

/**
 * Promote a member to co-leader, or demote a leader back to a player.
 *
 * One hook for both because they invalidate identically and fail identically —
 * with a message the user can act on ("this campaign would have none"), which
 * the Players list shows inline rather than throwing.
 */
function useLeadershipMutation(
  campaignId: string | undefined,
  fn: (campaignId: string, userId: string) => Promise<void>,
  fallback: string,
) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (userId: string) => fn(campaignId!, userId),
    onSuccess: () => {
      // Who leads decides what the whole screen offers, so both the member list
      // and the campaign list have to re-read it.
      queryClient.invalidateQueries({ queryKey: membersKey(campaignId) });
      queryClient.invalidateQueries({ queryKey: campaignsKey(user?.id) });
      queryClient.invalidateQueries({ queryKey: ['campaignSummaries', user?.id] });
    },
  });
  return async (userId: string): Promise<string | null> => {
    try {
      await mutation.mutateAsync(userId);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : fallback;
    }
  };
}

export function useGrantLeadershipMutation(campaignId: string | undefined) {
  return useLeadershipMutation(
    campaignId,
    grantCampaignLeadership,
    'Could not make that player a leader.',
  );
}

export function useRevokeLeadershipMutation(campaignId: string | undefined) {
  return useLeadershipMutation(
    campaignId,
    revokeCampaignLeadership,
    'Could not remove that leader.',
  );
}

/** Covers both "remove this player" (leader) and "leave" (yourself) — RLS decides. */
export function useRemoveMemberMutation(campaignId: string | undefined) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (userId: string) => removeCampaignMember(campaignId!, userId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: membersKey(campaignId) });
      queryClient.invalidateQueries({ queryKey: campaignsKey(user?.id) });
    },
  });
  // The 0010 trigger refuses a leader who would orphan the campaign. That is a
  // rule, not a connection fault, so the message comes back for the Players
  // list to show inline (it used to be a window.alert, which §5.4 bars).
  return async (userId: string): Promise<string | null> => {
    try {
      await mutation.mutateAsync(userId);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : strings.connection.lost;
    }
  };
}

/**
 * Every warband entered in the campaign, for picking an opponent.
 *
 * Separate from `useWarbandsQuery`, which is scoped to warbands you own — the
 * whole point here is the *other* players' rosters, which are reachable only
 * through the campaign-membership branch of the RLS select policy.
 */
export function useCampaignWarbandsQuery(campaignId: string | undefined) {
  return useQuery({
    queryKey: ['campaignWarbands', campaignId],
    queryFn: () => fetchCampaignWarbands(campaignId!),
    enabled: !!campaignId,
  });
}

export function useBattlesQuery(campaignId: string | undefined) {
  return useQuery({
    queryKey: battlesKey(campaignId),
    queryFn: () => fetchBattles(campaignId!),
    enabled: !!campaignId,
  });
}

/**
 * Standings are derived from the linked warbands plus the campaign's battle
 * log, so the query key includes the battle count — reporting a battle should
 * move the table without needing a manual refresh.
 */
export function useStandingsQuery(campaignId: string | undefined, battles: BattleRecord[] | undefined) {
  const results = (battles ?? []).map((b) => ({ warbandId: b.warbandId, result: b.result }));
  return useQuery({
    queryKey: standingsKey(campaignId, results.length),
    queryFn: () => fetchCampaignStandings(campaignId!, results),
    enabled: !!campaignId && battles !== undefined,
  });
}

/**
 * Post-battle wizard commit.
 *
 * Files the battle under the campaign its warband is entered in (§26.12), or
 * as a personal battle (campaign_id null) when there's none. `personal: true`
 * skips the lookup: a friendly (§34) never reaches a campaign, whichever one
 * the warband is in.
 */
export function useLogBattleMutation() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: async ({ battle, personal }: { battle: BattleRecord; personal: boolean }) => {
      let campaignId: string | null = null;
      if (!personal) {
        // Same key as useWarbandsQuery (useWarbands.ts).
        let records = queryClient.getQueryData<WarbandRecord[]>(['warbands', user?.id]);
        if (records === undefined) records = await fetchWarbands(user!.id);
        let campaigns = queryClient.getQueryData<Campaign[]>(campaignsKey(user?.id));
        if (campaigns === undefined) campaigns = await fetchMyCampaigns(user!.id);
        campaignId = resolveWarbandCampaign(records, campaigns, battle.warbandId)?.id ?? null;
      }
      const inserted = await insertBattle(campaignId, user!.id, battle);
      return { battle: inserted, campaignId };
    },
    onSuccess: ({ campaignId }) => {
      queryClient.invalidateQueries({ queryKey: campaignsKey(user?.id) });
      queryClient.invalidateQueries({
        queryKey: campaignId ? battlesKey(campaignId) : personalBattlesKey(user?.id),
      });
    },
  });
  return async (battle: BattleRecord, options: { personal?: boolean } = {}) =>
    (await mutation.mutateAsync({ battle, personal: options.personal ?? false })).battle;
}

/**
 * The campaign a warband's battles would be filed under (§34.4) — not the
 * app's active campaign. `undefined` while either query is still loading,
 * `null` for a warband in no campaign (or one the player has left).
 */
export function useWarbandCampaign(warbandId: string | undefined): Campaign | null | undefined {
  const { data: records } = useWarbandsQuery();
  const { data: campaigns } = useMyCampaignsQuery();
  if (!warbandId || records === undefined || campaigns === undefined) return undefined;
  return resolveWarbandCampaign(records, campaigns, warbandId);
}

/** Battles fought outside any campaign, so the post-battle history isn't lost
 * for players who haven't started one. */
export function usePersonalBattlesQuery() {
  const { user } = useAuth();
  return useQuery({
    queryKey: personalBattlesKey(user?.id),
    queryFn: () => fetchPersonalBattles(user!.id),
    enabled: !!user,
  });
}
