import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthProvider';
import {
  WarbandRecord,
  commitBattleUpdate,
  deleteWarband as deleteWarbandApi,
  fetchPublicWarbands,
  fetchSharedWarband,
  fetchWarbandVisibility,
  fetchWarbandOwnerName,
  fetchWarbands,
  insertWarband,
  setWarbandCampaign,
  setWarbandVisibility,
  undoLastBattle as undoLastBattleApi,
  updateWarband,
} from '../api/warbands';
import type { DeleteFeedback } from '../api/warbands';
import { ConcurrencyError } from '../api/errors';
import { Warband, WarbandVisibility } from '../types';
import { strings } from '../strings';

function warbandsKey(userId: string | undefined) {
  return ['warbands', userId] as const;
}

export function useWarbandsQuery() {
  const { user } = useAuth();
  return useQuery({
    queryKey: warbandsKey(user?.id),
    queryFn: () => fetchWarbands(user!.id),
    enabled: !!user,
  });
}

/** Convenience selector: same shape screens got from the old `useAppStore().warbands`. */
export function useWarbandList(): Warband[] {
  const { data } = useWarbandsQuery();
  return data?.map((r) => r.warband) ?? [];
}

export function useWarband(id: string | undefined): Warband | undefined {
  const { data } = useWarbandsQuery();
  return data?.find((r) => r.warband.id === id)?.warband;
}

/**
 * A warband plus whether we simply don't know yet.
 *
 * `useWarband` alone can't tell "this warband doesn't exist" from "the query
 * hasn't answered", and every detail screen treated the second as the first —
 * so opening a roster by URL, refreshing one, or following a link into a
 * warband bounced straight back to the list before the data arrived. Screens
 * must wait on `loading` before deciding a warband is missing.
 */
export function useWarbandLookup(id: string | undefined): {
  warband: Warband | undefined;
  loading: boolean;
} {
  const { data, isPending } = useWarbandsQuery();
  return {
    warband: data?.find((r) => r.warband.id === id)?.warband,
    // `enabled: !!user` keeps the query pending while the session is being
    // restored, which is exactly when we must not redirect either.
    loading: isPending,
  };
}

/** True when this warband has a stored pre-battle snapshot, i.e. the last
 * committed battle can still be undone (replaces the old single-slot
 * `lastBattleSnapshot`, which is now per-warband and server-side). */
export function useCanUndoLastBattle(id: string | undefined): boolean {
  const { data } = useWarbandsQuery();
  return data?.find((r) => r.warband.id === id)?.hasSnapshot ?? false;
}

function useRecordLookup() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return (id: string): WarbandRecord | undefined => {
    const records = queryClient.getQueryData<WarbandRecord[]>(warbandsKey(user?.id));
    return records?.find((r) => r.warband.id === id);
  };
}

/**
 * Serialises saves per warband.
 *
 * Every write carries the `updated_at` the client last saw, and the server
 * rejects it if that no longer matches — the guard against two devices
 * clobbering each other. But two saves from *this* tab overlapping look
 * identical to the server: buy an item, buy another before the first response
 * lands, and the second still holds the pre-purchase timestamp, so it's refused
 * and the user is told their warband "was changed elsewhere" when nothing of
 * the sort happened. Typing into a stat field is worse, since that fires a save
 * per keystroke.
 *
 * Queueing keeps the concurrency check meaningful for the case it exists for
 * (a genuinely concurrent editor) without it misfiring on ordinary use.
 */
const saveQueues = new Map<string, Promise<unknown>>();

function enqueueSave<T>(warbandId: string, task: () => Promise<T>): Promise<T> {
  const previous = saveQueues.get(warbandId) ?? Promise.resolve();
  // A failed save must not wedge the queue, so swallow the rejection here —
  // the caller still receives it through the returned promise.
  const next = previous.then(task, task);
  saveQueues.set(
    warbandId,
    next.catch(() => undefined),
  );
  return next;
}

export function useCreateWarbandMutation() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (warband: Warband) => insertWarband(user!.id, warband),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: warbandsKey(user?.id) }),
  });
  return mutation.mutateAsync;
}

/**
 * Writes a saved record straight into the cache instead of only invalidating.
 *
 * Invalidation refetches asynchronously, which leaves a window where the cache
 * still holds the pre-save `updated_at` — long enough for the next save to pick
 * it up and be rejected. Seeding the returned record closes that window; the
 * background refetch still runs and reconciles anything else that changed.
 */
function useApplyRecord() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return (record: WarbandRecord) => {
    queryClient.setQueryData<WarbandRecord[]>(warbandsKey(user?.id), (previous) =>
      previous?.map((r) => (r.warband.id === record.warband.id ? record : r)),
    );
    queryClient.invalidateQueries({ queryKey: warbandsKey(user?.id) });
    if (record.campaignId) queryClient.invalidateQueries({ queryKey: ['ledger', record.campaignId] });
  };
}

/** Matches the old store's `saveWarband(warband)` signature — looks up the current
 * `updated_at` from cache itself so call sites don't need to track it.
 *
 * Optimistic (§12.1): the edit lands in the cache the instant it's made, so an
 * XP +1, a gold change or a buy shows immediately with no refetch-per-tap stall.
 * The server write follows; success reconciles the fresh `updated_at` (still
 * without invalidating, so there's no refetch), and any failure rolls the cache
 * back to the pre-edit snapshot. The `updated_at` sequencing is unchanged — the
 * record is read inside the queued task, after the prior save wrote its fresh one. */
export function useSaveWarbandMutation() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const getRecord = useRecordLookup();
  const mutation = useMutation({
    mutationFn: (warband: Warband) =>
      // Read the record *inside* the queued task: by the time this runs, the
      // previous save has written its fresh `updated_at` into the cache.
      enqueueSave(warband.id, async () => {
        const record = getRecord(warband.id);
        if (!record) throw new Error(`Unknown warband "${warband.id}"`);
        const saved = await updateWarband(warband.id, user!.id, warband, record.updatedAt);
        // Write the fresh `updated_at` into the cache *inside* the queued task.
        // onSuccess runs a tick later, after the queue has already started the
        // next save — which then read the old timestamp and was refused as
        // "changed elsewhere" on two quick taps in this same tab.
        queryClient.setQueryData<WarbandRecord[]>(warbandsKey(user?.id), (list) =>
          list?.map((r) => (r.warband.id === saved.warband.id ? { ...saved, warband: r.warband } : r)),
        );
        return saved;
      }),
    // Apply the edit to the cache before the server answers. Cancel in-flight
    // refetches first so a late response can't clobber the optimistic value, and
    // keep the record's current `updated_at` — the real save reads it in the
    // queued task, and success replaces it with the server's.
    onMutate: async (warband: Warband) => {
      const key = warbandsKey(user?.id);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<WarbandRecord[]>(key);
      queryClient.setQueryData<WarbandRecord[]>(key, (list) =>
        list?.map((r) => (r.warband.id === warband.id ? { ...r, warband } : r)),
      );
      return { previous };
    },
    // Reconcile the server's fresh record (its `updated_at`) — no invalidate, so
    // the optimistic edit isn't followed by a refetch.
    onSuccess: (record) => {
      queryClient.setQueryData<WarbandRecord[]>(warbandsKey(user?.id), (list) =>
        list?.map((r) => (r.warband.id === record.warband.id ? record : r)),
      );
      if (record.campaignId) queryClient.invalidateQueries({ queryKey: ['ledger', record.campaignId] });
    },
    onError: (err, _warband, context) => {
      // Roll the cache back to the pre-edit snapshot the optimistic write took.
      if (context?.previous) queryClient.setQueryData(warbandsKey(user?.id), context.previous);
      if (err instanceof ConcurrencyError) {
        window.alert(err.message);
        queryClient.invalidateQueries({ queryKey: warbandsKey(user?.id) });
      } else {
        window.alert(strings.connection.lost);
      }
    },
  });
  return (warband: Warband) => mutation.mutate(warband);
}

export function useDeleteWarbandMutation() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  // Returns the mutation object (not a bare `mutate`), so the roster screen can
  // await it, keep the player on the page when it fails, and show the real
  // reason inline. `suppressGlobalError` keeps the global connection banner out
  // of it — a delete that fails shouldn't both alert here and there.
  return useMutation({
    mutationFn: ({ id, feedback }: { id: string; feedback?: DeleteFeedback }) =>
      deleteWarbandApi(id, user!.id, feedback),
    meta: { suppressGlobalError: true },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: warbandsKey(user?.id) }),
  });
}

export function useCommitBattleWarbandMutation() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const getRecord = useRecordLookup();
  const applyRecord = useApplyRecord();
  const mutation = useMutation({
    mutationFn: ({ previous, next }: { previous: Warband; next: Warband }) =>
      // Queued behind any in-flight roster edit, so committing a battle right
      // after a last-minute equipment change doesn't race it.
      enqueueSave(previous.id, () => {
        const record = getRecord(previous.id);
        if (!record) throw new Error(`Unknown warband "${previous.id}"`);
        return commitBattleUpdate(previous.id, user!.id, previous, next, record.updatedAt);
      }),
    onSuccess: applyRecord,
    onError: (err) => {
      if (err instanceof ConcurrencyError) {
        window.alert(err.message);
      } else {
        window.alert(strings.connection.lost);
      }
      queryClient.invalidateQueries({ queryKey: warbandsKey(user?.id) });
    },
  });
  return mutation.mutateAsync;
}

/** The sharing settings for one warband — which campaign it's entered in, and
 * who outside that campaign may read it. */
export function useWarbandSharing(id: string | undefined) {
  const { data } = useWarbandsQuery();
  const record = data?.find((r) => r.warband.id === id);
  return { campaignId: record?.campaignId ?? null, visibility: record?.visibility ?? 'private' };
}

export function useSetWarbandCampaignMutation() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: ({ warbandId, campaignId }: { warbandId: string; campaignId: string | null }) =>
      setWarbandCampaign(warbandId, user!.id, campaignId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: warbandsKey(user?.id) });
      // The standings list is exactly "warbands linked to this campaign".
      queryClient.invalidateQueries({ queryKey: ['standings'] });
    },
    onError: () => window.alert(strings.connection.lost),
  });
  return (warbandId: string, campaignId: string | null, onSuccess?: () => void) =>
    mutation.mutate({ warbandId, campaignId }, { onSuccess });
}

export function useSetWarbandVisibilityMutation() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: ({ warbandId, visibility }: { warbandId: string; visibility: WarbandVisibility }) =>
      setWarbandVisibility(warbandId, user!.id, visibility),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: warbandsKey(user?.id) }),
    onError: () => window.alert(strings.connection.lost),
  });
  return (warbandId: string, visibility: WarbandVisibility, onSuccess?: () => void) =>
    mutation.mutate({ warbandId, visibility }, { onSuccess });
}

/**
 * Another player's roster, read-only. Separate from `useWarbandsQuery` (which
 * is scoped to `owner_id = me`) because this row is reachable only through the
 * campaign-membership branch of the RLS select policy. A null result means the
 * database declined to return it — treat that as "not visible", not an error.
 */
/** The public gallery. Not keyed by user — the same list for everyone signed in. */
/** Deliberately not gated on `user`: the gallery is readable signed out, which
 * the database enforces via the anon select policy on public warbands (0004). */
/**
 * The public gallery, a page at a time.
 *
 * Infinite rather than a single fetch: the old query took a flat 200 rows,
 * which sends far more than the first screenful needs and silently caps the
 * gallery once it passes that. Search and the type filter still run over what
 * is loaded — the screen says how many that is, so a search that finds nothing
 * doesn't read as "there is nothing" when it means "not in the first 24".
 */
export function usePublicWarbandsQuery() {
  return useInfiniteQuery({
    queryKey: ['publicWarbands'],
    queryFn: ({ pageParam }) => fetchPublicWarbands(pageParam as number),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextCursor,
    // §12.1 — the one query worth tiering: the heaviest list, over data that
    // changes rarely and isn't yours. Five minutes fresh, and no refetch on
    // every app-switch (a focus event on a phone), which would re-pull every
    // loaded page. Everything else keeps the global 30 seconds.
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
}

export function useSharedWarbandQuery(id: string | undefined) {
  return useQuery({
    queryKey: ['sharedWarband', id],
    queryFn: () => fetchSharedWarband(id!),
    enabled: !!id,
  });
}

/** A readable warband's visibility, null when hidden (§37.1). */
export function useWarbandVisibilityQuery(id: string | undefined) {
  return useQuery({
    queryKey: ['warbandVisibility', id],
    queryFn: () => fetchWarbandVisibility(id!),
    enabled: !!id,
  });
}

/** Owner's display name for a shared roster's byline ('' when unknown). */
export function useWarbandOwnerNameQuery(id: string | undefined) {
  return useQuery({
    queryKey: ['warbandOwnerName', id],
    queryFn: () => fetchWarbandOwnerName(id!),
    enabled: !!id,
    staleTime: 5 * 60_000,
  });
}

export function useUndoLastBattleMutation() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    // Queued too: undo rewrites `data` wholesale, so it must not interleave
    // with a roster edit the user made just before hitting it.
    mutationFn: (warbandId: string) => enqueueSave(warbandId, () => undoLastBattleApi(warbandId, user!.id)),
    onSuccess: (record) => {
      queryClient.invalidateQueries({ queryKey: warbandsKey(user?.id) });
      if (record?.campaignId) queryClient.invalidateQueries({ queryKey: ['ledger', record.campaignId] });
    },
    onError: () => window.alert(strings.connection.lost),
  });
  return (warbandId: string) => mutation.mutate(warbandId);
}
