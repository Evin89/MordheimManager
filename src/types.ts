// Core data model for the Mordheim Campaign Manager.
// See mordheim-manager-spec.md section 3.1.

export type StatLine = {
  M: number;
  WS: number;
  BS: number;
  S: number;
  T: number;
  W: number;
  I: number;
  A: number;
  Ld: number;
};

export type Injury = {
  id: string;
  name: string; // e.g. "Old Battle Wound"
  effect: string; // short rules text
  dateAcquired: string; // battle reference
  missNextGame?: boolean;
  /**
   * The characteristic change this injury applied to the model when it was
   * recorded (e.g. Chest Wound → { T: -1 }), so removing it can undo exactly
   * that. Absent on injuries recorded before the app applied penalties, and on
   * custom ones — removing those leaves the statline alone.
   */
  statChange?: Partial<StatLine>;
  /**
   * An epitaph, written at the point of death (spec §18.1). Only meaningful on
   * the injury that killed the model — prompted in the post-battle Dead Models
   * step, the one moment it is narratively relevant.
   */
  lastWords?: string;
};

/**
 * One line in a model's equipment history (spec §18.2).
 *
 * Append-only, and distinct from the `equipment` snapshot, which only ever shows
 * what a model holds *now*. Written as a side effect of actions that already
 * exist — buying, selling, the post-battle equipment-to-treasury step — so no
 * one is asked to keep a log by hand.
 */
export type EquipmentLogEntry = {
  id: string;
  itemName: string;
  action: 'acquired' | 'lost' | 'sold' | 'destroyed';
  date: string; // ISO date
  context?: string; // "Found in Exploration", "Sold at half price"
};

export type Advance = {
  id: string;
  type: 'stat' | 'skill';
  detail: string; // "+1 WS" or "Strongman"
  battleRef?: string;
};

export type EquipmentCategory = 'melee' | 'missile' | 'armour' | 'misc';

export type EquipmentItem = {
  id: string;
  name: string;
  category: EquipmentCategory;
  cost?: number;
  notes?: string;
};

export type ModelStatus = 'active' | 'missNextGame' | 'dead' | 'captured' | 'left';

/** Every status in display order — for pickers. One list, so a new status can't reach one screen and not another. */
export const MODEL_STATUSES: readonly ModelStatus[] = ['active', 'missNextGame', 'dead', 'captured', 'left'];

export type Hero = {
  id: string;
  name: string;
  /** A byname shown in parentheses after the given name (spec §18.1). */
  nickname?: string;
  unitType: string; // e.g. "Maneater Captain", "Youngblood"
  isLeader: boolean;
  isLargeCreature: boolean; // counts 20 toward warband rating
  stats: StatLine;
  statMaximums: StatLine; // racial maximums, from warband definition
  /**
   * Increases outside the maximums (Rewards of the Shadowlord, Possessed! —
   * spec §50.6). Added to the maximums wherever they are read.
   */
  maximumBonus?: Partial<StatLine>;
  /** Possessed by a Daemon (§50.6): no weapons or armour except Chaos Armour and Daemon weapons. */
  possessed?: boolean;
  xp: number;
  startingXp: number;
  advances: Advance[];
  skillLists: string[]; // which skill tables this hero may use
  skills: string[];
  /** Spell/prayer/ritual list ids this model may draw on, copied from its unit
   * definition at recruitment so a saved roster stays readable on its own. */
  spellLists: string[];
  /** Entries known, as namespaced ids into spells.json. Mirrors `skills`. */
  spells: string[];
  /** Spell id → times its difficulty was lowered by 1 for getting the same
   * spell twice (§15.3). Optional: rosters predating it simply have none. */
  spellReductions?: Record<string, number>;
  injuries: Injury[];
  equipment: EquipmentItem[];
  /** Append-only gear history (spec §18.2). Optional: warbands predating the
   * feature simply have none, and it fills forward. */
  equipmentLog?: EquipmentLogEntry[];
  status: ModelStatus;
  notes: string;
};

export type HenchmenGroup = {
  id: string;
  groupName: string;
  unitType: string; // e.g. "Ogres", "Gnoblars", "Sabretusk"
  count: number;
  isLargeCreature: boolean;
  isAnimal: boolean; // animals don't gain XP
  stats: StatLine;
  xp: number; // shared group XP
  advances: Advance[];
  equipment: EquipmentItem[]; // shared loadout
  equipmentLog?: EquipmentLogEntry[];
  notes: string;
};

export type HiredSword = {
  id: string;
  name: string;
  nickname?: string;
  type: string;
  hireFee: number;
  upkeep: number;
  isLeader: false;
  isLargeCreature: boolean;
  countsTowardMax: boolean;
  stats: StatLine;
  statMaximums: StatLine;
  xp: number;
  startingXp: number;
  advances: Advance[];
  skillLists: string[];
  skills: string[];
  spellLists: string[];
  spells: string[];
  /** As on `Hero`. */
  spellReductions?: Record<string, number>;
  injuries: Injury[];
  equipment: EquipmentItem[];
  equipmentLog?: EquipmentLogEntry[];
  status: ModelStatus;
  notes: string;
};

// Stored in its own `objectives` table (owner-only RLS), never inside the
// Warband blob below — a campaign-mate who can read a shared warband must
// never be able to see its BTB objective, which is secret by the rules.
export type BtbObjective = {
  id: string;
  warbandId: string;
  name: string;
  progress: string; // free text / counters
  completed: boolean;
};

export const WARBAND_SCHEMA_VERSION = 1;

export type Warband = {
  id: string;
  schemaVersion: number;
  name: string;
  warbandType: string; // key into warband definitions data
  /** §28 — the chosen sub-faction's id, for lists that have them (Tileans).
   * Unset on every other warband, and on Tilean rosters made before §28. */
  subfaction?: string;
  gold: number;
  wyrdstoneShards: number;
  treasury: EquipmentItem[]; // stored, unassigned equipment
  heroes: Hero[];
  henchmenGroups: HenchmenGroup[];
  hiredSwords: HiredSword[];
  notes: string;
  /** §17.2 — the rival this player has marked as their nemesis: a warband id
   * from their rivalries. Player-designated, never implied by battle count. */
  nemesisWarbandId?: string;
};

export type BattleResult = 'win' | 'loss' | 'draw';

export type BattleRecord = {
  turns?: number;
  id: string;
  warbandId: string; // which of the user's warbands this record belongs to
  date: string;
  scenario: string;
  opponents: string[]; // names/warband types
  /**
   * §17.2 — the warband id behind an entry in `opponents`, keyed by that name as
   * recorded, when the opponent was picked from a roster in the pre-battle flow
   * rather than typed. Lets rivalries follow a warband through a rename and lets
   * a player mark it as their nemesis. Optional: typed opponents and every
   * record from before this field have none, and fall back to the name.
   */
  opponentWarbandIds?: Record<string, string>;
  result: BattleResult;
  underdogBonus?: number;
  wyrdstoneFound: number;
  goldChange: number;
  casualtiesSummary: string;
  /** Own models that died this battle (heroes + henchmen + hired swords) — the
   * structured count behind the "most models lost" award. Optional: records from
   * before the field existed have no count, read as 0. */
  modelsLost?: number;
  /** Enemy models this warband took out of action — self-reported in the
   * post-battle wizard, behind the "most kills" award. Optional, as above. */
  enemiesTakenOut?: number;
  /** §34 — a friendly game: nothing reached the roster and it's never filed in a
   * campaign. Absent on every ordinary battle. */
  friendly?: boolean;
  /** §34 — the house rules the players ticked for a personal battle (friendly,
   * or a warband in no campaign), every HOUSE_RULES id. Absent on campaign
   * battles, which play to their campaign's house rules. */
  houseRules?: Record<string, boolean>;
  notes: string;
};

export type CampaignVisibility = 'public' | 'private';

/** Same two values as CampaignVisibility, but a distinct name because it
 * answers a different question: who outside the campaign may read this roster. */
export type WarbandVisibility = 'public' | 'private';

export type Campaign = {
  id: string;
  name: string; // e.g. "Border Town Burning 2026"
  usesBTB: boolean;
  visibility: CampaignVisibility;
  joinCode: string | null;
  createdBy: string; // user id
  notes: string;
  pinnedAnnouncement: string | null; // §19.3 — leader-pinned banner, null when cleared
  pinnedAnnouncementAt: string | null;
  houseRules: Record<string, boolean>; // enabled optional-rule ids (see data/houseRules)
  ledgerEnabled?: boolean;
  ledgerEnabledAt?: string | null;
  ledgerDisabledAt?: string | null;
  ledgerEnabledBy?: string | null;
  concludedAt: string | null; // set when the campaign is wrapped up; null while live
};

/** The leader manages the campaign; everyone else plays in it. Held on the
 * membership row rather than the campaign, so leadership is grantable. */
export type CampaignRole = 'campaign_leader' | 'player';

export type CampaignMember = {
  userId: string;
  role: CampaignRole;
  joinedAt: string;
  displayName: string;
};

/**
 * A warband in the public gallery. Summary only — the owner chose to let others
 * look, which is not the same as handing over the full blob to every client, so
 * the roster itself is fetched separately and read-only when actually opened.
 */
export type PublicWarbandRow = {
  id: string;
  ownerId: string;
  name: string;
  warbandType: string;
  playerName: string;
  rating: number;
};

/**
 * A campaign as it appears in the "my campaigns" overview: the campaign itself,
 * your standing in it, and enough activity to tell a live one from a dead one.
 */
export type CampaignSummary = {
  campaign: Campaign;
  /** Your own role, which is what decides whether you can manage it. */
  role: CampaignRole;
  memberCount: number;
  battleCount: number;
  /** Warbands you personally have entered in this campaign. */
  myWarbandCount: number;
};

/**
 * One row of the standings table.
 *
 * Driven by campaign *membership*, not by warbands: everyone who joined shows
 * up, including the leader and including players who haven't entered a warband
 * yet — those are the people you most need to see, since the table is how you
 * find out who's actually in the campaign. A player with no warband entered has
 * null in the warband fields rather than being omitted.
 *
 * Deliberately not the full Warband blob: this is the at-a-glance view other
 * players are allowed to see. The detailed roster is fetched separately.
 */
export type StandingsRow = {
  ownerId: string;
  playerName: string;
  role: CampaignRole;
  warbandId: string | null;
  warbandName: string | null;
  warbandType: string | null;
  rating: number | null;
  wins: number;
  losses: number;
  draws: number;
};
