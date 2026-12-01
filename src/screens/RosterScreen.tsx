import { useState } from 'react';
import { Share2 } from 'lucide-react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { FROM_ROSTER } from '../lib/battleNavigation';
import { hasBattleProgress, useAppStore } from '../store/useAppStore';
import { forgetRemoved, reinsert, removedFor, type RemovedModel } from '../lib/removedModels';
import BackHeader from '../components/BackHeader';
import { useWarbandCampaign } from '../hooks/useCampaign';
import { campaignPath } from '../lib/activeCampaign';
import { HeaderAction } from '../components/HeaderTools';
import InlineNumberField from '../components/InlineNumberField';
import ProfileBlock from '../components/ProfileBlock';
import WarbandPhotoEditor, { WarbandThumb } from '../components/WarbandPhoto';
import WarbandAwards from '../components/WarbandAwards';
import { useRosterPhotos } from '../hooks/usePhotos';
import { useRatingHistoryQuery } from '../hooks/useRatingHistory';
import RatingHistoryChart from '../components/RatingHistoryChart';
import { modelDisplayName } from '../lib/modelNames';
import WarbandSharingCard from '../components/WarbandSharingCard';
import ShareNudgeCard from '../components/ShareNudgeCard';
import ShareWarbandPanel from '../components/ShareWarbandPanel';
import WarbandHealthPanel from '../components/WarbandHealthPanel';
import ConfirmByTyping from '../components/ConfirmByTyping';
import DeleteReasonPicker from '../components/DeleteReasonPicker';
import type { DeleteReason } from '../api/warbands';
import SaveBar from '../components/SaveBar';
import { Button, Card, SectionHeading, buttonClasses } from '../components/ui';
import { wizardProgress } from '../lib/battleWizardSteps';
import { strings } from '../strings';
import { describeError } from '../lib/errorMessage';
import {
  useCanUndoLastBattle,
  useDeleteWarbandMutation,
  useUndoLastBattleMutation,
  useWarbandLookup,
  useWarbandSharing,
} from '../hooks/useWarbands';
import { useUnsavedChangesWarning, useWarbandDraft } from '../hooks/useWarbandDraft';
import { useEnsureWarbandType } from '../hooks/useCustomWarbands';
import { useMyCampaignsQuery } from '../hooks/useCampaign';
import { computeWarbandRating, countModels } from '../lib/rating';
import {
  getWarbandDefinition,
  getWarbandTypeLabel,
  getUnitSpecialRules,
  subfactionLabel,
} from '../data/warbandRegistry';
import SubfactionChoice from '../components/SubfactionChoice';
import { HenchmenGroup, Hero, HiredSword, ModelStatus, Warband } from '../types';
import ConfirmAction from '../components/ConfirmAction';

/**
 * The compact "what does this model carry" summary shown on each roster card:
 * weapons, skills and unit rules as plain name lists. Deliberately names only —
 * no weapon cost or rarity, which is shop information, not what you check when
 * scanning the roster. The card links through to the detail screen for the full,
 * expandable version (stat lines, rule text, prices).
 */
function LoadoutLines({
  weapons,
  skills,
  rules,
}: {
  weapons: string[];
  skills?: string[];
  rules: string[];
}) {
  const rows: [string, string[]][] = [
    [strings.roster.weaponsLabel, weapons],
    [strings.roster.skillsLabel, skills ?? []],
    [strings.roster.rulesLabel, rules],
  ];
  const shown = rows.filter(([, items]) => items.length > 0);
  if (shown.length === 0) return null;
  return (
    <dl className="mt-3 space-y-1">
      {shown.map(([label, items]) => (
        <div key={label} className="flex gap-2 text-xs leading-snug">
          <dt className="text-bone-400 shrink-0 w-16">{label}</dt>
          <dd className="text-bone-300 min-w-0">{items.join(', ')}</dd>
        </div>
      ))}
    </dl>
  );
}

const STATUS_BADGE: Partial<Record<ModelStatus, string>> = {
  missNextGame: strings.roster.missNextGameBadge,
  dead: strings.roster.deadBadge,
  captured: strings.roster.capturedBadge,
  left: strings.roster.leftBadge,
};

function ModelRow({
  to,
  model,
  warbandType,
  photoUrl,
}: {
  to: string;
  model: Hero | HiredSword;
  warbandType: string;
  photoUrl?: string;
}) {
  const badge = STATUS_BADGE[model.status];
  const unitTypeLabel = 'unitType' in model ? model.unitType : model.type;
  return (
    <Link
      to={to}
      className="block rounded-lg bg-ink-900 border border-ink-800 p-4 hover:border-ink-700 transition-colors"
    >
      <div className="flex items-center justify-between gap-3">
        <WarbandThumb url={photoUrl} alt={strings.photo.alt(model.name)} shape="square" />
        <div className="min-w-0 flex-1">
          <p className="text-bone-100 font-semibold truncate">{modelDisplayName(model)}</p>
          <p className="text-bone-300 text-sm truncate">{unitTypeLabel}</p>
        </div>
        <div className="text-right shrink-0 flex flex-col items-end gap-1">
          <p className="text-bone-300 text-sm">{model.xp} XP</p>
          {badge && (
            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-blood-600 text-on-danger">{badge}</span>
          )}
          {model.injuries.length > 0 && (
            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-ink-800 text-bone-300 border border-ink-700">
              {model.injuries.length} injur{model.injuries.length === 1 ? 'y' : 'ies'}
            </span>
          )}
        </div>
      </div>

      {/* §5.3: the profile block is reused everywhere a statline appears, and a
          roster row collapses it. Rows previously showed no characteristics at
          all, so checking a warrior's Toughness while deploying meant opening
          him. */}
      <div className="mt-3 overflow-x-auto">
        <ProfileBlock stats={model.stats} variant="collapsed" />
      </div>

      <LoadoutLines
        weapons={model.equipment.map((e) => e.name)}
        skills={model.skills}
        rules={getUnitSpecialRules(warbandType, unitTypeLabel).map((r) => r.name)}
      />
    </Link>
  );
}

/**
 * A henchmen group, with its members listed out beneath it.
 *
 * The rules treat a group as one entity — shared characteristics, one
 * Experience total, everyone advances together — so the data holds a count
 * rather than N records. But "4x Swordsman" on a card doesn't read like four
 * bodies on the table, which is what you're actually counting when you deploy
 * or work out who's left. The members are therefore listed individually, while
 * anything you can *edit* stays on the group.
 */
function HenchmenGroupCard({
  warbandId,
  warbandType,
  group,
  photoUrl,
}: {
  warbandId: string;
  warbandType: string;
  group: HenchmenGroup;
  photoUrl?: string;
}) {
  return (
    <div className="rounded-lg bg-ink-900 border border-ink-800 hover:border-ink-700 transition-colors">
      <Link to={`/warbands/${warbandId}/henchmen/${group.id}`} className="block p-4">
        <div className="flex items-center justify-between gap-3">
          {/* One photo for the group, like the statline: the rules treat them as
              one entity and they are usually painted as a matched set. */}
          <WarbandThumb url={photoUrl} alt={strings.photo.alt(group.groupName)} shape="square" />
          <div className="min-w-0 flex-1">
            <p className="text-bone-100 font-semibold truncate">{group.groupName}</p>
            <p className="text-bone-300 text-sm truncate">
              {group.count}x {group.unitType}
            </p>
          </div>
          <p className="text-bone-300 text-sm shrink-0">{strings.roster.xpEach(group.xp)}</p>
        </div>

        {/* One line for the group: the rules give every member the same
            characteristics, so repeating it per body would be nine identical
            numbers times four. */}
        <div className="mt-3 overflow-x-auto">
          <ProfileBlock stats={group.stats} variant="collapsed" />
        </div>

        <LoadoutLines
          weapons={group.equipment.map((e) => e.name)}
          rules={getUnitSpecialRules(warbandType, group.unitType).map((r) => r.name)}
        />
      </Link>

      {group.count > 0 && (
        <ul className="px-4 pb-3 pt-0 space-y-1 border-t border-ink-800/60 mt-1">
          {Array.from({ length: group.count }, (_, i) => (
            <li key={i} className="flex items-center gap-2 text-bone-300 text-sm pt-1">
              <span className="text-bone-400 text-xs tabular-nums w-5 shrink-0">{i + 1}.</span>
              <span className="truncate">{group.unitType}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * The rating-over-time chart (§18.3), collapsed under the rating figure.
 *
 * Its own component so the query only runs on the roster screen, and renders
 * nothing at all until there are two points to draw a line between — a warband
 * created moments ago has one, which is a dot, not a trend.
 */
function RatingHistory({ warbandId }: { warbandId: string }) {
  const { data: points } = useRatingHistoryQuery(warbandId);
  if (!points || points.length < 2) return null;
  return (
    <details className="border-t border-ink-800 pt-3">
      <summary className="min-h-[44px] flex items-center text-bone-300 text-sm font-semibold cursor-pointer select-none">
        {strings.roster.ratingHistoryTitle}
      </summary>
      <div className="pt-2">
        <RatingHistoryChart points={points} />
      </div>
    </details>
  );
}

/**
 * §28 — a warband of a list with a founding choice (the Tilean city-state) that
 * was made before the app asked for it. Shown until the choice is saved; it
 * can't be changed afterwards, so there is no edit control once set.
 */
function SubfactionPrompt({ warband, onSave }: { warband: Warband; onSave: (id: string) => void }) {
  const [choice, setChoice] = useState<string | undefined>(undefined);
  const definition = getWarbandDefinition(warband.warbandType);
  if (!definition?.subfactions?.length || warband.subfaction) return null;
  const label = subfactionLabel(definition);
  return (
    <Card as="section" gap="lg">
      <div className="space-y-1">
        <h2 className="text-bone-100 font-semibold">{strings.subfaction.rosterTitle(label)}</h2>
        <p className="text-bone-300 text-sm">{strings.subfaction.rosterIntro(label)}</p>
      </div>
      <SubfactionChoice definition={definition} value={choice} onChange={setChoice} name="roster-subfaction" hideLegend />
      <Button disabled={!choice} onClick={() => choice && onSave(choice)}>
        {strings.subfaction.rosterSave}
      </Button>
    </Card>
  );
}

/**
 * §35.3 — models removed from this warband on this device in the last 24
 * hours, each with Undo. Undo puts the model back where it was, equipment,
 * Experience and advances included, and saves at once.
 */
function RemovedModelsBanner({
  warbandId,
  onRestore,
}: {
  warbandId: string;
  onRestore: (patch: (current: Warband) => Partial<Warband>) => void;
}) {
  const [items, setItems] = useState<RemovedModel[]>(() => removedFor(warbandId));
  if (items.length === 0) return null;
  const drop = (id: string) => {
    forgetRemoved(id);
    setItems(removedFor(warbandId));
  };
  return (
    <div className="space-y-2">
      {items.map((r) => (
        <div
          key={r.model.id}
          role="status"
          className="flex flex-wrap items-center gap-3 rounded-lg border border-ink-700 bg-ink-900 p-3"
        >
          <p className="flex-1 min-w-0 text-bone-200 text-sm">{strings.modelDetail.removedBanner(r.name)}</p>
          <Button
            size="dense"
            fullWidth={false}
            onClick={() => {
              onRestore((current) => ({
                [r.listKey]: reinsert(current[r.listKey] as { id: string }[], r.model, r.index),
              }) as Partial<Warband>);
              drop(r.model.id);
            }}
          >
            {strings.modelDetail.removedUndo}
          </Button>
          <Button size="dense" variant="secondary" fullWidth={false} onClick={() => drop(r.model.id)}>
            {strings.modelDetail.removedDismiss}
          </Button>
        </div>
      ))}
    </div>
  );
}

export default function RosterScreen() {
  const { warbandId } = useParams<{ warbandId: string }>();
  const inProgress = useAppStore((state) => (warbandId ? state.battleSessions[warbandId] : undefined));
  const navigate = useNavigate();
  const { warband, loading } = useWarbandLookup(warbandId);
  const deleteWarband = useDeleteWarbandMutation();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // §42 — the optional answer to "why are you deleting it?".
  const [deleteReason, setDeleteReason] = useState<DeleteReason | null>(null);
  const [deleteNote, setDeleteNote] = useState('');
  const [confirmUndo, setConfirmUndo] = useState(false);
  const [sharingOpen, setSharing] = useState(false);
  // Named, not just flagged: "drops out of Grudge Season" is a consequence
  // someone can weigh; "is in a campaign" is not.
  const { data: campaigns } = useMyCampaignsQuery();
  const sharing = useWarbandSharing(warbandId);
  const ledgerCampaign = useWarbandCampaign(warbandId);
  const canUndo = useCanUndoLastBattle(warbandId);
  const undoLastBattle = useUndoLastBattleMutation();
  // Treasury figures are typed, so they're drafted and saved on request. The
  // roster's own actions (recruit, trade, delete) still write immediately.
  const { draft, update, dirty, save, saveNow, discard } = useWarbandDraft(warband);
  // One records fetch and one signing call for the whole roster, keyed by model
  // id -- see useRosterPhotos. Asking per row would be two requests per warrior.
  const photos = useRosterPhotos(warbandId);
  useUnsavedChangesWarning(dirty);
  // A warband built on a custom type needs that type in the registry before its
  // name, unit rules and health check resolve. Bundled types are ready at once;
  // a custom one (own or a stale reference) gates the screen briefly rather than
  // flashing a raw id and an empty check while it loads.
  const { ready: typeReady } = useEnsureWarbandType(warband?.warbandType);

  if (loading || (warband && !typeReady)) {
    return (
      <div className="min-h-full flex items-center justify-center">
        <p className="text-ink-faded">{strings.common.loading}</p>
      </div>
    );
  }
  if (!warband || !draft) {
    return <Navigate to="/warbands" replace />;
  }

  const campaignName = campaigns?.find((c) => c.id === sharing.campaignId)?.name ?? null;

  async function handleDelete() {
    if (!warband || deleteWarband.isPending) return;
    setDeleteError(null);
    try {
      // Await the write and only leave once it's actually gone — the old
      // fire-and-forget navigated away regardless, so a failed delete left the
      // warband in place with nothing but the generic connection banner to
      // explain it. On failure we stay on the page and show the real reason.
      await deleteWarband.mutateAsync({ id: warband.id, feedback: { reason: deleteReason, note: deleteNote } });
      navigate('/warbands', { replace: true });
    } catch (err) {
      setDeleteError(describeError(err));
    }
  }

  function handleUndo() {
    if (!warband) return;
    setConfirmUndo(false);
    undoLastBattle(warband.id);
  }

  return (
    <div className="min-h-full flex flex-col">
      <BackHeader
        title={warband.name}
        subtitle={getWarbandTypeLabel(warband.warbandType, warband.subfaction)}
        action={
          // §36.1 — visible without scrolling; the panel opens at the top.
          <HeaderAction
            Icon={Share2}
            label={strings.roster.card.button}
            onClick={() => setSharing((open) => !open)}
            aria-expanded={sharingOpen}
          />
        }
      />

      <main className="flex-1 px-4 py-6 space-y-6">
        {sharingOpen && (
          <ShareWarbandPanel
            warband={draft}
            visibility={sharing.visibility}
            onClose={() => setSharing(false)}
            onGoToSharing={() =>
              document.getElementById('warband-sharing')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }
          />
        )}

        {ledgerCampaign?.ledgerEnabled && (
          <Link className="inline-flex min-h-[48px] items-center font-semibold text-ember-400"
            to={campaignPath(ledgerCampaign.id, 'ledger') + '?warband=' + encodeURIComponent(warband.id)}>
            {strings.ledger.rosterLink}
          </Link>
        )}
        <RemovedModelsBanner warbandId={warband.id} onRestore={(patch) => saveNow(patch)} />

        <Card as="section" gap="lg">
          <label className="flex flex-col gap-1">
            <span className="text-bone-300 text-xs uppercase tracking-wide">{strings.roster.warbandNameLabel}</span>
            <input
              type="text"
              value={draft.name}
              autoComplete="off"
              onChange={(e) => update({ name: e.target.value })}
              // A blank name would leave the warband unlabelled everywhere;
              // fall back to the saved name rather than saving an empty one.
              onBlur={(e) => {
                const name = e.target.value.trim();
                update({ name: name || warband.name });
              }}
              className="min-h-[48px] w-full rounded-md bg-ink-900 border border-ink-700 px-3 text-bone-100 focus:outline-none focus:border-ember-500"
            />
          </label>
          <p className="text-ember-400 font-semibold">
            {strings.roster.ratingLabel}: {computeWarbandRating(draft)}
          </p>
          <div className="grid grid-cols-2 gap-3">
            <InlineNumberField
              label={strings.roster.goldLabel}
              value={draft.gold}
              onCommit={(gold) => update({ gold })}
            />
            <InlineNumberField
              label={strings.roster.shardsLabel}
              value={draft.wyrdstoneShards}
              onCommit={(wyrdstoneShards) => update({ wyrdstoneShards })}
            />
          </div>

          <RatingHistory warbandId={warband.id} />
        </Card>

        {/* Legality + housekeeping at a glance — reads the draft so a treasury
            or roster change is reflected before it's even saved. */}
        <SubfactionPrompt warband={draft} onSave={(subfaction) => saveNow({ subfaction })} />

        <WarbandHealthPanel warband={draft} />

        <WarbandPhotoEditor warbandId={warband.id} warbandName={warband.name} />

        {/* §40.3 — one way into a game: start one, or pick up the one this
            warband left half-way (same stage logic as the resume card). */}
        <Link
          to={`/warbands/${warband.id}/${
            !hasBattleProgress(inProgress) ? 'pre-battle' : inProgress?.wizard ? 'post-battle' : 'during-battle'
          }`}
          state={FROM_ROSTER}
          className={buttonClasses('primary')}
        >
          {inProgress?.wizard ? strings.play.resumePostBattle
            : hasBattleProgress(inProgress) ? strings.play.continueBattle : strings.battle.startBattleButton}
        </Link>

        {inProgress?.wizard && (
          <p className="text-center text-sm text-bone-300">
            {strings.play.resumeWizard(...wizardProgress(inProgress.wizard))}
          </p>
        )}

        <Link to={`/warbands/${warband.id}/trading`} className={buttonClasses('secondary')}>
          {strings.roster.visitTrading}
        </Link>

        <Link to={`/warbands/${warband.id}/print`} className={buttonClasses('secondary')}>
          {strings.print.rosterLink}
        </Link>

        <Link
          to={`/warbands/${warband.id}/post-battle`}
          state={FROM_ROSTER}
          className="block text-center w-full min-h-[40px] leading-[40px] text-bone-300 text-sm"
        >
          {strings.postBattle.startButton}
        </Link>

        {canUndo &&
          (confirmUndo ? (
            <ConfirmAction
              prompt={strings.postBattle.undoConfirm}
              action={strings.postBattle.undoLastBattle}
              onConfirm={handleUndo}
              onCancel={() => setConfirmUndo(false)}
            />
          ) : (
            <Button variant="secondary" onClick={() => setConfirmUndo(true)}>
              {strings.postBattle.undoLastBattle}
            </Button>
          ))}

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <SectionHeading>{strings.roster.heroesSection}</SectionHeading>
            <Link to={`/warbands/${warband.id}/add-hero`} className="inline-flex items-center min-h-[44px] text-ember-400 text-sm font-semibold">
              {strings.roster.addHero}
            </Link>
          </div>
          {warband.heroes.length === 0 && <p className="text-bone-300 text-sm">{strings.roster.noHeroes}</p>}
          <div className="space-y-2">
            {warband.heroes.map((hero) => (
              <ModelRow
                key={hero.id}
                to={`/warbands/${warband.id}/hero/${hero.id}`}
                model={hero}
                warbandType={warband.warbandType}
                photoUrl={photos[hero.id]}
              />
            ))}
          </div>
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <SectionHeading>{strings.roster.henchmenSection}</SectionHeading>
            <Link to={`/warbands/${warband.id}/add-henchmen`} className="inline-flex items-center min-h-[44px] text-ember-400 text-sm font-semibold">
              {strings.roster.addHenchmen}
            </Link>
          </div>
          {warband.henchmenGroups.length === 0 && (
            <p className="text-bone-300 text-sm">{strings.roster.noHenchmen}</p>
          )}
          <div className="space-y-2">
            {warband.henchmenGroups.map((group) => (
              <HenchmenGroupCard
                key={group.id}
                warbandId={warband.id}
                warbandType={warband.warbandType}
                group={group}
                photoUrl={photos[group.id]}
              />
            ))}
          </div>
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <SectionHeading>{strings.roster.hiredSwordsSection}</SectionHeading>
            <Link to={`/warbands/${warband.id}/add-hired-sword`} className="inline-flex items-center min-h-[44px] text-ember-400 text-sm font-semibold">
              {strings.roster.addHiredSword}
            </Link>
          </div>
          {warband.hiredSwords.length === 0 && (
            <p className="text-bone-300 text-sm">{strings.roster.noHiredSwords}</p>
          )}
          <div className="space-y-2">
            {warband.hiredSwords.map((sword) => (
              <ModelRow
                key={sword.id}
                to={`/warbands/${warband.id}/hired-sword/${sword.id}`}
                model={sword}
                warbandType={warband.warbandType}
                photoUrl={photos[sword.id]}
              />
            ))}
          </div>
        </section>

        <WarbandAwards warbandId={warband.id} />

        <ShareNudgeCard warbandId={warband.id} />

        <WarbandSharingCard warbandId={warband.id} />

        {/* Opens in place rather than as a dialog — see ConfirmByTyping. */}
        {!confirmingDelete ? (
          <Button variant="danger" onClick={() => setConfirmingDelete(true)}>
            {strings.roster.deleteWarband}
          </Button>
        ) : (
          <div className="space-y-4">
            <DeleteReasonPicker
              reason={deleteReason}
              note={deleteNote}
              onReason={setDeleteReason}
              onNote={setDeleteNote}
              disabled={deleteWarband.isPending}
            />
            <ConfirmByTyping
              phrase={warband.name}
              label={strings.roster.deleteWarbandTypeLabel(warband.name)}
              action={strings.roster.deleteWarbandAction}
              onConfirm={handleDelete}
              // Only when there is a second party to warn about. A checkbox on
              // a standalone warband would be a tick-box for its own sake, and
              // ticking things for their own sake is how people learn to tick
              // without reading.
              acknowledge={
                campaignName ? strings.roster.deleteWarbandCampaignAck(campaignName) : undefined
              }
              impact={
                <>
                  <p>{strings.roster.deleteWarbandImpact(countModels(warband), campaignName)}</p>
                  <p>{strings.roster.deleteWarbandKeeps}</p>
                  <p className="text-bone-400">{strings.roster.deleteWarbandRecoverable}</p>
                </>
              }
            />
            {deleteError && (
              <p role="alert" className="text-danger text-sm">
                {deleteError}
              </p>
            )}
            <button
              type="button"
              onClick={() => {
                setConfirmingDelete(false);
                setDeleteError(null);
                setDeleteReason(null);
                setDeleteNote('');
              }}
              className="w-full min-h-[44px] rounded-md text-bone-300 text-sm"
            >
              {strings.roster.deleteWarbandCancel}
            </button>
          </div>
        )}

        <SaveBar dirty={dirty} onSave={save} onDiscard={discard} />
      </main>
    </div>
  );
}
