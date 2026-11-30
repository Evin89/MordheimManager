import { Fragment, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, Card, SectionHeading, Select } from '../../components/ui';
import PlayerLink from '../../components/players/PlayerLink';
import { useCampaignMembersQuery, useCampaignWarbandsQuery } from '../../hooks/useCampaign';
import { getWarbandTypeName } from '../../data/warbandNames';
import { useEnsureWarbandType } from '../../hooks/useCustomWarbands';
import { useLedger } from '../../hooks/useLedger';
import { useAuth } from '../../auth/AuthProvider';
import { campaignPath } from '../../lib/activeCampaign';
import { diffLedger, type LedgerLine } from '../../lib/ledger';
import { strings } from '../../strings';
import type { Campaign } from '../../types';
import type { LedgerEntry } from '../../api/ledger';

export const LEDGER_LOCALE = 'en-GB';
const LEDGER_RELATIVE_LOCALE = 'en';

const t = strings.ledger;
const date = (time: string) => new Date(time).toLocaleDateString(LEDGER_LOCALE, {
  day: 'numeric', month: 'short', year: 'numeric',
});

function relativeTime(time: string) {
  const minutes = Math.round((Date.parse(time) - Date.now()) / 60_000);
  const format = new Intl.RelativeTimeFormat(LEDGER_RELATIVE_LOCALE, { numeric: 'auto' });
  if (Math.abs(minutes) < 60) return format.format(minutes, 'minute');
  if (Math.abs(minutes) < 1440) return format.format(Math.round(minutes / 60), 'hour');
  return format.format(Math.round(minutes / 1440), 'day');
}

function EntryCard({ entry, lines, name, owner, warbandType }: {
  entry: LedgerEntry; lines: LedgerLine[]; name: string; owner: string; warbandType?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const { ready } = useEnsureWarbandType(warbandType);
  const type = ready && warbandType ? getWarbandTypeName(warbandType) : undefined;
  return (
    <Card as="section" className="min-w-0 [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="min-w-0 font-semibold text-bone-100">{name}</h3>
        <time dateTime={entry.last_at} title={date(entry.last_at)} className="text-xs text-bone-400">
          {relativeTime(entry.last_at)}
        </time>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 text-sm text-bone-300">
        <PlayerLink className="inline-flex min-h-[48px] items-center" userId={entry.owner_id}>{owner}</PlayerLink>
        {type && <span>{type}</span>}
        <span className="rounded-full border border-ink-700 px-2 py-1 text-xs text-bone-200">
          {t.sources[entry.source]}{entry.edit_count > 1 && ` ×${entry.edit_count}`}
        </span>
      </div>
      <ul className="space-y-1 text-sm">
        {(expanded ? lines : lines.slice(0, 4)).map((line, index) => (
          <li key={index} className={line.tone === 'gain' ? 'text-chart-4' : line.tone === 'loss' ? 'text-danger' : 'text-bone-200'}>
            {line.modelName && <span className="text-bone-200">{line.modelName} — </span>}{line.text}
          </li>
        ))}
      </ul>
      {!expanded && lines.length > 4 && (
        <Button variant="ghost" fullWidth={false} onClick={() => setExpanded(true)}>{t.more(lines.length - 4)}</Button>
      )}
    </Card>
  );
}

export function CampaignLedger({ campaign, isLeader, full = false }: {
  campaign: Campaign; isLeader: boolean; full?: boolean;
}) {
  const { user } = useAuth();
  const [search, setSearch] = useSearchParams();
  const filter = full ? search.get('warband') ?? undefined : undefined;
  const enabled = !!campaign.ledgerEnabled;
  // A direct ledger URL remains usable by owners while recording is paused.
  const query = useLedger(enabled || (full && campaign.ledgerEnabledAt) ? campaign.id : undefined, filter);
  const { data: warbands = [] } = useCampaignWarbandsQuery(enabled || full ? campaign.id : undefined);
  const { data: members = [] } = useCampaignMembersQuery(enabled || full ? campaign.id : undefined);
  const more = useRef<HTMLButtonElement>(null);
  const { fetchNextPage, hasNextPage, isFetchingNextPage, isError } = query;

  useEffect(() => {
    if (!full || !hasNextPage || isFetchingNextPage || isError || !more.current || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        observer.disconnect();
        void fetchNextPage();
      }
    }, { rootMargin: '160px' });
    observer.observe(more.current);
    return () => observer.disconnect();
  }, [full, fetchNextPage, hasNextPage, isFetchingNextPage, isError, filter]);

  if (!enabled && !full) {
    return isLeader ? <p className="text-sm text-bone-400">{t.nudge}</p> : null;
  }

  const rows = [...new Map(query.data?.pages.flat().map((entry) => [entry.id, entry])).values()]
    // The server enforces this on every read. Filter previously fetched pages too
    // so a pause never displays stale co-member data while the query refreshes.
    .filter((entry) => enabled || entry.owner_id === user?.id)
    .map((entry) => ({ entry, lines: diffLedger(entry.before, entry.after) }))
    .filter(({ lines }) => lines.length > 0);
  const entries = full ? rows : rows.slice(0, 5);
  const resumedAt = campaign.ledgerEnabledAt;
  const pausedAt = campaign.ledgerDisabledAt;
  const resumed = enabled && pausedAt && resumedAt && Date.parse(resumedAt) > Date.parse(pausedAt);
  const gap = resumed ? entries.findIndex(({ entry }) => Date.parse(entry.last_at) <= Date.parse(pausedAt)) : -1;
  const olderThanPause = gap === -1 && full && !hasNextPage && resumed;

  return (
    <section className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <SectionHeading>{t.title}</SectionHeading>
        {!full && enabled && (
          <Link className="inline-flex min-h-[48px] items-center text-sm font-semibold text-ember-400"
            to={campaignPath(campaign.id, 'ledger')}>{t.seeAll}</Link>
        )}
      </div>
      {!enabled && (
        <p className="text-sm text-bone-400">{pausedAt ? t.pausedSince(date(pausedAt)) : t.off}</p>
      )}
      {(enabled || resumedAt) && (
        <>
          {enabled && resumedAt && <p className="text-xs text-bone-400">{resumed ? t.resumed(date(resumedAt)) : t.since(date(resumedAt))}</p>}
          {full && enabled && (
            <Select
              aria-label={t.filterWarband}
              value={filter ?? ''}
              onChange={(event) => {
                const params = new URLSearchParams(search);
                const value = event.currentTarget.value;
                if (value) params.set('warband', value);
                else params.delete('warband');
                setSearch(params, { replace: true });
              }}
            >
              <option value="">{t.allWarbands}</option>
              {warbands.map((warband) => (
                <option key={warband.id} value={warband.id}>{warband.name}</option>
              ))}
              {filter && !warbands.some((warband) => warband.id === filter) && (
                <option value={filter}>{entries[0]?.entry.after.name ?? strings.campaign.unknownWarband}</option>
              )}
            </Select>
          )}
          {query.isPending && <p className="text-sm text-bone-400">{strings.common.loading}</p>}
          {isError && <p role="alert" className="text-sm text-danger">{t.loadError}</p>}
          {enabled && query.isSuccess && entries.length === 0 && <p className="text-sm text-bone-400">{t.empty}</p>}
          {entries.map(({ entry, lines }, index) => {
            const warband = warbands.find((item) => item.id === entry.warband_id);
            const owner = warband?.playerName || members.find((member) => member.userId === entry.owner_id)?.displayName || t.owner;
            return (
              <Fragment key={entry.id}>
                {gap === index && resumedAt && pausedAt && (
                  <p className="text-sm text-bone-400">{t.paused(date(pausedAt), date(resumedAt))}</p>
                )}
                <EntryCard entry={entry} lines={lines} name={warband?.name || entry.after?.name || strings.campaign.unknownWarband}
                  owner={owner} warbandType={warband?.warbandType} />
              </Fragment>
            );
          })}
          {olderThanPause && resumedAt && pausedAt && (
            <p className="text-sm text-bone-400">{t.paused(date(pausedAt), date(resumedAt))}</p>
          )}
          {full && hasNextPage && (
            <Button ref={more} variant="secondary" disabled={isFetchingNextPage} onClick={() => void fetchNextPage()}>
              {isFetchingNextPage ? strings.common.loading : t.loadMore}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
