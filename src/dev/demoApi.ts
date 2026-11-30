import { computeWarbandRating } from '../lib/rating';
import { ConcurrencyError } from '../api/errors';
import type { CampaignWarbandRow, WarbandRecord } from '../api/warbands';
import {
  BattleRecord,
  BtbObjective,
  Campaign,
  CampaignMember,
  CampaignSummary,
  PublicWarbandRow,
  Warband,
  WarbandVisibility,
} from '../types';
import { DemoDatabase, DemoWarbandRow, generateDemoDatabase, ratingOf } from './demoData';
import type { CustomWarbandType, CustomWarbandTypeSummary } from '../api/customWarbands';
import { WarbandDefinition } from '../data/types';
import { getWarbandDefinition } from '../data/warbandRegistry';
import { CUSTOM_ID_PREFIX, cloneWarbandDefinition } from '../lib/customWarband';
import { activityWindow, ACTIVITY_REF, type ActivityItem } from '../lib/activityKinds';

/**
 * The demo stand-in for `src/api`. Same signatures, same return shapes, backed
 * by the in-memory database from {@link ./demoData} instead of Supabase.
 *
 * Writes land in that in-memory copy and survive until the page reloads. They
 * are implemented rather than blocked because a demo where every button throws
 * tells you nothing about what the screens do — and because a write that fell
 * through to Supabase would be the one outcome this mode exists to prevent.
 *
 * Deliberately imports nothing from `src/api` but types and `ConcurrencyError`,
 * so there is no import cycle: the API modules import this one, not the reverse.
 * Anything the API layer composes from smaller calls — standings, for instance,
 * which is members plus campaign warbands — needs no entry here, because the
 * calls it composes are themselves intercepted.
 */

let cached: DemoDatabase | null = null;

function db(): DemoDatabase {
  if (!cached) cached = generateDemoDatabase();
  return cached;
}

/** The signed-in account while demo mode is on. */
export function demoViewer(): { id: string; displayName: string; email: string } {
  const database = db();
  const user = database.users.find((u) => u.id === database.viewerId)!;
  return { id: user.id, displayName: user.displayName, email: 'demo@example.invalid' };
}

function displayName(userId: string): string {
  return db().users.find((u) => u.id === userId)?.displayName ?? '';
}

function toRecord(row: DemoWarbandRow): WarbandRecord {
  return {
    warband: row.warband,
    updatedAt: row.updatedAt,
    hasSnapshot: row.previous !== null,
    campaignId: row.campaignId,
    visibility: row.visibility,
  };
}

/** Mirrors the real update path, which stamps `updated_at` on every write. */
function touch(row: DemoWarbandRow): void {
  row.updatedAt = new Date().toISOString();
}

function ownedRow(id: string, ownerId: string): DemoWarbandRow | undefined {
  return db().warbands.find((w) => w.id === id && w.ownerId === ownerId);
}

// --- campaigns -------------------------------------------------------------

export async function fetchMyCampaigns(userId: string): Promise<Campaign[]> {
  const database = db();
  return database.memberships
    .filter((m) => m.userId === userId)
    .sort((a, b) => a.joinedAt.localeCompare(b.joinedAt))
    .map((m) => database.campaigns.find((c) => c.id === m.campaignId))
    .filter((c): c is Campaign => c !== undefined);
}

export async function fetchCampaignSummaries(userId: string): Promise<CampaignSummary[]> {
  const database = db();
  return database.memberships
    .filter((m) => m.userId === userId)
    .sort((a, b) => a.joinedAt.localeCompare(b.joinedAt))
    .flatMap((m) => {
      const campaign = database.campaigns.find((c) => c.id === m.campaignId);
      if (!campaign) return [];
      return [
        {
          campaign,
          role: m.role,
          memberCount: database.memberships.filter((x) => x.campaignId === campaign.id).length,
          battleCount: database.battles.filter((b) => b.campaignId === campaign.id).length,
          myWarbandCount: database.warbands.filter(
            (w) => w.campaignId === campaign.id && w.ownerId === userId,
          ).length,
        },
      ];
    });
}

/** Same check the real API runs against migration 0044's unique index —
 * mirrored here so demo mode exercises the same "taken" path for real. */
export async function isCampaignNameAvailable(
  ownerId: string,
  name: string,
  excludeCampaignId?: string,
): Promise<boolean> {
  const trimmed = name.trim();
  if (!trimmed) return true;
  return !db().campaigns.some(
    (c) =>
      c.createdBy === ownerId &&
      c.id !== excludeCampaignId &&
      c.name.trim().toLowerCase() === trimmed.toLowerCase(),
  );
}

/** Mirrors migration 0044's unique-violation shape (`code: '23505'`), so
 * `describeError()` classifies a demo-mode collision the same way it would
 * a real one. */
class DemoDuplicateNameError extends Error {
  code = '23505';
  constructor() {
    super('duplicate key value violates unique constraint "campaigns_created_by_name_idx"');
  }
}

export async function createCampaign(name: string, usesBtb: boolean): Promise<Campaign> {
  const database = db();
  if (!(await isCampaignNameAvailable(database.viewerId, name))) throw new DemoDuplicateNameError();
  const campaign: Campaign = {
    id: `demo-campaign-new-${database.campaigns.length}`,
    name,
    usesBTB: usesBtb,
    visibility: 'private',
    joinCode: `MRDH-NEW${database.campaigns.length}`,
    createdBy: database.viewerId,
    notes: '',
    pinnedAnnouncement: null,
    pinnedAnnouncementAt: null,
    houseRules: {},
    concludedAt: null,
  };
  database.campaigns.push(campaign);
  // The RPC adds the creator as leader in the same transaction; so does this.
  database.memberships.push({
    campaignId: campaign.id,
    userId: database.viewerId,
    role: 'campaign_leader',
    joinedAt: new Date().toISOString(),
  });
  return campaign;
}

export async function updateCampaign(
  campaign: Campaign, changes?: import('../api/campaign').CampaignSettingsPatch,
): Promise<Campaign> {
  const database = db();
  const index = database.campaigns.findIndex((c) => c.id === campaign.id);
  const current = database.campaigns[index];
  if (!current) throw new Error('No such campaign.');
  const name = changes ? changes.name : campaign.name;
  if (name !== undefined && !(await isCampaignNameAvailable(current.createdBy, name, current.id))) {
    throw new DemoDuplicateNameError();
  }
  const next = changes ? { ...current, ...changes } : {
    ...current, name: campaign.name, notes: campaign.notes, usesBTB: campaign.usesBTB, visibility: campaign.visibility,
  };
  if (changes?.ledgerEnabled === true && !current.ledgerEnabled) {
    next.ledgerEnabledAt = new Date().toISOString();
    next.ledgerEnabledBy = database.viewerId;
  } else if (changes?.ledgerEnabled === false && current.ledgerEnabled) {
    next.ledgerDisabledAt = new Date().toISOString();
  }
  database.campaigns[index] = next;
  return next;
}

export async function setCampaignAnnouncement(
  campaignId: string,
  text: string | null,
): Promise<Campaign> {
  const database = db();
  const campaign = database.campaigns.find((c) => c.id === campaignId);
  if (!campaign) throw new Error('No such campaign.');
  campaign.pinnedAnnouncement = text;
  campaign.pinnedAnnouncementAt = text ? new Date().toISOString() : null;
  return { ...campaign };
}

export async function setCampaignHouseRules(
  campaignId: string,
  houseRules: Record<string, boolean>,
): Promise<Campaign> {
  const database = db();
  const campaign = database.campaigns.find((c) => c.id === campaignId);
  if (!campaign) throw new Error('No such campaign.');
  campaign.houseRules = houseRules;
  return { ...campaign };
}

export async function setCampaignConcluded(
  campaignId: string,
  concluded: boolean,
): Promise<Campaign> {
  const database = db();
  const campaign = database.campaigns.find((c) => c.id === campaignId);
  if (!campaign) throw new Error('No such campaign.');
  campaign.concludedAt = concluded ? new Date().toISOString() : null;
  return { ...campaign };
}

export async function joinCampaignByCode(code: string): Promise<string> {
  const database = db();
  const normalised = code.trim().toUpperCase();
  const campaign = database.campaigns.find((c) => c.joinCode?.toUpperCase() === normalised);
  if (!campaign) throw new Error('No campaign found for that code.');
  const already = database.memberships.some(
    (m) => m.campaignId === campaign.id && m.userId === database.viewerId,
  );
  if (!already) {
    database.memberships.push({
      campaignId: campaign.id,
      userId: database.viewerId,
      role: 'player',
      joinedAt: new Date().toISOString(),
    });
  }
  return campaign.id;
}

export async function regenerateJoinCode(campaignId: string): Promise<string> {
  const campaign = db().campaigns.find((c) => c.id === campaignId);
  if (!campaign) throw new Error('Campaign not found.');
  campaign.joinCode = `MRDH-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  return campaign.joinCode;
}

export async function fetchCampaignMembers(campaignId: string): Promise<CampaignMember[]> {
  return db()
    .memberships.filter((m) => m.campaignId === campaignId)
    .sort((a, b) => a.joinedAt.localeCompare(b.joinedAt))
    .map((m) => ({
      userId: m.userId,
      role: m.role,
      joinedAt: m.joinedAt,
      displayName: displayName(m.userId),
    }));
}

export async function removeCampaignMember(campaignId: string, userId: string): Promise<void> {
  const database = db();
  // Same rule the 0010 trigger enforces, so the demo can exercise the refusal.
  const leaving = database.memberships.find(
    (m) => m.campaignId === campaignId && m.userId === userId,
  );
  const others = database.memberships.filter(
    (m) => m.campaignId === campaignId && m.userId !== userId,
  );
  if (leaving?.role === 'campaign_leader' && others.length > 0
      && !others.some((m) => m.role === 'campaign_leader')) {
    throw new Error('Transfer leadership before leaving: this campaign would have no leader.');
  }
  database.memberships = database.memberships.filter(
    (m) => !(m.campaignId === campaignId && m.userId === userId),
  );
  // Their warbands leave the campaign with them, as the cascade does.
  for (const row of database.warbands) {
    if (row.campaignId === campaignId && row.ownerId === userId) row.campaignId = null;
  }
}

// --- warbands --------------------------------------------------------------

export async function fetchWarbands(ownerId: string): Promise<WarbandRecord[]> {
  return db()
    .warbands.filter((w) => w.ownerId === ownerId)
    .map(toRecord);
}

export async function insertWarband(ownerId: string, warband: Warband): Promise<WarbandRecord> {
  const row: DemoWarbandRow = {
    id: warband.id,
    ownerId,
    campaignId: null,
    visibility: 'private',
    updatedAt: new Date().toISOString(),
    previous: null,
    warband,
  };
  db().warbands.push(row);
  return toRecord(row);
}

export async function updateWarband(
  id: string,
  ownerId: string,
  warband: Warband,
  expectedUpdatedAt: string,
): Promise<WarbandRecord> {
  const row = ownedRow(id, ownerId);
  if (!row) throw new Error('Warband not found.');
  // The real update matches on `updated_at`; keeping the check here means the
  // stale-save path can be exercised in demo mode too.
  if (row.updatedAt !== expectedUpdatedAt) throw new ConcurrencyError();
  row.warband = warband;
  touch(row);
  return toRecord(row);
}

export async function commitBattleUpdate(
  id: string,
  ownerId: string,
  previousWarband: Warband,
  newWarband: Warband,
  expectedUpdatedAt: string,
): Promise<WarbandRecord> {
  const row = ownedRow(id, ownerId);
  if (!row) throw new Error('Warband not found.');
  if (row.updatedAt !== expectedUpdatedAt) throw new ConcurrencyError();
  row.previous = previousWarband;
  row.warband = newWarband;
  touch(row);
  return toRecord(row);
}

export async function undoLastBattle(id: string, ownerId: string): Promise<WarbandRecord | null> {
  const row = ownedRow(id, ownerId);
  if (!row) throw new Error('Warband not found.');
  if (!row.previous) return null;
  row.warband = row.previous;
  row.previous = null;
  touch(row);
  return toRecord(row);
}

export async function deleteWarband(id: string, ownerId: string): Promise<void> {
  const database = db();
  database.warbands = database.warbands.filter((w) => !(w.id === id && w.ownerId === ownerId));
}

export async function setWarbandCampaign(
  id: string,
  ownerId: string,
  campaignId: string | null,
): Promise<void> {
  const row = ownedRow(id, ownerId);
  // Doesn't touch `updatedAt` — entering a campaign isn't a roster change, and
  // the real one deliberately sits outside the concurrency check.
  if (row) row.campaignId = campaignId;
}

export async function setWarbandVisibility(
  id: string,
  ownerId: string,
  visibility: WarbandVisibility,
): Promise<void> {
  const row = ownedRow(id, ownerId);
  if (row) row.visibility = visibility;
}

export async function fetchCampaignLedger(
  campaignId: string, { warbandId, before, limit = 20 }: { warbandId?: string; before?: string; limit?: number },
): Promise<import('../api/ledger').LedgerEntry[]> {
  const database = db();
  const campaign = database.campaigns.find((item) => item.id === campaignId);
  if (!campaign) return [];
  const isMember = (id: string) => database.memberships.some(
    (member) => member.campaignId === id && member.userId === database.viewerId,
  );
  const canReadCampaign = campaign.visibility === 'public' || isMember(campaignId);
  const [time, cursorId] = before?.split('|') ?? [];
  return database.ledger.filter((entry) => {
    if (entry.campaign_id !== campaignId || (warbandId && entry.warband_id !== warbandId)) return false;
    if (time && !(entry.last_at < time || (entry.last_at === time && entry.id < Number(cursorId)))) return false;
    const warband = database.warbands.find((row) => row.id === entry.warband_id);
    if (!warband) return false;
    const owner = warband.ownerId === database.viewerId;
    const canReadWarband = owner || warband.visibility === 'public' || (warband.campaignId && isMember(warband.campaignId));
    return canReadWarband && (owner || (campaign.ledgerEnabled && canReadCampaign));
  }).slice(0, limit);
}

export async function fetchCampaignWarbands(campaignId: string): Promise<CampaignWarbandRow[]> {
  return db()
    .warbands.filter((w) => w.campaignId === campaignId)
    .map((w) => ({
      id: w.id,
      ownerId: w.ownerId,
      name: w.warband.name,
      warbandType: w.warband.warbandType,
      rating: ratingOf(w),
      playerName: displayName(w.ownerId),
    }))
    .sort((a, b) => b.rating - a.rating);
}

export async function fetchPublicWarbands(
  cursor = 0,
): Promise<{ rows: PublicWarbandRow[]; nextCursor: number | null }> {
  const all = db()
    .warbands.filter((w) => w.visibility === 'public')
    .map((w) => ({
      id: w.id,
      ownerId: w.ownerId,
      name: w.warband.name,
      warbandType: w.warband.warbandType,
      playerName: displayName(w.ownerId),
      rating: ratingOf(w),
    }))
    // Same tie-break as the real query, so paging behaves identically.
    .sort((a, b) => b.rating - a.rating || a.id.localeCompare(b.id));
  const rows = all.slice(cursor, cursor + 24);
  return { rows, nextCursor: cursor + rows.length >= all.length ? null : cursor + rows.length };
}

export async function fetchSharedWarband(id: string): Promise<Warband | null> {
  return db().warbands.find((w) => w.id === id)?.warband ?? null;
}

export async function fetchWarbandVisibility(id: string): Promise<WarbandVisibility | null> {
  return db().warbands.find((w) => w.id === id)?.visibility ?? null;
}

export async function fetchWarbandOwnerName(id: string): Promise<string> {
  const owner = db().warbands.find((w) => w.id === id)?.ownerId;
  return owner ? displayName(owner) : '';
}

// --- battles ---------------------------------------------------------------

export async function fetchBattles(campaignId: string): Promise<BattleRecord[]> {
  return db()
    .battles.filter((b) => b.campaignId === campaignId)
    .map((b) => b.battle);
}

export async function fetchPersonalBattles(userId: string): Promise<BattleRecord[]> {
  return db()
    .battles.filter((b) => b.campaignId === null && b.ownerId === userId)
    .map((b) => b.battle);
}

export async function insertBattle(
  campaignId: string | null,
  reportedBy: string,
  battle: BattleRecord,
): Promise<BattleRecord> {
  db().battles.push({ campaignId, ownerId: reportedBy, battle });
  return battle;
}

// --- objectives ------------------------------------------------------------

// Not part of the generated set: a BTB objective is secret by the rules, so
// there is nothing to look at until one is written. Kept in a map so the
// objective editor still round-trips.
const objectives = new Map<string, BtbObjective>();

export async function fetchObjective(warbandId: string): Promise<BtbObjective | null> {
  return objectives.get(warbandId) ?? null;
}

export async function saveObjective(
  warbandId: string,
  _ownerId: string,
  patch: Omit<BtbObjective, 'id' | 'warbandId'>,
): Promise<BtbObjective> {
  const objective: BtbObjective = { id: `demo-objective-${warbandId}`, warbandId, ...patch };
  objectives.set(warbandId, objective);
  return objective;
}

export async function deleteObjective(warbandId: string): Promise<void> {
  objectives.delete(warbandId);
}

// --- issue reports & admin --------------------------------------------------

// Seeded with a couple of plausible reports so the inbox isn't an empty state
// the first time it's opened — the screen's job is triaging a queue, and an
// empty queue shows none of that.
const issues: {
  id: string;
  reporterId: string | null;
  path: string;
  message: string;
  context: Record<string, unknown>;
  appVersion: string;
  userAgent: string;
  status: 'open' | 'triaged' | 'closed';
  adminNotes: string;
  publicSummary: string;
  fixedPostedAt: string | null;
  createdAt: string;
}[] = [
  {
    id: 'demo-issue-1',
    reporterId: 'demo-user-3',
    path: '/warbands/demo-wb-3-0/hero/demo-wb-3-0-hero-0',
    message: 'The Necromancer has no spells listed, but he is a wizard.',
    context: { warbandType: 'undead', unitType: 'Necromancer' },
    appVersion: '1.0.0',
    userAgent: 'Mozilla/5.0 (Linux; Android 14)',
    status: 'open',
    adminNotes: '',
    publicSummary: '',
    fixedPostedAt: null,
    createdAt: new Date(2026, 7, 1, 19, 24).toISOString(),
  },
  {
    id: 'demo-issue-2',
    reporterId: null,
    path: '/rules/weapons-armour',
    message: 'Gromril weapons show no price. Is that intentional?',
    context: { ruleId: 'weapons-armour' },
    appVersion: '1.0.0',
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5)',
    status: 'triaged',
    adminNotes: '',
    publicSummary: '',
    fixedPostedAt: null,
    createdAt: new Date(2026, 6, 28, 9, 10).toISOString(),
  },
];

/**
 * Pads the inbox past one page.
 *
 * Two reports show the row layout but not the screen's actual job: a queue you
 * page through and triage. Without more than `ISSUE_PAGE_SIZE` of them the
 * pagination cannot be seen at all, let alone checked.
 */
const FILLER = [
  'Halfling Scouts cost 25 gc in the book, 30 here.',
  'The trading post lets me buy a second brace of pistols.',
  'Rout test wording is cut off on a small phone.',
  'Exploration result 66 does not mention the Catacombs re-roll.',
  'Sisters of Sigmar cannot take Sigmarite warhammers in the shop.',
  'Wyrdstone price for 8+ shards looks wrong at 13-15 models.',
  'Skill picker offers Weapons Training to a henchman group.',
  'The undo button stays enabled after a reload.',
  'Campaign standings show my warband twice.',
  'Ogre Bodyguard upkeep is not deducted post-battle.',
];
for (let i = 0; i < 28; i += 1) {
  issues.push({
    id: `demo-issue-filler-${i}`,
    reporterId: i % 3 === 0 ? null : `demo-user-${(i % 12) + 1}`,
    path: i % 2 === 0 ? `/warbands/demo-wb-${i % 8}-0` : '/rules/trading',
    message: FILLER[i % FILLER.length],
    context: i % 2 === 0 ? { warbandType: 'reiklanders' } : { ruleId: 'trading' },
    appVersion: '1.0.0',
    userAgent: i % 2 === 0 ? 'Mozilla/5.0 (Linux; Android 14)' : 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5)',
    // Mostly open, so the default filter is the one worth paging.
    status: i % 7 === 0 ? 'closed' : i % 5 === 0 ? 'triaged' : 'open',
    adminNotes: '',
    publicSummary: '',
    fixedPostedAt: null,
    createdAt: new Date(2026, 6, 27 - Math.floor(i / 2), 8 + (i % 12), i % 60).toISOString(),
  });
}

export async function insertIssueReport(report: {
  reporterId: string | null;
  path: string;
  message: string;
  context: Record<string, unknown>;
  appVersion: string;
  userAgent: string;
}): Promise<void> {
  issues.unshift({
    id: `demo-issue-${issues.length + 1}`,
    ...report,
    status: 'open',
    adminNotes: '',
    publicSummary: '',
    fixedPostedAt: null,
    createdAt: new Date().toISOString(),
  });
}

/** The demo viewer is an admin, so the screen can be opened without granting
 * anyone real access. Nothing here touches the live `admins` table. */
export async function fetchIsAdmin(userId: string): Promise<boolean> {
  return userId === db().viewerId;
}

export async function fetchIssueReports(status: string, cursor = 0) {
  seedDemoReplies();
  const users = db().users;
  const all = issues
    .filter((r) => status === 'all' || r.status === status)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((r) => ({
      ...r,
      reporterName: r.reporterId ? users.find((u) => u.id === r.reporterId)?.displayName ?? null : null,
    }));
  const rows = all.slice(cursor, cursor + 25);
  return { rows, nextCursor: cursor + rows.length >= all.length ? null : cursor + rows.length };
}

/** Mirrors the 0073 trigger: closed + non-empty summary + not yet posted →
 * "posted" (nothing is sent anywhere in demo mode). */
export async function updateIssue(
  id: string,
  patch: { status?: 'open' | 'triaged' | 'closed'; publicSummary?: string },
): Promise<void> {
  const issue = issues.find((i) => i.id === id);
  if (!issue) return;
  if (patch.status) issue.status = patch.status;
  if (patch.publicSummary !== undefined) issue.publicSummary = patch.publicSummary.trim();
  if (issue.status === 'closed' && issue.publicSummary !== '' && issue.fixedPostedAt === null) {
    issue.fixedPostedAt = new Date().toISOString();
  }
}

export async function updateIssueStatus(id: string, status: 'open' | 'triaged' | 'closed'): Promise<void> {
  return updateIssue(id, { status });
}

// §41 — replies. In memory like everything else here. The demo viewer is the
// admin *and* a reporter: one report of theirs is seeded with an unread reply so
// the avatar dot and the Your reports screen have something to show.
const issueReplies: { id: string; issueId: string; authorId: string; body: string; createdAt: string; readAt: string | null }[] = [];
let demoRepliesSeeded = false;
function seedDemoReplies() {
  if (demoRepliesSeeded) return;
  demoRepliesSeeded = true;
  const viewerId = db().viewerId;
  issues.unshift({
    id: 'demo-issue-own',
    reporterId: viewerId,
    path: '/warbands/demo-wb-0-0',
    message: 'Rolling a spell I already know only re-rolls — the rules let me lower its difficulty instead.',
    context: {},
    appVersion: '1.0.0',
    userAgent: 'Mozilla/5.0 (Linux; Android 14)',
    status: 'triaged',
    adminNotes: '',
    publicSummary: '',
    fixedPostedAt: null,
    createdAt: new Date(2026, 9, 31, 22, 3).toISOString(),
  });
  issueReplies.push({
    id: 'demo-reply-1',
    issueId: 'demo-issue-own',
    authorId: viewerId,
    body: 'Thanks — you are right. This is fixed and will be in the next update.',
    createdAt: new Date(2026, 10, 4, 10, 0).toISOString(),
    readAt: null,
  });
}

export async function fetchIssueReplies(issueIds: string[]) {
  seedDemoReplies();
  return issueReplies
    .filter((r) => issueIds.includes(r.issueId))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map(({ authorId: _a, ...r }) => r);
}

export async function insertIssueReply(issueId: string, authorId: string, body: string): Promise<void> {
  seedDemoReplies();
  const issue = issues.find((i) => i.id === issueId);
  if (!issue?.reporterId) throw new Error('This report was filed anonymously and cannot be answered.');
  issueReplies.push({
    id: `demo-reply-${issueReplies.length + 1}`,
    issueId,
    authorId,
    body,
    createdAt: new Date().toISOString(),
    readAt: null,
  });
}

export async function fetchMyIssueReports() {
  seedDemoReplies();
  const viewerId = db().viewerId;
  return issues
    .filter((i) => i.reporterId === viewerId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((i) => ({
      id: i.id,
      message: i.message,
      path: i.path,
      status: i.status,
      createdAt: i.createdAt,
      replies: issueReplies
        .filter((r) => r.issueId === i.id)
        .map(({ authorId: _a, ...r }) => r),
    }));
}

export async function fetchMyUnreadReplyCount(): Promise<number> {
  const reports = await fetchMyIssueReports();
  return reports.reduce((n, r) => n + r.replies.filter((rp) => !rp.readAt).length, 0);
}

export async function markMyIssueRepliesRead(issueId: string): Promise<void> {
  const now = new Date().toISOString();
  for (const r of issueReplies) if (r.issueId === issueId && !r.readAt) r.readAt = now;
}

/** Counted off the generated database, so the numbers move when you click
 * around rather than being a fixed decoration. */
export async function fetchAdminStats() {
  const database = db();
  const types = new Map<string, number>();
  for (const row of database.warbands) {
    types.set(row.warband.warbandType, (types.get(row.warband.warbandType) ?? 0) + 1);
  }

  const signups = Array.from({ length: 30 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (29 - i));
    return { day: d.toISOString().slice(0, 10), count: (i * 7) % 5 };
  });

  return {
    users: database.users.length,
    warbands: database.warbands.length,
    public_warbands: database.warbands.filter((w) => w.visibility === 'public').length,
    campaigns: database.campaigns.length,
    battles: database.battles.length,
    open_issues: issues.filter((i) => i.status === 'open').length,
    unconfirmed_users: database.users.filter(
      (u, i) => !demoAuthHealth(i, database.warbands.filter((w) => w.ownerId === u.id).length, '').emailConfirmed,
    ).length,
    // Presence — synthetic online counts for the demo dashboard.
    active_today: Math.max(1, Math.round(database.users.length * 0.4)),
    active_7d: Math.max(1, Math.round(database.users.length * 0.7)),
    // §23.3 rolling growth — synthetic, mirroring the Discord-influx story.
    new_users_7d: 11,
    new_users_30d: 18,
    new_users_prev_7d: 4,
    warband_types: [...types.entries()]
      .map(([type, count]) => ({ type, count }))
      .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type)),
    signups,
  };
}

// --- §23 growth analytics (demo) -------------------------------------------

// §10.3.1 — demo campaigns always have an active leader, so nothing is claimable.
export async function fetchClaimableCampaigns() {
  return [] as { campaignId: string; campaignName: string; leadersLastSeen: string | null }[];
}

export async function claimCampaignLeadership(_campaignId: string) {
  return false;
}

export async function fetchTimeToActivation(days = 90) {
  return {
    days,
    cohort: 18,
    warband: { reached: 14, median_hours: 0.4 },
    battle: { reached: 6, median_hours: 52.5 },
  };
}

export async function fetchActivationFunnel() {
  const d = db();
  const withWarband = new Set(d.warbands.map((w) => w.ownerId));
  const inCampaign = new Set(d.warbands.filter((w) => w.campaignId).map((w) => w.ownerId));
  const battled = new Set(d.battles.map((b) => b.ownerId));
  return [
    { stage: 'registered', ordinal: 1, n: d.users.length },
    { stage: 'created_warband', ordinal: 2, n: withWarband.size },
    { stage: 'entered_campaign', ordinal: 3, n: inCampaign.size },
    { stage: 'ran_battle', ordinal: 4, n: battled.size },
  ];
}

export async function fetchActivitySeries(days = 30) {
  return Array.from({ length: days }, (_, i) => {
    const dt = new Date();
    dt.setDate(dt.getDate() - (days - 1 - i));
    return {
      day: dt.toISOString().slice(0, 10),
      signups: (i * 7) % 5,
      warbands: (i * 5) % 6,
      battles: (i * 3) % 4,
    };
  });
}

/** §4.9.9 — plausible, deterministic activity: busier at weekends, more edits
 * than anything else, campaigns a trickle. */
export async function fetchActivityBreakdown(bucket: 'day' | 'week', count: number) {
  const step = bucket === 'day' ? 1 : 7;
  const end = new Date();
  if (bucket === 'week') end.setDate(end.getDate() - ((end.getDay() + 6) % 7));
  const buckets = Array.from({ length: count }, (_, i) => {
    const dt = new Date(end);
    dt.setDate(dt.getDate() - (count - 1 - i) * step);
    return dt.toISOString().slice(0, 10);
  });
  const wave = (i: number, base: number, spread: number) => {
    const weekend = bucket === 'day' && [0, 6].includes(new Date(buckets[i]).getDay()) ? 2 : 1;
    return Math.round((base + ((i * 7 + 3) % spread)) * weekend * step ** 0.8);
  };
  const series = {
    edits: buckets.map((_, i) => wave(i, 30, 40)),
    editors: buckets.map((_, i) => wave(i, 4, 6)),
    warbands_created: buckets.map((_, i) => wave(i, 1, 4)),
    warbands_deleted: buckets.map((_, i) => (i % 3 === 0 ? wave(i, 1, 2) : 0)),
    campaigns_created: buckets.map((_, i) => (i % 9 === 4 ? 1 : 0) * Math.ceil(step / 3)),
    campaign_battles: buckets.map((_, i) => wave(i, 0, 4)),
    campaign_joins: buckets.map((_, i) => (i % 4 === 1 ? wave(i, 1, 2) : 0)),
    game_nights: buckets.map((_, i) => (i % 6 === 2 ? 1 : 0) * Math.ceil(step / 3)),
    active_campaigns: buckets.map((_, i) => wave(i, 1, 3)),
    active_players: buckets.map((_, i) => wave(i, 8, 9)),
  };
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const totals = Object.fromEntries(
    Object.entries(series).map(([k, xs]) => [
      k,
      // Distinct kinds over a range are fewer than the sum of their buckets.
      k === 'editors' || k === 'active_campaigns' || k === 'active_players' ? Math.max(...xs) + 3 : sum(xs),
    ]),
  ) as Record<keyof typeof series, number>;
  return { bucket, from: buckets[0], to: buckets[buckets.length - 1], buckets, series, totals };
}

export async function fetchRetentionCohorts(weeks = 8) {
  const out: { cohort_week: string; weeks_since: number; cohort_size: number; active: number }[] = [];
  const cohorts = Math.min(weeks, 5);
  for (let c = 0; c < cohorts; c += 1) {
    const cw = new Date();
    cw.setDate(cw.getDate() - (cohorts - 1 - c) * 7);
    const week = cw.toISOString().slice(0, 10);
    const size = 8 + c * 2;
    // weeks_since 0..(this cohort's age): a decaying retention curve.
    for (let w = 0; w <= cohorts - 1 - c; w += 1) {
      out.push({
        cohort_week: week,
        weeks_since: w,
        cohort_size: size,
        active: Math.max(1, Math.round(size * Math.pow(0.62, w))),
      });
    }
  }
  return out;
}

export async function fetchAcquisitionBreakdown(_days = 30) {
  const total = db().users.length;
  return [
    { channel: 'unknown', n: Math.max(0, total - 15) },
    { channel: 'discord', n: 9 },
    { channel: 'share', n: 4 },
    { channel: 'mordheimer', n: 2 },
  ].filter((r) => r.n > 0);
}

export async function fetchSelfReportBreakdown(_days = 30) {
  return {
    answers: [
      { answer: 'discord', n: 7 },
      { answer: 'not_answered', n: 5 },
      { answer: 'friend', n: 3 },
      { answer: 'other', n: 2 },
      { answer: 'reddit', n: 1 },
    ],
    notes: ['A YouTube battle report', 'Club newsletter'],
  };
}

// --- admin deleted warbands (demo) ------------------------------------------

// Restored rows drop out of the synthetic list until the next reload.
const demoRestoredWarbands = new Set<string>();

export async function restoreDeletedWarband(id: string) {
  demoRestoredWarbands.add(id);
}

export async function fetchAdminDeletionFeedback(days = 90) {
  return {
    days,
    deleted: 58,
    answered: 31,
    reasons: [
      { reason: 'trying_out', n: 12, median_age_hours: 0, median_edits: 3, in_campaign: 0 },
      { reason: 'starting_over', n: 9, median_age_hours: 5, median_edits: 14, in_campaign: 1 },
      { reason: 'mistake', n: 5, median_age_hours: 0, median_edits: 1, in_campaign: 0 },
      { reason: 'finished', n: 3, median_age_hours: 610, median_edits: 88, in_campaign: 2 },
      { reason: 'problem', n: 2, median_age_hours: 26, median_edits: 9, in_campaign: 0 },
    ],
    notes: [
      { reason: 'problem', note: 'Could not give my champion a second hand weapon.' },
      { reason: 'starting_over', note: 'Picked the wrong subfaction at the start.' },
      { reason: 'finished', note: 'Our campaign ended, starting a new one next month.' },
    ],
  };
}

export async function fetchAdminDeletedWarbands() {
  const d = db();
  const day = 86_400_000;
  // Spread deletions over the purge window so the 3-days-or-fewer warning shows.
  return [27, 12, 5, 1].map((ago, i) => {
    const w = d.warbands[i];
    const owner = d.users.find((u) => u.id === w?.ownerId);
    const deleted = Date.now() - ago * day;
    return {
      id: `demo-deleted-${i}`,
      name: w?.warband.name ?? `Deleted warband ${i + 1}`,
      warband_type: w?.warband.warbandType ?? 'Reikland',
      owner_id: w?.ownerId ?? `demo-user-${i}`,
      owner_name: owner?.displayName ?? null,
      campaign_name: i % 2 === 0 ? (d.campaigns[0]?.name ?? null) : null,
      created_at: new Date(deleted - (40 + i * 9) * day).toISOString(),
      deleted_at: new Date(deleted).toISOString(),
      purge_at: new Date(deleted + 30 * day).toISOString(),
    };
  }).filter((w) => !demoRestoredWarbands.has(w.id));
}

// --- §4.9.5 admin campaign view (demo) -------------------------------------

export async function fetchAdminCampaigns(search?: string) {
  const d = db();
  const rows = d.campaigns.map((c, i) => {
    const members = d.memberships.filter((m) => m.campaignId === c.id);
    const camBattles = d.battles.filter((b) => b.campaignId === c.id);
    const lastBattle = camBattles.map((b) => b.battle.date).sort().pop() ?? null;
    const creator = d.users.find((u) => u.id === c.createdBy);
    return {
      id: c.id,
      name: c.name,
      visibility: c.visibility,
      creator_id: c.createdBy,
      creator_name: creator?.displayName ?? null,
      // Synthetic ages so the newest sort and the stranded filter have something
      // to bite on; the last campaign is left inactive to demo a stranded row.
      created_at: new Date(Date.now() - (i + 1) * 5 * 86_400_000).toISOString(),
      member_count: members.length,
      leader_count: members.filter((m) => m.role === 'campaign_leader').length,
      battle_count: camBattles.length,
      event_count: events.filter((e) => e.campaignId === c.id).length,
      warband_count: d.warbands.filter((w) => w.campaignId === c.id).length,
      last_activity:
        i === d.campaigns.length - 1
          ? new Date(Date.now() - 45 * 86_400_000).toISOString()
          : lastBattle
            ? new Date(lastBattle).toISOString()
            : null,
    };
  });
  const q = (search ?? '').trim().toLowerCase();
  return q ? rows.filter((r) => r.name.toLowerCase().includes(q)) : rows;
}

export async function fetchAdminCampaignDetail(id: string) {
  const d = db();
  const campaign = (await fetchAdminCampaigns()).find((r) => r.id === id)!;
  const members = d.memberships
    .filter((m) => m.campaignId === id)
    .map((m) => {
      const u = d.users.find((x) => x.id === m.userId);
      const wb = d.warbands.find((w) => w.campaignId === id && w.ownerId === m.userId);
      return {
        user_id: m.userId,
        display_name: u?.displayName ?? null,
        role: m.role,
        warband_name: wb?.warband.name ?? null,
        warband_type: wb?.warband.warbandType ?? null,
      };
    })
    .sort((a, b) => (b.role === 'campaign_leader' ? 1 : 0) - (a.role === 'campaign_leader' ? 1 : 0));
  return { campaign, members };
}

export async function fetchStrandedCampaignCount() {
  const rows = await fetchAdminCampaigns();
  return rows.filter(
    (r) =>
      r.leader_count <= 1 &&
      (!r.last_activity || Date.now() - new Date(r.last_activity).getTime() > 30 * 86_400_000),
  ).length;
}

/** §4.9.8 — composed from the same demo fetchers the member screens use, so the
 * admin view shows exactly what a member would. Join code withheld. */
export async function fetchAdminCampaignContent(id: string) {
  const d = db();
  const found = d.campaigns.find((c) => c.id === id);
  if (!found) throw new Error('No such campaign');
  const [members, warbands, battles, events, log, territories, awards] = await Promise.all([
    fetchCampaignMembers(id),
    fetchCampaignWarbands(id),
    fetchBattles(id),
    fetchCampaignEvents(id),
    fetchCampaignLog(id),
    fetchTerritories(id),
    fetchCampaignAwards(id),
  ]);
  const rsvpLists = await Promise.all(events.map((e) => fetchEventRsvps(e.id)));
  return {
    campaign: { ...found, joinCode: null },
    hasJoinCode: found.joinCode !== null,
    members,
    warbands,
    battles,
    reporters: Object.fromEntries(
      battles.map((b) => [b.id, warbands.find((w) => w.id === b.warbandId)?.ownerId ?? '']),
    ),
    events,
    rsvps: rsvpLists.flat(),
    log,
    territories,
    awards,
  };
}

// --- profile ---------------------------------------------------------------

export async function fetchMyProfile(userId: string): Promise<{ id: string; displayName: string } | null> {
  const user = db().users.find((u) => u.id === userId);
  return user ? { id: user.id, displayName: user.displayName } : null;
}

/**
 * Renames the demo viewer.
 *
 * Mutates the generated user, so the change shows up wherever that name is
 * read — standings, the members list, the gallery — rather than only on the
 * field that was edited. That is the whole point of the rename being worth
 * testing.
 */
export async function updateDisplayName(
  userId: string,
  displayName: string,
): Promise<{ id: string; displayName: string }> {
  const user = db().users.find((u) => u.id === userId);
  if (!user) throw new Error('User not found.');
  user.displayName = displayName;
  return { id: user.id, displayName: user.displayName };
}

/** §26.3.1 synthetic auth health: an unconfirmed account can't sign in, so it
 * can never own a warband — half the demo's warband-less players are "blocked",
 * the rest signed in once and left. */
function demoAuthHealth(index: number, ownedCount: number, createdAt: string) {
  const emailConfirmed = !(ownedCount === 0 && index % 2 === 0);
  return { emailConfirmed, lastSignInAt: emailConfirmed ? createdAt : null };
}

/** Per-player activity for the admin overview, from the generated database. */
export async function fetchAdminUsers(cursor = 0) {
  const database = db();
  const all = database.users.map((u, i) => {
    const owned = database.warbands.filter((w) => w.ownerId === u.id);
    const battles = database.battles.filter((b) => b.ownerId === u.id).length;
    const createdAt = new Date(2026, 5, 1 + (i % 28), 9, i % 60).toISOString();
    const lastActive = owned.length ? owned.map((w) => w.updatedAt).sort().slice(-1)[0] : null;
    return {
      userId: u.id,
      displayName: u.displayName,
      createdAt,
      // Only the viewer is an admin in demo mode, matching fetchIsAdmin.
      isAdmin: u.id === database.viewerId,
      warbands: owned.length,
      publicWarbands: owned.filter((w) => w.visibility === 'public').length,
      campaigns: database.memberships.filter((m) => m.userId === u.id).length,
      battles,
      // No real edit log in demo mode: synthesise stable, plausible numbers.
      newWarbands30d: owned.length ? (i % 2) : 0,
      edits30d: battles + (i % 3),
      lastActive,
      // Derived last seen (§26.1) — synthetic: most players tracked within the
      // last few days; the rest fall back to their last edit or signup, the same
      // floor user_last_seen() applies, so it is never null.
      lastSeen:
        i % 4 === 0
          ? [createdAt, lastActive ?? createdAt].sort().slice(-1)[0]
          : new Date(Date.now() - (i % 3) * 24 * 3600 * 1000 - (i % 60) * 60000).toISOString(),
      ...demoAuthHealth(i, owned.length, createdAt),
    };
  });
  const rows = all.slice(cursor, cursor + 25);
  return { rows, nextCursor: cursor + rows.length >= all.length ? null : cursor + rows.length };
}

/** One demo player's warbands and campaigns, same shape as the real RPC. */
export async function fetchAdminUserDetail(userId: string) {
  const database = db();
  const user = database.users.find((u) => u.id === userId);
  if (!user) throw new Error('No such player');
  const index = database.users.indexOf(user);
  const owned = database.warbands.filter((w) => w.ownerId === user.id);
  const battles = database.battles.filter((b) => b.ownerId === user.id).length;
  // No real edit log in demo mode: a stable pseudo count per warband.
  const editsFor = (w: (typeof owned)[number]) => Math.max(1, Math.round(ratingOf(w) / 60));
  const editsAll = owned.reduce((sum, w) => sum + editsFor(w), 0);

  const createdAt = new Date(2026, 5, 1 + (index % 28), 9, index % 60).toISOString();
  return {
    userId: user.id,
    displayName: user.displayName,
    createdAt,
    isAdmin: user.id === database.viewerId,
    lastSeen: [createdAt, ...owned.map((w) => w.updatedAt)].sort().slice(-1)[0],
    ...demoAuthHealth(index, owned.length, createdAt),
    battles,
    editsAll,
    edits30d: Math.round(editsAll / 2),
    newWarbands30d: owned.length ? (index % 2) : 0,
    newWarbands90d: owned.length ? Math.min(owned.length, (index % 2) + 1) : 0,
    warbands: owned
      .map((w) => ({
        id: w.id,
        name: w.warband.name,
        warbandType: w.warband.warbandType,
        rating: ratingOf(w),
        visibility: w.visibility,
        campaignName:
          database.campaigns.find((c) => c.id === w.campaignId)?.name ?? null,
        updatedAt: w.updatedAt,
        createdAt: w.updatedAt,
        edits: editsFor(w),
      }))
      .sort((a, b) => b.rating - a.rating),
    campaigns: database.memberships
      .filter((m) => m.userId === user.id)
      .map((m) => {
        const campaign = database.campaigns.find((c) => c.id === m.campaignId)!;
        return {
          id: campaign.id,
          name: campaign.name,
          usesBtb: campaign.usesBTB,
          role: m.role,
          joinedAt: m.joinedAt,
          members: database.memberships.filter((x) => x.campaignId === campaign.id).length,
        };
      })
      .sort((a, b) => a.joinedAt.localeCompare(b.joinedAt)),
  };
}

/** One demo player's reported battles, newest first — same shape as the RPC. */
export async function fetchAdminUserBattles(userId: string) {
  const database = db();
  return database.battles
    .filter((b) => b.ownerId === userId)
    .map((b, i) => ({
      battleId: b.battle.id,
      createdAt: new Date(2026, 6, 1 + (i % 28), 18, i % 60).toISOString(),
      campaignName: database.campaigns.find((c) => c.id === b.campaignId)?.name ?? null,
      battle: b.battle,
    }))
    .reverse();
}

/** Mirrors the 0010 RPC: promote first, then demote, so a half-applied
 * change leaves two leaders rather than none. */
export async function transferCampaignLeadership(
  campaignId: string,
  toUserId: string,
): Promise<void> {
  const database = db();
  const target = database.memberships.find(
    (m) => m.campaignId === campaignId && m.userId === toUserId,
  );
  if (!target) throw new Error('That player is not in this campaign.');
  target.role = 'campaign_leader';
  const me = database.memberships.find(
    (m) => m.campaignId === campaignId && m.userId === database.viewerId,
  );
  if (me) me.role = 'player';
}

/** Mirrors 0012's grant: the caller keeps their own role. */
export async function grantCampaignLeadership(
  campaignId: string,
  toUserId: string,
): Promise<void> {
  const database = db();
  const target = database.memberships.find(
    (m) => m.campaignId === campaignId && m.userId === toUserId,
  );
  if (!target) throw new Error('That player is not in this campaign.');
  target.role = 'campaign_leader';
}

/** Mirrors 0012's revoke, including the trigger that refuses to leave a
 * campaign with members and no leader — the message has to match, since it is
 * what the Players list shows. */
export async function revokeCampaignLeadership(
  campaignId: string,
  userId: string,
): Promise<void> {
  const database = db();
  const target = database.memberships.find(
    (m) => m.campaignId === campaignId && m.userId === userId,
  );
  if (!target || target.role !== 'campaign_leader') {
    throw new Error('That player does not lead this campaign.');
  }

  const others = database.memberships.filter(
    (m) => m.campaignId === campaignId && m.userId !== userId,
  );
  if (others.length > 0 && !others.some((m) => m.role === 'campaign_leader')) {
    throw new Error('Make someone else a leader first: this campaign would have none.');
  }

  target.role = 'player';
}

// --- rating history --------------------------------------------------------

/**
 * A fabricated rating series, so the §18.3 chart can be judged with a real
 * shape. Deterministic from the id (no randomness), a gentle climb over eight
 * game-nights ending at the warband's current rating — enough to prove the line
 * draws, without pretending to be a specific campaign's history.
 */
export async function fetchRatingHistory(warbandId: string) {
  const record = db().warbands.find((w: DemoWarbandRow) => w.id === warbandId);
  const current = record ? ratingOf(record) : 100;
  const points = 8;
  const start = Math.max(20, Math.round(current * 0.45));
  const step = (current - start) / (points - 1);
  const now = Date.now();
  return Array.from({ length: points }, (_, i) => ({
    rating: i === points - 1 ? current : Math.round(start + step * i),
    // One point per week going back, oldest first.
    recordedAt: new Date(now - (points - 1 - i) * 7 * 86_400_000).toISOString(),
  }));
}

/** Batch form of {@link fetchRatingHistory}, for the campaign standings
 * comparison chart (§18.3) — same fabricated series, one call per id. */
export async function fetchRatingHistoryForWarbands(warbandIds: string[]) {
  const entries = await Promise.all(
    warbandIds.map(async (id) => [id, await fetchRatingHistory(id)] as const),
  );
  return Object.fromEntries(entries);
}

// --- warband photos --------------------------------------------------------

/**
 * Demo mode has no Storage, so the "path" is an object URL and signing is the
 * identity. That keeps the shape of the real flow — upload returns paths, the
 * screen signs them, an `<img>` renders the result — while nothing leaves the
 * tab. Object URLs die with the page, which is the same lifetime as the rest of
 * the demo database.
 */
type DemoPhoto = {
  warbandId: string;
  modelId: string | null;
  storagePath: string;
  thumbPath: string;
  width: number;
  height: number;
  updatedAt: string;
};

/** Keyed by subject, mirroring the 0015 unique index. The empty string stands in
 * for the group shot's null, since a Map key cannot be null and still compare
 * equal the way NULLS NOT DISTINCT does. */
const photos = new Map<string, DemoPhoto>();

const photoKey = (warbandId: string, modelId: string | null) => `${warbandId}:${modelId ?? ''}`;

export async function fetchWarbandPhotos(warbandIds: string[]) {
  const wanted = new Set(warbandIds);
  return [...photos.values()].filter((p) => wanted.has(p.warbandId));
}

export async function signPhotoUrls(paths: string[]) {
  return Object.fromEntries(paths.map((p) => [p, p]));
}

export async function uploadWarbandPhoto(
  warbandId: string,
  _ownerId: string,
  image: { full: Blob; thumb: Blob; width: number; height: number },
  modelId: string | null = null,
) {
  // Mirrors the real ordering to the extent it can: the previous pair is only
  // released once the new one is recorded.
  const key = photoKey(warbandId, modelId);
  const previous = photos.get(key);
  const record: DemoPhoto = {
    warbandId,
    modelId,
    storagePath: URL.createObjectURL(image.full),
    thumbPath: URL.createObjectURL(image.thumb),
    width: image.width,
    height: image.height,
    updatedAt: new Date().toISOString(),
  };
  photos.set(key, record);
  if (previous) {
    URL.revokeObjectURL(previous.storagePath);
    URL.revokeObjectURL(previous.thumbPath);
  }
  return record;
}

export async function deleteWarbandPhoto(warbandId: string, modelId: string | null = null) {
  const key = photoKey(warbandId, modelId);
  const existing = photos.get(key);
  if (!existing) return;
  photos.delete(key);
  URL.revokeObjectURL(existing.storagePath);
  URL.revokeObjectURL(existing.thumbPath);
}

/**
 * The purge queue, demo side.
 *
 * Seeded with a couple of entries so the admin screen's cleanup section can be
 * judged with something in it — an empty queue is the state it will normally be
 * in, and also the one state that tells you nothing about the layout.
 */
const purgeQueue: { bucket: string; path: string; warbandId: string | null; queuedAt: string }[] = [
  {
    bucket: 'images',
    path: 'warbands/demo-user-3/demo-wb-3-0/full-1770000000000.webp',
    warbandId: 'demo-wb-3-0',
    queuedAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
  },
  {
    bucket: 'images',
    path: 'warbands/demo-user-3/demo-wb-3-0/thumb-1770000000000.webp',
    warbandId: 'demo-wb-3-0',
    queuedAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
  },
];

export async function fetchStoragePurgeQueue(limit: number) {
  return purgeQueue.slice(0, limit);
}

export async function drainStoragePurgeQueue(
  entries: { bucket: string; path: string }[],
): Promise<number> {
  let cleared = 0;
  for (const entry of entries) {
    const i = purgeQueue.findIndex((q) => q.bucket === entry.bucket && q.path === entry.path);
    if (i >= 0) {
      purgeQueue.splice(i, 1);
      cleared += 1;
    }
  }
  return cleared;
}

export async function runPurgeNow(): Promise<number> {
  // Nothing in the demo set is soft-deleted, so the honest answer is zero —
  // which is also what the real job returns most days.
  return 0;
}

// --- campaign events -------------------------------------------------------

// Seeded so the section isn't an empty state on first look: one game night
// coming up, one already played.
const events: {
  id: string;
  campaignId: string;
  title: string;
  eventDateTime: string;
  location: string;
  notes: string;
  createdBy: string;
}[] = [
  {
    id: 'demo-event-1',
    campaignId: 'demo-campaign-0',
    title: 'Game night — Session 5',
    eventDateTime: new Date(Date.now() + 6 * 86_400_000).toISOString(),
    location: 'Tabletop Kingdom, back room',
    notes: 'Bring your own terrain if you have any.',
    createdBy: 'demo-user-0',
  },
  {
    id: 'demo-event-2',
    campaignId: 'demo-campaign-0',
    title: 'Game night — Session 4',
    eventDateTime: new Date(Date.now() - 9 * 86_400_000).toISOString(),
    location: 'Tabletop Kingdom',
    notes: '',
    createdBy: 'demo-user-0',
  },
];

export async function fetchCampaignEvents(campaignId: string) {
  return events
    .filter((e) => e.campaignId === campaignId)
    .sort((a, b) => a.eventDateTime.localeCompare(b.eventDateTime));
}

export async function createCampaignEvent(
  campaignId: string,
  createdBy: string,
  fields: { title: string; eventDateTime: string; location: string; notes: string },
) {
  const event = {
    id: `demo-event-${events.length + 1}`,
    campaignId,
    createdBy,
    title: fields.title.trim(),
    eventDateTime: fields.eventDateTime,
    location: fields.location.trim(),
    notes: fields.notes.trim(),
  };
  events.push(event);
  return event;
}

export async function deleteCampaignEvent(id: string): Promise<void> {
  const i = events.findIndex((e) => e.id === id);
  if (i >= 0) events.splice(i, 1);
}

export async function updateCampaignEvent(
  id: string,
  fields: { title: string; eventDateTime: string; location: string; notes: string },
) {
  const event = events.find((e) => e.id === id);
  if (!event) throw new Error('Event not found.');
  event.title = fields.title.trim();
  event.eventDateTime = fields.eventDateTime;
  event.location = fields.location.trim();
  event.notes = fields.notes.trim();
  return event;
}

// --- campaign narrative log (§17.3) ----------------------------------------

const logEntries: {
  id: string;
  campaignId: string;
  authorId: string;
  authorDisplayName: string;
  title: string;
  body: string;
  battleId: string | null;
  createdAt: string;
}[] = [];

export async function fetchCampaignLog(campaignId: string) {
  return logEntries
    .filter((e) => e.campaignId === campaignId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function createCampaignLogEntry(
  campaignId: string,
  authorId: string,
  fields: { title: string; body: string; battleId: string | null },
) {
  const entry = {
    id: `demo-log-${logEntries.length + 1}`,
    campaignId,
    authorId,
    authorDisplayName: displayName(authorId),
    title: fields.title.trim(),
    body: fields.body.trim(),
    battleId: fields.battleId,
    createdAt: new Date().toISOString(),
  };
  logEntries.unshift(entry);
  return entry;
}

export async function deleteCampaignLogEntry(id: string): Promise<void> {
  const i = logEntries.findIndex((e) => e.id === id);
  if (i >= 0) logEntries.splice(i, 1);
}

// --- event RSVPs (§19.1) ----------------------------------------------------

type DemoRsvpStatus = 'going' | 'maybe' | 'cant';

const rsvps: { eventId: string; userId: string; status: DemoRsvpStatus }[] = [
  { eventId: 'demo-event-1', userId: 'demo-user-1', status: 'going' },
  { eventId: 'demo-event-1', userId: 'demo-user-2', status: 'maybe' },
];

export async function fetchEventRsvps(eventId: string) {
  return rsvps.filter((r) => r.eventId === eventId).map((r) => ({ ...r }));
}

export async function setEventRsvp(eventId: string, userId: string, status: DemoRsvpStatus) {
  const existing = rsvps.find((r) => r.eventId === eventId && r.userId === userId);
  if (existing) existing.status = status;
  else rsvps.push({ eventId, userId, status });
  return { eventId, userId, status };
}

export async function clearEventRsvp(eventId: string, userId: string): Promise<void> {
  const i = rsvps.findIndex((r) => r.eventId === eventId && r.userId === userId);
  if (i >= 0) rsvps.splice(i, 1);
}

// --- territories (§17.1) ----------------------------------------------------

const territories: {
  id: string;
  campaignId: string;
  name: string;
  kind: string;
  notes: string;
  controlledByWarbandId: string | null;
  createdAt: string;
}[] = [
  {
    id: 'demo-territory-1',
    campaignId: 'demo-campaign-0',
    name: 'The Marketplace',
    kind: 'Trading',
    notes: 'A wyrdstone shard turns up here after every fair.',
    controlledByWarbandId: null,
    createdAt: new Date(2026, 6, 30, 18, 0).toISOString(),
  },
  {
    id: 'demo-territory-2',
    campaignId: 'demo-campaign-0',
    name: 'The Docks',
    kind: 'Waterfront',
    notes: '',
    controlledByWarbandId: null,
    createdAt: new Date(2026, 7, 2, 12, 30).toISOString(),
  },
];

export async function fetchTerritories(campaignId: string) {
  return territories.filter((t) => t.campaignId === campaignId).map((t) => ({ ...t }));
}

export async function createTerritory(
  campaignId: string,
  fields: { name: string; kind: string; notes: string },
) {
  const territory = {
    id: `demo-territory-${territories.length + 1}`,
    campaignId,
    name: fields.name.trim(),
    kind: fields.kind.trim(),
    notes: fields.notes.trim(),
    controlledByWarbandId: null,
    createdAt: new Date().toISOString(),
  };
  territories.push(territory);
  return { ...territory };
}

export async function setTerritoryController(id: string, warbandId: string | null) {
  const territory = territories.find((t) => t.id === id);
  if (!territory) throw new Error('Territory not found.');
  territory.controlledByWarbandId = warbandId;
  return { ...territory };
}

export async function deleteTerritory(id: string): Promise<void> {
  const i = territories.findIndex((t) => t.id === id);
  if (i >= 0) territories.splice(i, 1);
}

// --- campaign awards (§17.4 manual) ----------------------------------------

const campaignAwards: {
  id: string;
  campaignId: string;
  warbandId: string;
  title: string;
  note: string;
  kind: 'honour' | 'computed';
  awardKey: string | null;
  createdAt: string;
}[] = [];
let awardsSeeded = false;

// Seeded lazily against the demo campaign's actual warband ids (they're
// generated, not fixed), so the two example honours point at real warbands.
function seedAwards() {
  if (awardsSeeded) return;
  awardsSeeded = true;
  const wbs = db().warbands.filter((w) => w.campaignId === 'demo-campaign-0');
  if (wbs[0]) {
    campaignAwards.push({
      id: 'demo-award-1',
      campaignId: 'demo-campaign-0',
      warbandId: wbs[0].id,
      title: 'Best Painted',
      note: 'Voted at the summer meetup.',
      kind: 'honour',
      awardKey: null,
      createdAt: new Date(2026, 7, 10, 19, 0).toISOString(),
    });
    // A frozen computed award, as if a past campaign had concluded — so the
    // roster's awards section shows a badge alongside the honour.
    campaignAwards.push({
      id: 'demo-award-3',
      campaignId: 'demo-campaign-0',
      warbandId: wbs[0].id,
      title: 'Old Campaigner',
      note: '',
      kind: 'computed',
      awardKey: 'most-battles',
      createdAt: new Date(2026, 6, 30, 21, 0).toISOString(),
    });
  }
  if (wbs[1]) {
    campaignAwards.push({
      id: 'demo-award-2',
      campaignId: 'demo-campaign-0',
      warbandId: wbs[1].id,
      title: 'Bloodiest Battle',
      note: '',
      kind: 'honour',
      awardKey: null,
      createdAt: new Date(2026, 7, 18, 20, 30).toISOString(),
    });
  }
}

export async function fetchCampaignAwards(campaignId: string) {
  seedAwards();
  return campaignAwards
    .filter((a) => a.campaignId === campaignId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((a) => ({ ...a }));
}

export async function createCampaignAward(
  campaignId: string,
  fields: { warbandId: string; title: string; note: string },
) {
  seedAwards();
  const award = {
    id: `demo-award-${campaignAwards.length + 1}`,
    campaignId,
    warbandId: fields.warbandId,
    title: fields.title.trim(),
    note: fields.note.trim(),
    kind: 'honour' as const,
    awardKey: null,
    createdAt: new Date().toISOString(),
  };
  campaignAwards.push(award);
  return { ...award };
}

export async function deleteCampaignAward(id: string): Promise<void> {
  const i = campaignAwards.findIndex((a) => a.id === id);
  if (i >= 0) campaignAwards.splice(i, 1);
}

export async function fetchWarbandAwards(warbandId: string) {
  seedAwards();
  const name = (id: string) => db().campaigns.find((c) => c.id === id)?.name ?? '';
  return campaignAwards
    .filter((a) => a.warbandId === warbandId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((a) => ({ ...a, campaignName: name(a.campaignId) }));
}

// --- Custom warband types (§21.2) --------------------------------------------
const customWarbandTypes: CustomWarbandType[] = (() => {
  const base = getWarbandDefinition('reiklanders');
  if (!base) return [];
  const id = 'demo-custom-1';
  const name = 'Reikland Free Company';
  return [
    {
      id,
      baseType: 'reiklanders',
      name,
      definition: cloneWarbandDefinition(base, CUSTOM_ID_PREFIX + id, name),
      updatedAt: new Date(2026, 7, 10, 12, 0).toISOString(),
    },
  ];
})();

export async function fetchCustomWarbandTypes(): Promise<CustomWarbandType[]> {
  return customWarbandTypes.map((t) => ({ ...t }));
}

export async function fetchAllCustomWarbandTypes(): Promise<CustomWarbandTypeSummary[]> {
  return customWarbandTypes.map((t) => ({
    id: t.id,
    typeId: CUSTOM_ID_PREFIX + t.id,
    name: t.name,
    baseType: t.baseType,
    ownerId: 'demo-user',
    ownerName: 'Demo Player',
    createdAt: t.updatedAt,
    updatedAt: t.updatedAt,
  }));
}

export async function fetchCustomWarbandTypeById(id: string): Promise<CustomWarbandType | null> {
  const found = customWarbandTypes.find((t) => t.id === id);
  return found ? { ...found } : null;
}

export async function createCustomWarbandType(
  id: string,
  baseType: string,
  name: string,
  definition: WarbandDefinition,
): Promise<CustomWarbandType> {
  const t: CustomWarbandType = { id, baseType, name, definition, updatedAt: new Date().toISOString() };
  customWarbandTypes.push(t);
  return { ...t };
}

export async function updateCustomWarbandType(
  id: string,
  name: string,
  definition: WarbandDefinition,
): Promise<CustomWarbandType> {
  const t = customWarbandTypes.find((x) => x.id === id);
  if (!t) throw new Error('Custom warband type not found.');
  t.name = name;
  t.definition = definition;
  t.updatedAt = new Date().toISOString();
  return { ...t };
}

export async function deleteCustomWarbandType(id: string): Promise<void> {
  const i = customWarbandTypes.findIndex((x) => x.id === id);
  if (i >= 0) customWarbandTypes.splice(i, 1);
}

export async function deleteCampaign(campaignId: string): Promise<void> {
  const database = db();
  const others = database.memberships.filter((m) => m.campaignId === campaignId).length;
  // Mirrors the 0011 policy, so the demo refuses it in the same situations.
  if (others > 1) throw new Error('Remove the other players first.');
  database.campaigns = database.campaigns.filter((c) => c.id !== campaignId);
  database.memberships = database.memberships.filter((m) => m.campaignId !== campaignId);
  database.battles = database.battles.filter((b) => b.campaignId !== campaignId);
  // Warbands are unlinked, not deleted — as the 0003 trigger does.
  for (const w of database.warbands) if (w.campaignId === campaignId) w.campaignId = null;
}

export async function deleteBattle(id: string): Promise<void> {
  const database = db();
  database.battles = database.battles.filter((b) => b.battle.id !== id);
}

/**
 * Activity calendar (§4.9.4.1) — fabricated but stable per player, so the
 * heatmap has a believable shape to judge: busy Saturdays (game night), a few
 * midweek roster edits, and a quiet summer stretch.
 */
export async function fetchDemoActivity(
  userId: string,
  from: string,
  to: string,
): Promise<{ day: string; kind: string; n: number }[]> {
  let seed = 0;
  for (const ch of userId) seed = (seed * 31 + ch.charCodeAt(0)) | 0;
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  const end = new Date(ty, tm - 1, td);
  const rows: { day: string; kind: string; n: number }[] = [];
  for (let d = new Date(fy, fm - 1, fd); d <= end; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    const weekday = (d.getDay() + 6) % 7;
    let p = [0.12, 0.1, 0.18, 0.12, 0.3, 0.6, 0.28][weekday];
    if (d.getMonth() === 6) p *= 0.15;
    if (rand() >= p) continue;
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    rows.push({ day, kind: 'login', n: 1 });
    if (weekday === 5 && rand() < 0.8) rows.push({ day, kind: 'battle_reported', n: 1 + Math.floor(rand() * 3) });
    const edits = Math.floor(rand() * rand() * (weekday === 5 ? 10 : 5));
    if (edits > 0) rows.push({ day, kind: 'warband_edit', n: edits });
    if (rand() < 0.1) rows.push({ day, kind: 'rsvp', n: 1 });
    if (rand() < 0.05) rows.push({ day, kind: 'comment', n: 1 });
  }
  return rows;
}

/**
 * The tapped day's named detail (migration 0053), in demo. Re-derives that day
 * from the same stable pattern as {@link fetchDemoActivity} over the panel's
 * window, so the named lines add up to the heatmap's count, then files each
 * count under one of the player's own warbands or campaigns.
 */
export async function fetchDemoActivityDay(userId: string, day: string): Promise<ActivityItem[]> {
  const database = db();
  const owner = userId === 'me' ? database.viewerId : userId;
  const { from, to } = activityWindow();
  const rows = (await fetchDemoActivity(userId, from, to)).filter((r) => r.day === day);

  const own = database.warbands.filter((w) => w.ownerId === owner);
  const warbands = (own.length ? own : database.warbands).map((w) => ({ id: w.id, name: w.warband.name }));
  const campaignIds = new Set(database.memberships.filter((m) => m.userId === owner).map((m) => m.campaignId));
  const joined = database.campaigns.filter((c) => campaignIds.has(c.id));
  const campaigns = (joined.length ? joined : database.campaigns).map((c) => ({ id: c.id, name: c.name }));

  const items: ActivityItem[] = [];
  let pick = [...day].reduce((a, ch) => a + ch.charCodeAt(0), 0);
  for (const r of rows) {
    const ref = ACTIVITY_REF[r.kind];
    const pool = ref === 'warband' ? warbands : ref === 'campaign' ? campaigns : [];
    if (!pool.length) {
      items.push({ kind: r.kind, refId: null, label: null, removed: false, n: r.n });
      continue;
    }
    // Split a count of 3+ across two names so the drill-in has something to show.
    const first = pool[pick++ % pool.length];
    const second = pool[pick++ % pool.length];
    if (r.n >= 3 && second.id !== first.id) {
      const a = Math.ceil(r.n / 2);
      items.push({ kind: r.kind, refId: first.id, label: first.name, removed: false, n: a });
      items.push({ kind: r.kind, refId: second.id, label: second.name, removed: false, n: r.n - a });
    } else {
      items.push({ kind: r.kind, refId: first.id, label: first.name, removed: false, n: r.n });
    }
  }
  return items;
}

// --- §4.9.4.2 / §4.9.4.3 admin warband list + read-only roster (demo) -------

export async function fetchAdminUserWarbands(userId: string) {
  const d = db();
  const day = 86_400_000;
  const owned = d.warbands.filter((w) => w.ownerId === userId);
  const live = owned.map((w) => ({
    id: w.id,
    name: w.warband.name,
    warband_type: w.warband.warbandType,
    visibility: w.visibility,
    rating: ratingOf(w),
    campaign_id: w.campaignId ?? null,
    campaign_name: d.campaigns.find((c) => c.id === w.campaignId)?.name ?? null,
    created_at: w.updatedAt,
    updated_at: w.updatedAt,
    deleted_at: null as string | null,
    edits_total: Math.max(1, Math.round(ratingOf(w) / 60)),
    edits_30d: Math.max(0, Math.round(ratingOf(w) / 120)),
  }));
  // One fabricated soft-deleted row, so the dimmed "deleted" styling shows.
  const first = live[0];
  const deleted = first
    ? [{
        ...first,
        id: `${first.id}-deleted`,
        name: `${first.name} (old)`,
        visibility: 'private' as const,
        campaign_id: null,
        campaign_name: null,
        updated_at: new Date(Date.now() - 20 * day).toISOString(),
        deleted_at: new Date(Date.now() - 6 * day).toISOString(),
        edits_30d: 0,
      }]
    : [];
  return [...live.sort((a, b) => b.updated_at.localeCompare(a.updated_at)), ...deleted];
}

export async function fetchAdminWarbandRoster(warbandId: string) {
  const d = db();
  const liveId = warbandId.replace(/-deleted$/, '');
  const row = d.warbands.find((w) => w.id === liveId);
  if (!row) throw new Error('No such warband');
  const isDeleted = liveId !== warbandId;
  return {
    id: warbandId,
    name: isDeleted ? `${row.warband.name} (old)` : row.warband.name,
    warband_type: row.warband.warbandType,
    owner_id: row.ownerId,
    owner_name: displayName(row.ownerId),
    visibility: isDeleted ? ('private' as const) : row.visibility,
    campaign_name: d.campaigns.find((c) => c.id === row.campaignId)?.name ?? null,
    updated_at: row.updatedAt,
    deleted_at: isDeleted ? new Date(Date.now() - 6 * 86_400_000).toISOString() : null,
    data: row.warband,
  };
}

// --- player profiles (§38) -------------------------------------------------

/** Demo-only profile fields, kept beside the generated users so an edit sticks
 * for the session. Countries are spread deterministically by index. */
const demoProfileExtras = new Map<
  string,
  { bio: string | null; favouriteWarbandType: string | null; country: string | null }
>();
const DEMO_COUNTRIES = ['NL', 'NL', 'BE', 'DE', 'GB', 'US', 'FR', 'ES', 'IT', 'SE'];

function demoExtras(userId: string) {
  let extras = demoProfileExtras.get(userId);
  if (!extras) {
    const index = db().users.findIndex((u) => u.id === userId);
    const firstWarband = db().warbands.find((w) => w.ownerId === userId);
    extras = {
      bio: index % 3 === 0 ? 'Weekend skirmisher. Paints slowly, rolls badly.' : null,
      favouriteWarbandType: firstWarband?.warband.warbandType ?? null,
      country: index % 5 === 4 ? null : DEMO_COUNTRIES[Math.max(index, 0) % DEMO_COUNTRIES.length],
    };
    demoProfileExtras.set(userId, extras);
  }
  return extras;
}

export async function fetchPlayerProfile(userId: string) {
  const user = db().users.find((u) => u.id === userId);
  if (!user) return null;
  const battles = db().battles.filter((b) => b.ownerId === userId);
  const count = (r: string) => battles.filter((b) => b.battle.result === r).length;
  return {
    id: user.id,
    displayName: user.displayName,
    avatarSeed: user.id,
    avatarPath: null,
    ...demoExtras(userId),
    joinedAt: '2026-01-15T12:00:00.000Z',
    ...demoDirectory(userId),
    stats: {
      battles: battles.length,
      wins: count('win'),
      losses: count('loss'),
      draws: count('draw'),
      warbands: db().warbands.filter((w) => w.ownerId === userId).length,
      campaigns: db().memberships.filter((m) => m.userId === userId).length,
    },
  };
}

export async function updateMyProfile(
  userId: string,
  input: { displayName: string; bio: string; favouriteWarbandType: string; country: string },
) {
  const user = db().users.find((u) => u.id === userId);
  if (!user) throw new Error('User not found.');
  user.displayName = input.displayName.trim();
  demoProfileExtras.set(userId, {
    bio: input.bio.trim() || null,
    favouriteWarbandType: input.favouriteWarbandType || null,
    country: input.country || null,
  });
}

/** Warbands the demo viewer could see: public ones, plus private ones in a
 * campaign the viewer is in — the same rule RLS applies for real. */
export async function fetchProfileWarbands(userId: string) {
  const viewer = db().viewerId;
  const myCampaigns = new Set(db().memberships.filter((m) => m.userId === viewer).map((m) => m.campaignId));
  return db()
    .warbands.filter(
      (w) =>
        w.ownerId === userId &&
        (userId === viewer || w.visibility === 'public' || (w.campaignId && myCampaigns.has(w.campaignId))),
    )
    .map((w) => ({
      id: w.id,
      name: w.warband.name,
      warbandType: w.warband.warbandType,
      rating: computeWarbandRating(w.warband),
      visibility: w.visibility,
      campaignId: w.campaignId,
      campaignName: db().campaigns.find((c) => c.id === w.campaignId)?.name ?? null,
    }));
}

export async function fetchSharedCampaigns(userId: string) {
  const viewer = db().viewerId;
  const mine = new Set(db().memberships.filter((m) => m.userId === viewer).map((m) => m.campaignId));
  return db()
    .memberships.filter((m) => m.userId === userId && mine.has(m.campaignId))
    .map((m) => ({
      id: m.campaignId,
      name: db().campaigns.find((c) => c.id === m.campaignId)?.name ?? '',
      role: m.role,
    }));
}

/** Demo directory: every third generated player is discoverable, so the
 * directory screen has rows to judge at volume. */
const demoDirectoryOverrides = new Map<string, { discoverable: boolean; lookingForCampaign: boolean }>();

function demoDirectory(userId: string) {
  const override = demoDirectoryOverrides.get(userId);
  if (override) return override;
  const index = db().users.findIndex((u) => u.id === userId);
  const discoverable = index % 3 === 1;
  return { discoverable, lookingForCampaign: discoverable && index % 2 === 0 };
}

export async function setMyDirectory(discoverable: boolean, looking: boolean) {
  demoDirectoryOverrides.set(db().viewerId, { discoverable, lookingForCampaign: discoverable && looking });
}

export async function searchPlayers(
  filters: { country: string; warbandType: string; lookingOnly: boolean; query: string },
  before: string | null,
) {
  const q = filters.query.trim().toLowerCase();
  const rows = db()
    .users.filter((u) => u.id !== db().viewerId && demoDirectory(u.id).discoverable)
    .map((u, i) => {
      const extras = demoExtras(u.id);
      const dir = demoDirectory(u.id);
      const owned = db().warbands.filter((w) => w.ownerId === u.id && w.visibility === 'public');
      return {
        id: u.id,
        displayName: u.displayName,
        avatarSeed: u.id,
        avatarPath: null,
        country: extras.country,
        favouriteWarbandType: extras.favouriteWarbandType,
        lookingForCampaign: dir.lookingForCampaign,
        joinedAt: new Date(Date.UTC(2026, 9, 30) - i * 86400000).toISOString(),
        publicWarbandCount: owned.length,
        types: owned.map((w) => w.warband.warbandType),
      };
    })
    .filter(
      (r) =>
        (!filters.country || r.country === filters.country) &&
        (!filters.warbandType || r.favouriteWarbandType === filters.warbandType || r.types.includes(filters.warbandType)) &&
        (!filters.lookingOnly || r.lookingForCampaign) &&
        (!q || r.displayName.toLowerCase().includes(q)) &&
        (!before || r.joinedAt < before),
    )
    .slice(0, 25);
  return rows.map(({ types: _types, ...r }) => r);
}
