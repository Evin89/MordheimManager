# Mordheim Campaign Manager — Project Specification

A mobile-first Progressive Web App for managing Mordheim warbands and campaigns, including Border Town Burning (BTB) supplement content. Online, account-based, backed by Supabase. Installed via "Add to Home Screen" on Android.

**Owner:** Evin — deployed as a Cloudflare **Worker** serving static assets at `mordheimmanager.net`, built from `main` (`wrangler.toml`). Not a Pages project: the two are grouped together in the dashboard but configured differently, and only the Worker needs a file in the repo. The former Netlify deployment at `mordheim.builderbasement.com` was switched off on 2026-11-03 and `netlify.toml` removed; `public/_headers` sets cache headers and SPA routing is `not_found_handling` in `wrangler.toml`.

---

## 0. Status & conflict register

This document started as a design brief written before any code existed. It is now maintained as a description of **the app as built**, with the parts that are still only a plan marked as such. Where the implementation departed from the design, the section says so and gives the reason — the departures are usually the interesting part.

**Conventions:** ✅ built · ◻️ not built · ⚠️ built differently from the design · ❓ open decision.

**Built and deployed:** milestones 1–6, the v2 account/campaign work (§8), the Rulebook design language (§5) with a shared UI kit and self-hosted fonts, and the shared-campaign screens. **68 warband lists** (49 at the time of this summary: 20 curated + 27 imported from mordheimer.net; the rest imported since, §30–§32) with warband-specific skill lists, **30 spell/prayer/ritual lists**, the full post-battle wizard (with the exploration roller), trading post, rules browser, public gallery, printable roster sheet, and multi-campaign membership.

Most of the feature-expansion block has since shipped too: the campaign-collaboration set (§17, §19.1/§19.3 — territory, narrative log, awards/rivalries, RSVPs, announcements, plus a campaign activity feed and end-of-campaign recap), roster/model depth (§18), all of §20 Utility (dice roller with tumble + sound, comparison, afford-filter, nav tour), the §21 bigger swings (per-model photos, custom warbands, scenario generator), the admin analytics DB layer with the split admin back-end (§23, §4.9 revised), shareable warband cards, in-battle injury/rout rolls, a per-warband legality check, hand-editing of skills/spells/advances, a Discord community link (§4.10), a static landing page (§4.11), the privacy-scoped PostHog client and its first-party reverse proxy (§23.7), gallery comments (§19.2) and push notifications (§19.4 — the project's first server-side sending). That completes the feature-expansion block, the PostHog reverse proxy (§23.7, served under `/lantern/*`) included. AI-generated battle reports, once floated as a possible next step, are **out of scope** and not planned.

**2026-11-26 — battle flow v2 (§45–§47):** the rout-test and battle-roster fixes of §45.1 are live for everyone, with stunned tracking behind a per-device beta switch (PR #78). The rest of §45 (turn tracker, wound rolls that set model states, underdog pre-fill, wizard reorder) and §46 (linked battles) are specced and decided but not built. §47 lists the follow-ups from the Rosterheim comparison, still open.

### 0.1 Conflict register

A second spec was drafted separately and merged in on 2026-08-03. It was written against the pre-implementation baseline, so it contributed four genuinely new sections (§10 deletion, §11 photos, §12 caching, §13 scale testing) and contradicted the built app in the places below. Each conflict is resolved here so no section has to argue with another.

| # | Conflict | Resolution |
| --- | --- | --- |
| 1 | Default theme: parchment vs Grimdark | ✅ **Decided (2026-09-25): Grimdark stays the default.** Parchment remains a full alternative in Account. §5.5 |
| 2 | Precaching: "disabled, online-only" vs "precache static assets" | **Already satisfied, by a better mechanism.** Runtime caching achieves the goal without a precache manifest — which is what caused the stale-shell failure. §2, §12.4 |
| 3 | `EquipmentItem.quantity` | **Dropped, deliberately.** Duplicates are duplicate rows. §3.1 |
| 4 | `BattleRecord` without `warbandId` | **Built version wins** — without it a player with two warbands got one merged W/L record. §3.1 |
| 5 | `Campaign.joinCode: string` | **Nullable in build** — the leader can revoke rather than only rotate. §3.1 |
| 6 | `HiredSword` without `countsTowardMax` | **Built version wins.** §3.1 |
| 7 | Six bottom tabs incl. "Browse" | ✅ **Resolved by §40: five tabs** (Home · Warbands · Play · Campaigns · Rules), Account as the header avatar, gallery under Warbands. §4, §40 |
| 8 | Fonts self-hosted woff2 | ✅ **Done** — `scripts/fetch-fonts.mjs` pulls the Latin woff2 subsets to `public/fonts/`, `font-display: swap`, no CDN request; SW caches them CacheFirst so they survive offline. §5.2, §12.4 |
| 9 | Dark theme "optional later, not v1" | ⚠️ **Shipped first, as the default.** §5.5 |
| 10 | "Requires login throughout, no logged-out mode" | ⚠️ **The gallery is anon-readable** (migration 0004). This has consequences for photos — see conflict 11. §8.1, §4.7 |
| 11 | Photos on public warbands are "visible to all authenticated users" | **Wrong given conflict 10** — they would be visible to the *entire internet*. Raises the moderation bar before §11 ships. §11.5 |
| 12 | Six open defects listed | **All six are fixed.** Kept as a regression checklist, not a bug list. §14 |
| 13 | Globally unique campaign names | ⚠️ **Per creator, not global** (migration 0044) — a global rule would let one group camp on a common name forever. §10.6 |
| 14 | Seed 100 real users via service-role script | **Complementary, not conflicting.** Demo mode (§13.1) gives UI volume with zero writes; a seed script (§13.2) is still needed for query and RLS performance, and must not run against the live project. |
| 15 | `staleTime` 5 min / 1 min | ⚠️ **30s globally today.** Tiered values adopted as the target. §12.1 |
| 16 | Non-goal "never blocks" vs enforced limits | **Two deliberate exceptions**, both silent-failure cases with unambiguous rules. §1, §9 |
| 17 | Section numbers 9–13 used by both drafts | **Renumbered.** New material became §10–§13; the built-app sections kept their meaning. |
| 18 | Soft delete vs `ON DELETE CASCADE` | **Internal contradiction in the incoming draft** — you cannot soft-delete a parent and cascade-delete its children. Resolved in §10.5. |
| 19 | Leader cannot leave while members remain | ✅ **Enforced in the database** (migration 0010), by a `before delete` trigger rather than a client check, since `removeCampaignMember` covers leave and remove alike. Deleting is likewise blocked while others remain (0011). Both exits exist: hand over, or promote a co-leader and step down (0012). §10.2, §10.3, §10.3.1 |

---

## 1. Goals & Non-Goals

**Goals**

- ✅ Track one or more warbands through a full campaign: roster, experience, advances, injuries, equipment, gold, wyrdstone.
- ✅ Guide the user through the complete **post-battle sequence** as a step-by-step wizard (this is the killer feature — it's the most error-prone part of Mordheim bookkeeping).
- ✅ Keep a campaign log: battles played, scenarios, opponents, results, and BTB campaign objective progress.
- ✅ Require an account and a connection; Supabase is the single source of truth, no offline writes.
- ✅ Export/import all data as a JSON file (manual backup).

**Goals (added in v2)**

- ✅ User accounts and profiles: each player has their own login and manages their own warband(s).
- ✅ Shared campaign view: all members see the battle log, warband ratings, and standings. **BTB campaign objectives remain private to their owner** (secret by the rules) — enforced by a separate table with owner-only RLS, not by client-side hiding.
- ✅ Sync across devices automatically, since Supabase is the only source of truth.

**Goals (added in practice)**

- ✅ **A player belongs to many campaigns.** The original design assumed one; two players turned out to run a league and a side campaign at once. §8.5
- ✅ **Warbands and battles exist outside a campaign.** The app used to invent a campaign called "My Campaign" on the first battle commit, so every player ended up with a campaign they never started.
- ✅ **A public gallery**, readable without an account, so a list can be shown to someone who hasn't signed up.
- ⚠️ **Painted miniature photos** — built for warbands and individual models; no crop UI, iPhone untested. §11.

**Non-Goals**

- No automated rules enforcement beyond warnings — with **two deliberate exceptions**, because in both cases the mistake is silent and the rulebook is unambiguous: the weapon-carrying limits (§9.2) and the equipment-list restrictions (§9.3). Both refuse the *assign-to-model* step; neither blocks buying into the treasury, and neither touches anything a house rule is likely to vary.
- No point-and-click battle resolution; this is bookkeeping, not a game client.
- **The app never rolls dice *for* you — but it will roll *with* you.** ⚠️ The original brief said the app must never roll at all. What shipped is narrower and better: every table offers a **Roll** button *and* a picker for entering the result of a physical die, side by side, both feeding the same handler. Injuries, advances, rare-item availability and Exploration all work this way. The rule that actually holds is that **no outcome is ever applied without the player choosing it** — the app never rolls silently, never rolls on your behalf mid-flow, and never denies you the physical die. Anywhere a new table is added, it inherits this pattern; see §15.

---

## 2. Tech Stack

- ✅ **Vite + React + TypeScript.** Plain React; the Preact alias was never needed.
- ✅ **Tailwind CSS.** Two complete themes (§5.5). ✅ Grimdark is the default (decided, conflict 1).
- ✅ **State:** TanStack Query for all server data. Zustand for transient UI state (`src/store/useAppStore.ts` for the in-progress post-battle wizard, `useConnectionStatus.ts` for the connection banner). **No persistence middleware** — _scoped by §4.3.2 (revised): the battle-draft slice of the store is persisted to `localStorage` so a reload can restore an in-progress battle; everything else in the store stays transient._
- ✅ **Backend:** Supabase — auth, Postgres, row-level security, and `SECURITY DEFINER` RPCs for campaign creation and join-by-code.
- ✅ **Storage:** Supabase Postgres is the sole source of truth. `WARBAND_SCHEMA_VERSION` on every warband blob.
- ⚠️ **Installability & asset caching.** `vite-plugin-pwa` for the manifest, plus **runtime caching only — no precache manifest** (`globPatterns: []`). This is not the same as "no caching", and it is what resolves conflict 2:

  | Request | Strategy | Why |
  | --- | --- | --- |
  | HTML shell (navigations) | `NetworkFirst`, 3s timeout, single fixed cache key | A new deploy is picked up as soon as there's a connection. One key because the host serves the same `index.html` for every path (`not_found_handling` in `wrangler.toml`), so per-URL storage would cache identical copies *and* leave a deep link like `/rules` uncached until visited online. |
  | `/assets/*.js`, `*.css` | `CacheFirst`, 60 entries / 30 days | Content-hashed, so a given URL's bytes can never change. A new deploy requests new filenames, which simply miss. |
  | Fonts and images | `StaleWhileRevalidate`, 60 entries / 30 days | |
  | Supabase | **Never cached** | Warbands, campaigns and battles must never come from a stale copy. |

  A precache *manifest* is what made two correct deploys look broken: workbox served the previous `index.html` out of `workbox-precache-v2` indefinitely, so the app kept booting an old bundle until site data was cleared. Runtime caching gives the same repeat-visit saving without a manifest that can pin a stale shell. **Do not reintroduce `globPatterns` for HTML.**
- ✅ **Chunk-load recovery.** Every route screen in `App.tsx` is `React.lazy`-loaded. The fix above keeps the HTML shell itself fresh, but not an open tab that was already sitting on the *previous* shell when a deploy replaced the build's hashed chunk filenames: an in-app link (client-side navigation, no HTML fetch) that then tries to `import()` a route chunk which no longer exists 404s, and with no error boundary above `<Suspense>` that unmounted the whole tree to a blank page — reported live as "the app goes black on a link click, but reloading fixes it." `ChunkErrorBoundary` (`src/components/ChunkErrorBoundary.tsx`) wraps the router's top-level `<Suspense>` and catches this specific failure (matched by message, since browsers throw it as a plain `Error` with no shared class): it reloads once automatically, silently picking up the current shell and chunk manifest, and only falls back to a visible "Reload" prompt if a second consecutive load still fails — which means a genuinely broken deploy, not a stale tab. Verified by throwing the real error text from a test route and watching it auto-recover on the first hit and land on the fallback on the second, deliberately-unrecovered one.
- ✅ **Deploy:** Cloudflare Workers (static assets), standard Vite build, from `main`. The Netlify host was switched off and `netlify.toml` removed on 2026-11-03.
- ✅ **UI language:** English. All strings in `src/strings.ts`.

**Environment:** `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, in `.env.local` locally and in the Cloudflare Workers build variables. No service-role key is ever present client-side or in the repo — see §13.2 for the one script that needs one.

---

## 3. Data Model

All game-content tables live in **static JSON/TS data files**, separate from user data, so content can be added or corrected without touching app logic.

### 3.1 Core entities

As implemented in `src/types.ts`. Differences from the original sketch are called out inline.

```ts
type StatLine = {
  M: number; WS: number; BS: number; S: number;
  T: number; W: number; I: number; A: number; Ld: number;
};

type ModelStatus = 'active' | 'missNextGame' | 'dead' | 'captured' | 'left';

type EquipmentItem = {
  id: string;
  name: string;
  category: 'melee' | 'missile' | 'armour' | 'misc';
  cost?: number;
  notes?: string;
  // NOTE: no `quantity` (conflict 3). A stack of three swords whose middle one
  // is Gromril is not one row with a count, and the weapon limits in §9.2 count
  // carried weapons, which a quantity field makes ambiguous. Duplicates are
  // duplicate entries.
};

type Hero = {
  id: string;
  name: string;
  unitType: string;          // e.g. "Maneater Captain", "Youngblood"
  isLeader: boolean;
  isLargeCreature: boolean;  // counts 20 toward warband rating
  stats: StatLine;
  statMaximums: StatLine;    // racial maximums, from the warband definition
  xp: number;
  startingXp: number;
  advances: Advance[];
  skillLists: string[];
  skills: string[];
  injuries: Injury[];
  equipment: EquipmentItem[];
  photo?: ModelPhoto;        // planned, §11
  spellLists: string[];      // lists this model may draw on
  spells: string[];          // entries known — mirrors `skills`
  status: ModelStatus;
  notes: string;
};

type HenchmenGroup = {
  id: string;
  groupName: string;
  unitType: string;
  count: number;
  isLargeCreature: boolean;
  isAnimal: boolean;         // animals don't gain XP
  stats: StatLine;
  xp: number;                // per member, not per group — see §3.2
  advances: Advance[];
  equipment: EquipmentItem[];// shared loadout, priced per model on purchase
  photo?: ModelPhoto;        // one per group, not per model — planned, §11
  notes: string;
};

type HiredSword = {
  id: string;
  name: string;
  type: string;
  hireFee: number;
  upkeep: number;
  isLeader: false;
  isLargeCreature: boolean;
  countsTowardMax: boolean;  // false by the rules; a field so house rules can differ
  stats: StatLine;
  statMaximums: StatLine;
  xp: number;
  startingXp: number;
  advances: Advance[];
  skillLists: string[];
  skills: string[];
  injuries: Injury[];
  equipment: EquipmentItem[];
  photo?: ModelPhoto;        // planned, §11
  spellLists: string[];      // lists this model may draw on
  spells: string[];          // entries known — mirrors `skills`
  status: ModelStatus;
  notes: string;
};

type Warband = {
  id: string;
  schemaVersion: number;
  name: string;
  warbandType: string;
  gold: number;
  wyrdstoneShards: number;
  treasury: EquipmentItem[];
  heroes: Hero[];
  henchmenGroups: HenchmenGroup[];
  hiredSwords: HiredSword[];
  photo?: ModelPhoto;        // group shot — planned, §11
  notes: string;
  // The BTB objective is deliberately NOT stored here. It lives in its own
  // `objectives` table with owner-only RLS (§8.3) — inside this jsonb blob it
  // would be readable by every campaign member who can read the warband.
};

// Planned, §11. A storage path, never a URL: signed URLs expire, so storing one
// would bake an expiry into the warband blob.
type ModelPhoto = {
  storagePath: string;
  width: number;             // of the stored, already-downscaled image
  height: number;
  uploadedAt: string;        // ISO 8601
};

type Injury  = { id; name; effect; dateAcquired: string; missNextGame?: boolean };
type Advance = { id; type: 'stat' | 'skill'; detail: string; battleRef?: string };

type BtbObjective = {
  id: string; warbandId: string; name: string; progress: string; completed: boolean;
};

type BattleRecord = {
  id: string;
  warbandId: string;         // added (conflict 4): which of the owner's warbands
  date: string;              // this belongs to. Without it, a player with two
  scenario: string;          // warbands got one merged W/L record.
  opponents: string[];
  result: 'win' | 'loss' | 'draw';
  underdogBonus?: number;
  wyrdstoneFound: number;
  goldChange: number;
  casualtiesSummary: string;
  notes: string;
};

type Campaign = {
  id: string;
  name: string;
  usesBTB: boolean;
  visibility: 'public' | 'private';
  joinCode: string | null;   // nullable (conflict 5): the leader can revoke
  createdBy: string;
  notes: string;
};

type CampaignRole = 'campaign_leader' | 'player';
type CampaignMember = { userId: string; role: CampaignRole; joinedAt: string; displayName: string };
type WarbandVisibility = 'public' | 'private';

// Planned, §4.5.
type CampaignEvent = {
  id: string; campaignId: string; title: string;
  eventDateTime: string;     // ISO 8601, date + time
  location?: string; notes?: string; createdBy: string;
};
```

**Read models** — shapes that exist only to be rendered, kept deliberately narrower than the full blob so a screen can't leak more than it should, and so list queries never touch the jsonb (§12.2):

```ts
type PublicWarbandRow = { id; ownerId; name; warbandType; playerName; rating };

type CampaignSummary = {
  campaign: Campaign; role: CampaignRole;
  memberCount: number; battleCount: number; myWarbandCount: number;
};

// Driven by *membership*, not by warbands, so a player who has joined but not
// yet entered a warband still appears — most often the leader, who sets the
// campaign up before building a roster and so used to be absent from their own
// standings. That was defect 1 in the incoming draft; see §14.
type StandingsRow = {
  ownerId; playerName; role;
  warbandId: string | null; warbandName: string | null;
  warbandType: string | null; rating: number | null;
  wins: number; losses: number; draws: number;
};
```

### 3.2 Derived values (computed, not part of the stored blob)

- ✅ **Warband rating** (`src/lib/rating.ts`) = (models × 5) + accumulated XP; large creatures count **20**. Dead, captured and departed models are excluded.
  - A henchmen group's `xp` is the Experience of *each* member, so it counts once per model: `(5 or 20 + group.xp) × group.count`. Counting it once per group understated a group of five veterans by four times their XP.
  - ✅ **Hired Swords use the rulebook's own flat per-type bonus**, not the generic formula. `hiredSwords.json` already carried the real figure as free text ("+22 points, plus 1 point per Experience point he has." for a Pit Fighter) — the gap was never sourcing, only that nothing read it: a structured `ratingFlatBonus` field was added alongside the display text (one per entry, extracted from it — the format is identical across all seven), and `computeWarbandRating` now looks it up by `sword.type`, which `createHiredSwordFromDefinition` already sets to the definition's own `name`, so the two can't drift apart. Falls back to the generic 5/20 formula for a type that doesn't resolve (a future entry added without a confirmed figure), rather than guessing. Verified live: hiring a Pit Fighter now raises rating by 22, not 5.
  - `rating` is also a denormalized column on `warbands`, recomputed and rewritten on every save, so standings never parse jsonb. Never treated as authoritative input. This is the column §12.2 depends on.
- ✅ **Racial maximums** live in one file (`racialMaximums.json`, 29 profiles); every unit points at one by `racialProfile` instead of 125 units each restating the same nine numbers. Centralising closed a real gap: **31 units had no maximums at all**, so they silently received a line of zeroes — and a zero maximum reads as "already at the cap", which blocked every advance. All 125 units that *did* carry hand-entered numbers agreed with their profile exactly, so nothing changed behaviour except the gaps closing.
  - **A unit that cannot gain Experience gets no profile**, deliberately: it never advances, so a ceiling is meaningless and inventing one implies it could. The resolver returns null rather than a fabricated line.
  - Three units keep per-unit numbers, their race having no published profile: Carnival of Chaos's Plague Bearers, Nurglings and Plague Cart.
  - A promoted Henchman ("That Lad's Got Talent") takes his unit type's racial ceiling. He used to be handed *his own current stats* as maximums, freezing him at the numbers he was promoted with.
  - He also keeps the equipment he carried in the group: a group's `equipment` is what *each* member carries, so the promoted Hero gets a copy (fresh item ids) and the group keeps its list for the remaining members. He used to arrive with no equipment at all (issue bd6ab585).
  - Promoting the **last** member disbands the group: it is removed from the roster rather than left behind at count 0, and its equipment goes with him (nothing to the treasury — there is no keep/delete choice as there is for a wiped-out group). The post-battle summary (`buildDiffSummary`) now logs every promotion, and says so when the group is disbanded.
- ✅ **Max warband size / hero slots** from the warband definition (`src/lib/warbandLimits.ts`). Hired Swords excluded via `countsTowardMax`.
- ✅ **Total upkeep** = sum of hired sword upkeep fees.
- ✅ **Advance eligibility** (`advanceEligibility.ts`, `xpThresholds.ts`).

### 3.3 Static game data files

```
/src/data/
  warbands/              22 files, one per warband type
    maneaters.json         amazons-lustria.json      amazons-mordheim.json
    averlanders.json       battle-monks-of-cathay.json  beastmen-raiders.json
    black-orcs.json        carnival-of-chaos.json    cult-of-the-possessed.json
    dwarf-treasure-hunters.json  gunnery-school-of-nuln.json  kislevites.json
    lizardmen.json         marienburgers.json        middenheimers.json
    orc-mob.json           ostlanders.json           reiklanders.json
    sisters-of-sigmar.json skaven.json               undead.json
    witch-hunters.json
  equipment.json         142 entries: common, rare, and the full Miscellaneous list
  skills.json            Combat, Shooting, Academic, Strength, Speed + warband-specific
  injuries.json          hero serious injury table (D66)
  advances.json          advance roll tables (heroes 2D6, henchmen)
  xpThresholds.json      hero and henchman advance thresholds
  wyrdstonePrices.json   selling table by warband size
  hiredSwords.json       Hired Sword profiles, hire fee, upkeep, skill lists
  scenarios.json         scenario list with page references
  exploration.json       the D66 Exploration chart
  specialRules.json      12 rules shared across warbands, referenced by unit
  racialMaximums.json    29 racial ceilings, shared by every advancing unit
  spells.json            10 spell/prayer/ritual lists, 60 entries
  rules.json             the in-app rules browser index
  changelog.json         user-facing release notes, rendered at /account/changelog
  types.ts               the definition format
  warbandRegistry.ts     imports every warband file; A–Z ordering; unit/rule lookups
  btb/
    objectives.json      campaign objectives
    dramatisPersonae.json
```

**Data sourcing rule (unchanged and still enforced):** populate from the rulebook and the Border Town Burning PDF. Do **not** generate stat lines, prices, or table entries from memory. Anything unverified stays an explicit `TODO: verify vs rulebook p.XX` rather than a plausible guess — a wrong Strength value is worse than a visible gap, because it looks finished.

These files never change at runtime, which is why §12.1 gives them `staleTime: Infinity`.

**Warband definition format** (`src/data/types.ts`) covers hero slots (type, max count, cost, starting XP, skill access, stat line, stat maximums, equipment lists), henchmen types (cost, animal flag, large flag, max count), starting gold, min/max warband size, `equipmentLists`, `exclusiveEquipment` (including dice-priced items carried as `priceRange` text), `rareItemRollBonus`, and both `specialRules` (named, structured) and `notes` (prose not yet split out).

⚠️ **Named special rules are a partial migration.** 39 units still carry rules as unsplit prose under `notes`, shown behind a "to do" badge — visible and honestly labelled rather than dropped.

---

## 4. Screens

Mobile-first. Bottom tab bar on phones, left rail on wider screens.

**Tabs:** Home · Warbands · Play · Campaigns · Rules — each with its label under the icon on phones. **Account** is the avatar in each tab screen's header (and at the foot of the desktop rail), not a tab. See §40.

✅ Conflict 7 resolved by §40: seven tabs (eight signed out), icon-only on phones, became five labelled ones. Trading lives on each roster; the gallery, compare and custom warbands under Warbands; dice, map and solo under Play; the player directory under Campaigns.

Nav highlighting is not plain path-prefix matching: one ordered table, `navTargetForPath` (`src/lib/navTabs.ts`), maps every path to a tab or the avatar, and `scripts/check-nav-coverage.mjs` fails the build if a route in `App.tsx` maps to nothing (§40.1).

### 4.1 Warband list & roster ✅

- `/warbands` — name, type, rating, gold, shard count.
- `/warbands/:id` — heroes, then henchmen groups, then hired swords. Each row: name, type, XP progress to next advance, injury badges, "miss next game" flag.
- `/warbands/new` — pick from 22 lists (A–Z, with source and fan-supplement grade), name it, done.
- Add hero / henchmen / hired sword each have their own route and validate slot limits, warband maximums, and gold.
- ✅ **Henchmen count is a real number input** — `type="number" inputmode="numeric" min="1"`, select-on-focus, so you type "7" rather than tapping + seven times. Steppers supplement typing, never replace it. The same rule holds everywhere a quantity is entered (gold, shards, XP): see §5.4.
- ✅ Roster rows carry the collapsed profile block §5.3 asks for, so a warrior's Toughness is readable while deploying without opening him.
- ✅ Photo thumbnails at the left of each row (§11.4) — no placeholder when absent, deliberately.

#### 4.1.1 Printable roster sheet ✅

`/warbands/:id/print` renders the warband as a sheet you can put on the table, laid out after the official Games Workshop sheet (1999) — same sections in the same order, and its field names, so anyone who has filled one in by hand knows where to look. Ours is drawn from scratch in the app's own type and rules; it carries no Games Workshop artwork or branding.

| Section | Fields |
| --- | --- |
| Header | Warband name, warband type, player |
| Heroes | Name, type, statline, Experience track, Equipment, "Skills, injuries, etc" |
| Hired Swords | As Heroes. The original has no such section — you wrote them in among the heroes — but the app models them separately, and on the table they are what a hero is: one named model with a statline. |
| Henchmen | Count, group name, type, statline, Group experience, Equipment, Special rules |
| Foot | Stored equipment, Treasury (gold / shards), Warband rating, ruled Notes |

The **Experience track** is the real one: 90 boxes in three rows of 30 for a Hero, 14 for a Henchman, thick-bordered at every advance threshold. Those numbers were already in `xpThresholds.json`, read off the official PDF. The one thing the app adds over a photocopy is that it knows the total, so the boxes arrive ticked.

Dead, captured and departed models are left off — the sheet is what you carry to a game, and `isInWarband` in `lib/rating.ts` is now the single definition of who is still in the warband, shared with the rating so the two cannot disagree. The rating box shows its working (experience, members, total) because that number gets read out to an opponent before a game.

**Output goes through the browser's print path, not a PDF library.** Generating a file would mean either shipping a layout engine and embedding Alegreya and IM Fell — a few hundred kB for one screen — or rasterising with html2canvas, which turns a sheet made almost entirely of small numbers into a blurry image. Printing keeps the text vector, uses the fonts already loaded, offers "Save as PDF" on every desktop browser and both mobile OSes, and also prints. The screen is a real route rather than a hidden frame, so what you see before pressing the button is what comes out.

`.print-sheet` redefines the §5.1 theme variables rather than restyling components: one block in `index.css`, and every `text-ink`/`border-ink`/`bg-parchment` inside it lands as ink on white without any component knowing it is on a sheet. Neither theme is printable as it stands — Grimdark is a solid black page and an empty cartridge, and even Rulebook's parchment is a beige flood fill costing ink for nothing.

Those overrides sit **outside** `@media print`, so the sheet is black on white on screen as well. Inverting it silently at the print dialog broke the screen's one promise, and hid the ink cost until the paper was already coming out. The preview is also held to 750px — A4 less its margins (210mm − 2×10mm = 190mm ≈ 718px at 96dpi) plus the screen padding `@page` replaces — so it breaks its lines exactly where the printout will. `print-color-adjust: exact` is still needed at print time, because browsers drop backgrounds when printing and the ticked Experience boxes *are* backgrounds.

**Print credit.** The roster footer places the 20px ink emblem, the “Mordheim Manager” wordmark in 14px Pirata One and `mordheimmanager.net` in Alegreya Sans on the left. The print date stays on the right. The roster uses the same `<PrintBrand>` component and emblem as the event sheet (§43.12).

### 4.2 Hero / henchman / hired sword detail ✅

- Full stat line via `ProfileBlock` (§5.3), editable, with racial maximum warnings — a stat at maximum is flagged and the reason named, rather than the input silently refusing.
- XP tracker with ± and direct typing, threshold markers, and an "Advance due!" banner.
- Advance flow: the user rolls physical dice and taps the result.
- Injuries with effects; equipment moved between model and treasury, subject to §9.2 and §9.3.
- Hired swords share the screen, showing hire fee and upkeep, excluded from slot limits.
- ✅ **Spells, prayers or rituals** for casters — its own block after skills, rolled or chosen in place. §15.

### 4.2.1 Hand-editing a model's skills, spells & advances ✅

The unit detail screen (§4.2) lets you edit the statline, XP, injuries and equipment by hand, but **skills only ever arrived through the advance flow** — there was no way to remove one. Copying an existing paper roster into the app is exactly where this bites: a mis-tapped skill during data entry had no correction path short of deleting and rebuilding the model. Spells already had hand-editing (§15.3, point 3); skills did not, and the two are the same shape.

This section adds hand removal for skills, formalises it for spells, extends it to advances, and puts **one designed confirm** in front of all three.

#### The confirm tier — `<ConfirmAction>`

§5.4 requires every destructive action to carry a confirm step. These three are destructive but **re-derivable** — a removed skill, spell or advance can be added straight back — so they do **not** use §10.1's `<ConfirmByTyping>` (that tier is for the unrecoverable: warbands, campaigns, players). They also must **not** use the browser's `confirm()`, which §5.4 rules out. The right weight is a new lighter sibling in the same confirm family:

`<ConfirmAction>` — a designed inline confirm, sharing `ConfirmByTyping`'s design language minus the text-input gate:

- **Inline expanding panel, not a modal.** Rendered in place on the row being edited, so the user is looking at the thing they are removing. Pop-ups get dismissed reflexively.
- Shows **what is being removed** (the skill/spell/advance name) and **what else it affects** — the impact lines below. Where there is no downstream effect, the impact line is omitted rather than padded.
- A single confirm button carrying the `blood` accent (§5.1), sitting alone with no competing primary button — the same rule §10.1 gives for its delete button. Cancel is the plain, default, safe action.
- On mobile, scroll the panel into view on open so the confirm isn't under the fold or the keyboard.
- Respects `prefers-reduced-motion` for the expand (§5.4).
- After success: apply the change, collapse the panel, and show a toast naming what was removed ("Removed skill: *Quick Shot*") so the action is legible and — since it's re-derivable — obviously reversible by re-adding.

`<ConfirmAction>` is reused for all three removals below and is available to any future re-derivable destructive action, the way `<ConfirmByTyping>` is for the unrecoverable ones. Between them they satisfy §5.4 for the whole app: type-to-confirm for what can't be re-derived, `ConfirmAction` for what can.

#### What each removal shows and touches

| Ability | Trigger | Impact text | Downstream |
| --- | --- | --- | --- |
| **Skill** | Remove control on the skills block | "Remove *[skill]* from *[model]*?" | ✅ §9.3 — decided below. Impact line appears **only** when the skill is lifting an equipment restriction that assigned gear currently relies on. |
| **Spell / prayer / ritual** | Remove control on the magic block (§15.4) | "Remove *[spell]* from *[model]*?" | None. Spells don't affect rating (§3.2, §15.5) and nothing else references a known spell. Plain confirm, no impact line. |
| **Advance** | Remove control on an entry in the advance list | "Remove this advance from *[model]*'s record?" | ✅ Advance semantics — see below. |

#### ✅ Skill removal and the §9.3 equipment interaction (decided: warn, don't block)

A skill can be the only reason a model may *use* a weapon: **Weapons Training** lifts the per-model list restriction for hand-to-hand weapons, **Weapons Expert** for missile weapons (§9.3, rule 3). Remove that skill while such a weapon is assigned and the loadout silently becomes ineligible.

Three ways to handle it; the confirm design is the same, only the impact line and the post-action differ:

- **(a) Warn and let stand** — name the now-ineligible items in the impact line, remove anyway. Simplest; leaves the roster in a state the shop wouldn't have allowed.
- **(b) Block while dependent gear is assigned** — refuse removal until the items are unassigned, and say which. Safest for rules-correctness; traps a user who is *correcting* an entry and knows the paper roster is right.
- **(c) Remove and flag** — remove the skill, and surface the newly-ineligible items as a warning badge on the roster row (reusing the §9.3 eligibility check that already exists), left for the player to resolve.

**Recommended default: (c) remove-and-flag.** It matches the app's settled stance everywhere outside the two §9.2/§9.3 *assign-step* refusals: warn, don't block (§1). Removal is not an assign step, so it inherits the warn side of that line. The impact line inside the confirm names the affected items ("*[model]* is carrying *[item]* under this skill; it will be flagged as ineligible"), and the flag persists on the roster until the player unassigns the item or re-adds a lifting skill.

#### ✅ Advance removal semantics (decided: pure log correction, opt-in grant removal)

Advances are a **log** (`Advance[]`), stored separately from the effects they granted: a stat advance's number lives in `stats` (edited directly per §4.2), and a skill/spell advance's grant lives in `skills`/`spells`. Removing a log entry therefore does **not** automatically undo its effect, and it shouldn't try to guess — the current statline is authoritative and the user may already have hand-corrected it.

**Advance removal is a pure log correction, with one opt-in.** By default it touches neither the statline nor a granted skill/spell — the current statline is authoritative (§4.2). The confirm says so plainly:

> "This removes the advance from *[model]*'s record. It does **not** change the statline — edit that directly if needed."

Two settled behaviours:

1. **Skill/spell advances (`type: 'skill'`) offer to remove the linked grant.** §15.3 records a spell taken via advance as a skill advance whose `detail` names the entry, so the advance and its grant are linked by `detail`. When the advance being removed is a `skill` type, `ConfirmAction` shows an **optional second line, defaulted off** — "Also remove the granted skill/spell: *[grant]*" — and the user ticks it to drop the grant in the same action. Off by default keeps removal predictable; the tick handles the mis-tap case in one panel. If the tick removes a *skill* that lifts an equipment restriction, the §9.3 flag applies exactly as for a direct skill removal.
2. **Removal re-opens "Advance due!".** `advanceEligibility` (§3.2) counts advances-owed as *(thresholds crossed) − (advances taken)*, so removing an advance while keeping the XP re-surfaces the "Advance due!" banner (§4.2). This is the honest state — the record would otherwise disagree with the XP — and the banner is a prompt, not a forced action. The confirm does not mention it; the banner reappearing is self-explanatory.

#### Add-by-hand, to match spells

Spells already have a by-hand add path (§15.3, point 3: "add or remove by hand, for corrections and house rules"). Skills get the mirror of it on the same skills block: a picker over the model's own `skillLists` (§9.3's list-restriction rules apply — a model adds from its own lists unless a skill lifts that), so a roster copied from paper can be reconstructed exactly without going through the advance flow. **Adding is not gated by `ConfirmAction`** — adding is not destructive; only removal is.

#### Build note

New reusable component `<ConfirmAction>` alongside `<ConfirmByTyping>`. Skills block on the unit entry gains add + remove controls mirroring `<SpellPicker>`'s by-hand path (§15.3); the magic block's existing remove wraps in `ConfirmAction`; the advance list gains a remove control, with the opt-in grant-removal line for `skill`-type advances. The §9.3 flag reuses `equipmentEligibility.ts` — no new eligibility logic, only a new place that reads it. One open call: §9.3 skill→equipment handling defaults to **(c) remove-and-flag**.

### 4.3 Battle flow ✅

_Being reworked by **§45** (battle flow v2: rout fixes ✅ live, turn tracker ◻️, wizard reorder ◻️) and extended by **§46** (two players linking their apps for one battle ◻️). Read those sections for anything they amend._

⚠️ Wider than the single wizard originally specced. Three screens, because players wanted the roster in front of them *during* the game:

- **Pre-battle** — scenario (with page reference), opponent picked from the campaign's other warbands rather than typed free-hand.
- **During-battle** — mark models out of action as they go down, so nobody reconstructs the casualty list from memory afterwards.
- **Post-battle wizard** — the original eight steps, staged and committed only at the end:

1. **Battle info** — scenario, opponents, result, date.
2. **Injuries** — per hero out of action: roll D66 on the physical table, tap the result. Henchmen: the D6 died-or-fine choice, rolled by the user.
3. **Experience** — per-model XP with quick buttons for the standard awards; underdog bonus field.
4. **Advances** — everyone who crossed a threshold, resolved as in §4.2.
5. **Dead models cleanup** — equipment to treasury or lost, models removed, emptied groups deletable.
6. **Income** — wyrdstone found, then the selling price for the current warband size. Plus **Exploration**: the D66 chart, with gold and shards banked automatically (§16 for what isn't).
7. **Upkeep & recruiting** — pay hired swords, warn on insufficient gold; Trading follows the commit (§4.3.3).
8. **Confirm** — full diff summary. The commit writes the BattleRecord and updated warband, and stages the pre-battle warband in `previous_data` for a **single-level undo**.

_Superseded by §4.3.2 below: in-progress state is no longer simply lost on close. It persists to a per-warband battle draft and is offered for restore on return — the honesty moved from a warning about loss to a restore prompt._

### 4.3 (revised) — Battle flow, playtest revisions ✅ (built)

Three items from a real game. All three land on the **during-battle** screen and its state: it needs to record more (enemy casualties, wyrdstone counters), and — the one that hurt in play — that state must survive a page refresh.

These sections revise §4.3, add a transient type to §3.1, add one scenario flag to §3.3, and **supersede** two earlier decisions (§2 "no persistence middleware" and the §4.3 note that in-progress state is simply lost on close). Both supersessions are scoped and justified below rather than applied silently.

**As built** — shipped to the three proposed defaults (tally-only enemy casualties, prompt-on-drop, `localStorage`-only), with two scoped deviations from the sketch below, both called out inline:

- **One persistence key, not per-warband.** The Zustand battle-session slice persists under a single `mordheim.battleDraft` key holding every warband's draft (each entry restores per warband exactly as a per-warband key would), rather than `mordheim.battleDraft.{warbandId}`.
- **Wizard step-progress is not persisted.** Only the during-battle session persists; the post-battle wizard re-derives its draft from that restored session on entry (feeding enemy-OOA → XP and wyrdstone → income). So a refresh **mid-wizard** restarts the wizard from the restored session rather than resuming on the same step — the reported bug (losing during-battle state) is fixed; mid-wizard resume was not in scope.

The two `TODO: verify vs rulebook` items (the exact per-enemy XP wording, and which scenarios carry counters) remain open — per §3.3 they are not set from memory. Alongside this, the during-battle and shared-roster cards gained skills and special-rules disclosures (matching the equipment rows) — a separate readability change, not part of this revision.

#### 4.3.1 During-battle screen ✅ (expanded)

The screen kept its original job — mark your own models out of action as they fall, so nobody rebuilds the casualty list from memory — and gains two things the post-battle wizard was silently assuming the player still remembered.

##### A. Enemy taken out of action ✅ (built)

_Revisited for linked battles in **§46.5.1**: there the player whose model fell attributes the kill, and it feeds the other player's counter. Unlinked battles keep the self-reported tally below._

**The gap:** the wizard's Experience step (§4.3 step 3) awards XP but had no source for the *per-enemy* award. A hero earns **+1 Experience for each enemy model they put out of action** — `TODO: verify exact wording and scope vs rulebook (Experience section)`. With no way to record it during the game, that award was being entered from memory at the end, which is exactly the error-prone bookkeeping the app exists to remove.

**What's built:** a small **"enemy OOA" stepper on each of your own models** on the during-battle screen — most usefully on heroes, since the per-kill award is theirs. Tap +1 the moment your model takes an enemy down. The screen shows a running warband total so the tally can be sanity-checked against the table.

- The count is a property of *your* model, not the opponent's roster. The app deliberately does **not** mark the opponent's actual models out of action: the enemy warband belongs to another player (§4.3 pre-battle picks it from the campaign), and reaching into someone else's roster mid-game is both a permissions question and more than the rules need. What the rules need is "how many did this hero drop," and that is a number on your side.
- **Feeds forward:** at step 3, each hero's enemy-OOA tally pre-fills its own XP quick-button (`+1 per enemy`), added to the standard Winning-Leader / Survives awards. Nothing is applied without the player confirming the step, per §1 — the tally is a *default*, not a silent write.
- Henchmen: the per-enemy award is a hero rule, so henchmen groups get no enemy-OOA stepper. If a house rule ever grants it, it goes on the henchmen type explicitly (same discipline as §15.2).

✅ **Resolved — tally only.** Built as the lightweight per-hero counter; *which* enemy models fell is not recorded in the battle record. Revisit only if both players routinely use the app. The stepper is placed on heroes **and hired swords** (both single models that earn XP), not henchmen groups.

##### B. Wyrdstone counters ✅ (built)

**The gap:** several scenarios have models physically carrying wyrdstone shards during the game (Wyrdstone Hunt and kin — `TODO: verify which scenarios use counters vs rulebook Scenarios chapter`). Where that shard total is what you bank afterwards, it has to be tracked *on the model* during play, because if the carrier goes down the shard is dropped and may change hands.

**What's built:** a **per-model wyrdstone-shard counter** on the during-battle screen, behind a toggle. The §3.3 flag is unverified and unset, so as built the counter is **off by default and revealed on demand** (and would auto-show once a scenario is flagged). Increment when a model picks a counter up, decrement when it's handed off or dropped.

- **On out-of-action:** when a model carrying shards is marked OOA, the app flags the carried count as **dropped** rather than silently zeroing or silently keeping it — the physical counter is on the table and its fate is a table decision. The player then reassigns it to whoever picked it up, or marks it lost.
  ✅ **Resolved — (a).** A downed single carrier's shards move to a **dropped pile** shown in the capture summary; the player reassigns by tapping **+** on whoever picked them up (which draws from the pile first), or **marks the pile lost**. Henchmen groups are left to the player, since "which member carried it" is unknown.
- **Feeds forward:** at step 6 (Income), the sum of shards still carried by surviving models pre-fills **wyrdstone found**, editable as always. This replaces re-counting from memory at the end.
- **Not scenario-gated away entirely:** the counter can be shown on demand even for an unflagged scenario (house rules, oddities), but it is hidden by default there to keep the common case uncluttered.

#### 4.3.2 Battle draft persistence ✅ (built) — the refresh fix

**The bug, as hit in play:** refreshing the app (or the OS reloading a backgrounded PWA tab, which is routine on a phone) wiped the during-battle notes, OOA marks, and now the tallies above. §4.3 previously said in-progress state was transient and the player was "warned rather than told a lie about autosave." A real game showed that honesty about the loss is not the same as not losing the work — the player still lost it.

**The decision:** persist the in-progress battle so a reload restores it. This is autosave now, done properly — so the old warning is replaced by a restore, not kept alongside one.

**Mechanism:**

- A single **battle draft** (the during-battle session) captures the in-progress battle: pre-battle selections, during-battle OOA marks, enemy-OOA tallies, wyrdstone counters, and free-text notes. _(As built: the post-battle wizard's own step progress is **not** persisted — the wizard re-derives from this session on entry.)_
- It is persisted to **`localStorage`** under a single `mordheim.battleDraft` key holding every warband's draft, written on each change (not debounced — the writes are small and tap-frequency). Concretely: the battle-session slice of the Zustand store gets persistence via `zustand/persist`; the rest of the store stays transient.
- On opening the battle flow for a warband with a saved draft, show a **restore banner** — "Resume the battle in progress?" with **Resume** and **Discard**. Never auto-resume silently and never auto-discard: a stale draft the player forgot about, silently reloaded, is its own confusion.
- The draft is **cleared** on two events only: a successful commit (step 8 writes the BattleRecord and warband, then deletes the draft), or explicit Discard. A failed commit leaves the draft intact so nothing is lost to a network error — consistent with §8.4's connection-lost banner.
- One draft per warband. Starting a new battle while a draft exists routes through the restore banner rather than overwriting.

**Why this does not break online-only (§8.4).** Nothing here writes game state to the server before commit. The draft is transient UI state that happens to outlive a reload; the server is still the sole source of truth for anything *committed*. The optimistic-concurrency check (§8.4) is unaffected — it still runs at commit against the warband's `updated_at` at commit time, not at draft time.

**⚠️ Supersedes:**

- **§2 "No persistence middleware."** Now scoped: the battle-draft slice is persisted; everything else in the store remains transient with no persistence. Update §2's wording to say so rather than reading as a blanket ban. _(Applied — see §2.)_
- **§4.3 "If the app closes mid-wizard that progress is lost — the user is warned rather than told a lie about autosave."** Replace with: progress is saved to a per-warband draft and offered for restore on return; the honesty is now in the restore prompt, not in a warning about loss. _(Applied — see the note above this subsection.)_

✅ **Resolved — `localStorage` only.** A battle is played from one device in one sitting; a server-side draft (with its pre-commit write and RLS surface) was not built. A draft started on a phone does not appear on a tablet — acceptable for the reported bug.

#### Data model — the battle draft (adds to §3.1)

Transient — the battle draft is **not** part of the stored `Warband` blob. It is the shape persisted to `localStorage` per §4.3.2 and consumed by the wizard.

```ts
// Persisted to localStorage per warband; deleted on commit or discard (§4.3.2).
type BattleDraft = {
  warbandId: string;
  scenarioId: string | null;
  opponentWarbandIds: string[];
  startedAt: string;              // ISO 8601, for the restore banner's "in progress since…"
  // During-battle state (§4.3.1)
  friendlyOutOfAction: string[];  // ids of your own models marked OOA
  enemyOutOfAction: Record<string, number>;   // your modelId -> enemies taken OOA (§4.3.1 A)
  wyrdstoneCarried: Record<string, number>;   // your modelId -> shards carried (§4.3.1 B)
  droppedWyrdstone: number;       // shards dropped/unrecovered, pending resolution
  notes: string;                  // the free-text that was being lost on refresh
  // Wizard progress (§4.3 steps 1–8), so a mid-wizard refresh resumes on the same step
  wizardStep: number;
  wizardState: unknown;           // the existing staged-commit payload
};
```

**As built**, the persisted shape is the existing `BattleSession` (`src/store/useAppStore.ts`) extended with `startedAt`, `enemyOutOfAction`, `wyrdstoneCarried` and `droppedWyrdstone`, rather than a new `BattleDraft`. It keeps the session's existing fields (`scenario` as a name, `opponentWarbandId`, `opponentName`, `turn`, `events`, and `outOfAction` as an `OutOfActionTally`), and `wizardStep`/`wizardState` were **not** added — wizard progress isn't persisted (see the as-built note at the top of this section). The sketch above is the design intent.

On the model, for the tallies that survive into the committed record (optional — only if you want them queryable later rather than folded into XP/income at commit):

```ts
// Nothing new required on Hero/HiredSword if the tallies are consumed at commit
// (enemy-OOA -> XP at step 3, wyrdstone -> income at step 6) and then discarded
// with the draft. Add fields here only if you want them retained post-commit.
```

#### Static game data — the wyrdstone-counter flag (adds to §3.3)

One flag on the scenario definition, driving whether the wyrdstone counters (§4.3.1 B) appear by default:

```ts
// scenarios.json entries
usesWyrdstoneCounters?: boolean;   // default false; true for counter-carrying scenarios
```

`TODO: verify vs rulebook (Scenarios chapter) which scenarios carry wyrdstone counters` — per §3.3, do not set these from memory. Until verified, leave the flag unset (counters available on demand everywhere, auto-shown nowhere) rather than guessing which scenarios qualify.

#### Wizard feed-forward summary

| During-battle capture (§4.3.1) | Wizard step it pre-fills | Editable? |
| --- | --- | --- |
| Friendly OOA marks | Step 2 Injuries, Step 6 Dead Models | yes |
| D66 serious injury rolled for an out-of-action hero | Step 2 Injuries (result and table-roll label) | yes |
| Enemy-OOA tally per hero | Step 3 Experience (`+1 per enemy`) | yes |
| Wyrdstone carried by survivors | Step 4 Exploration & wyrdstone (wyrdstone found) | yes |
| Notes | carried through to the BattleRecord | yes |

Every pre-fill is a default the player confirms at its step (§1) — the during-battle screen speeds the wizard, it does not commit anything on its own.

#### Resolved decisions ✅ (built to the proposed defaults)

1. **Enemy casualties in the log** (§4.3.1 A) — ✅ tally only; which enemy models fell is not recorded.
2. **Wyrdstone drop-on-OOA** (§4.3.1 B) — ✅ prompt: a downed carrier's shards go to a dropped pile, reassigned on pick-up or marked lost.
3. **Cross-device resume** (§4.3.2) — ✅ `localStorage` only.

Still open, pending rulebook verification (not set from memory, per §3.3): the exact per-enemy XP wording (§4.3.1 A), and which scenarios carry wyrdstone counters (§4.3.1 B / §3.3 `usesWyrdstoneCounters`).

#### 4.3.3 Battle-flow navigation ✅ (built 2026-10-12)

Three navigation defects found while mapping the app's flows. None changes what is stored; all three change where Back and the end of the wizard take the player.

1. **The battle flow is one history entry.** Pre-battle → during-battle → post-battle hops are `replace`, never pushes (`src/lib/battleNavigation.ts`). Before, committing replaced only the wizard with the roster, so Back from the roster reopened During Battle on an empty session; the first tap there wrote a new draft, and the next battle opened on a §4.3.2 restore banner for a game already committed. During Battle's own ← now steps back to pre-battle inside the same entry. Leaving the flow (commit, or ← on wizard step 1) returns to the roster: `navigate(-1)` when the flow was entered from the roster (`state.fromRoster`, set by the roster's *Start Battle* and *Start Post-Battle Sequence* links), otherwise a `replace` onto the roster, so a second copy of the roster is never stacked.
2. **Back without history stays in the app.** `BackHeader` used `navigate(-1)` unconditionally; on a cold open (shared `/rosters/:id` link, bookmark, OS-restored tab) that left the app. When `location.key === 'default'` it now replaces to the screen's parent (`src/lib/backNavigation.ts`: last segment dropped, with explicit parents where that path has no route — model detail → roster, `/rosters/:id` → `/gallery`, `/rules/warbands/:slug` → `/rules`, `/campaign/warbands/:id` → `/campaign`, `/solo/:id` → `/solo`, `/compare` → `/warbands`).
3. **Trading follows the wizard.** _Amends §4.3 step 7 ("jump to Trading")._ A link out of step 7 would discard the unsaved wizard (step progress is not persisted, §4.3.2), so the jump moved to the commit: step 8 offers **Commit Battle** and **Commit & visit Trading Post**; the latter commits, clears the draft and replaces the flow with `/warbands/:id/trading`. A friendly (§34) shows only *Save friendly game*: it changes nothing on the roster, so there is nothing new to spend. Step 7 carries a one-line pointer to it. The unused `upkeep.goToTrading` string is replaced by `postBattle.commitAndTrade` and `upkeep.tradingHint`.

Verified in demo mode: roster → battle → commit → Back lands on `/warbands` with an empty `mordheim.battleDraft`; Battle tab → commit & trade → Back lands on the picker; a cold-opened hero's ← lands on its roster; during-battle ← returns to pre-battle.

### 4.4 Trading post ✅

- **Common** (fixed prices) and **Rare** (rarity value and price range; the user rolls 2D6 + modifiers physically and taps found/not found). `rareItemRollBonus` is shown where it applies.
- Purchases go to the treasury; assignment to models happens on the roster and is where the eligibility rules bite (§9.3). Buying into the treasury is never restricted — the rules restrict *use*, not ownership.
- Henchmen group gear is priced **per model** (`price × group.count`) with its own confirmation. It used to be charged once regardless of group size.
- Selling at half price rounded down, with an override field.

### 4.5 Campaign log, members & events

- ✅ `/campaigns` — every campaign you lead or have joined, with role, member count, battle count, and how many of your warbands are entered. Join code shown to leaders only. Joining by code and starting a new campaign live here, and **only** here — they used to render on the detail screen above whichever tab was open, pushing the standings down behind a form about other campaigns.
- ✅ `/campaign/:id` — three tabs: Log, Standings, Players.
- ✅ **Members panel** lists **every** member including the leader, with display name, warband name/type and rating, and a "leader" badge. A member with no warband yet still appears, with "No warband entered" in the warband columns. The leader is a `campaign_members` row like anyone else, so filtering by `role = 'player'` would drop them — which is exactly the bug that was fixed here (§14, defect 1).
- ✅ **BTB objective panel** — owner-only, enforced by RLS on a separate table (§8.3), never surfaced to other members regardless of the warband's visibility.
- ✅ Warband rating over time as a line chart — built (§18.3).
- ✅ **Campaign events** — game nights with a date-time picker, optional location and notes, and a banner for the next upcoming one. Three screens rather than the one panel specced here, because scheduling turned out to answer two different questions:
  - `/campaign/events` — the list, and where a leader adds or edits one. It started as a section under the Players tab, which was the wrong home: the campaign screen's tabs are all *records* of what happened, while this is the one part of a campaign that is about the future and the thing people check before leaving the house.
  - `/campaign/calendar` — a month grid. A calendar answers what the list cannot: "are we free that weekend". Cells carry a marker and a count, not titles — a 50px square on a phone cannot hold "Game night — Session 5", and a truncated title is worse than a mark that says "something is here, tap to read it". No date library; one month grid is about forty lines of arithmetic and a dependency for it would be larger than the feature.
  - `/campaign/events/:id` — one event in full, editable in place.
  - Day keys are built from the **local** date parts, never `toISOString().slice(0,10)`, which converts to UTC first and files a 9pm game night under the following day for anyone east of Greenwich.

### 4.6 Account

- ✅ Export all data as a JSON download; import with validation and an overwrite warning.
- ✅ Theme switch (§5.5), account controls, sign in / sign out, changelog at `/account/changelog`.
- ✅ Renamed twice: Settings → Profile → **Account**, which is what the screen actually holds. Every old path still resolves (`/settings`, `/profile`, and both `…/changelog` variants redirect), so bookmarks and links shared in the group chat keep working.
- ✅ Admins get a link to `/admin` from here, shown only when the database says so. Before that the screen was reachable only by typing the URL.
- ✅ **Data-file version display** and **"report a data error" link** — a *Game data* card on the Account screen lists all 15 bundled data files (`name · v{schemaVersion}`), each a disclosure expanding to its rulebook `source`, plus a report form that files into the same `issue_reports` inbox as the rest of the app with the data versions attached as context (so an admin sees exactly what the reporter was running). Built from a small `src/lib/dataFiles.ts` registry using tree-shaken named JSON imports, so the large data blobs don't ride into the Account route. ◻️ The **strict-validation toggle** is deferred — there is no data-file validator to gate yet, and its semantics (what "strict" checks, and what a failure does) need defining before it's more than a switch that does nothing.
- ✅ **Install the app** — a device-level card directly under Appearance that offers the PWA install (native prompt where the browser supports it, step-by-step instructions on iOS and other Android browsers). §36.
- ⚠️ **Danger zone** — built on each resource's own screen (the warband roster, the campaign screen) rather than gathered here. Deleting a thing belongs where the thing lives: §10.1 requires the user to be looking at what they are destroying, which a central list of everything deletable works against.

### 4.7 Public gallery ✅

`/gallery` — every warband its owner has marked public. `/rosters/:id` shows one read-only.

⚠️ **Readable without an account** (migration 0004 opens the relevant policies to `anon`), which the incoming draft assumed was authenticated-only. This is the one part of the app that works signed out, and it exists so a list can be shown to someone who hasn't registered.

- **Shows:** warband name, type, owner's display name, rating. Tapping opens the read-only roster.
- **Never shows:** the owner's BTB objective (separate table, owner-only RLS), and no field is surfaced by reusing the owner's full roster component unchanged — `PublicWarbandRow` (§3.1) is a deliberately narrow shape.
- **Confirmed:** a `private` warband never appears here even when it belongs to a campaign the viewer is in. Campaign membership grants read *inside* the campaign; the gallery query filters on `visibility = 'public'` as a narrowing, and RLS is the boundary.
- ✅ Filter by warband type, sorted by rating.
- ✅ **Pagination.** `useInfiniteQuery` with a Load more control, replacing the single `.limit(200)`. Also applied to the admin issue inbox and player list. Deliberately *not* applied to the campaign battle log: `useStandingsQuery` derives every player's W/L/D from that same array, so paging it would silently truncate the standings rather than merely showing fewer rows.
- ✅ Photo group shots on the gallery cards (§11.4) — for signed-in viewers; photos stay signed-in only (§11.5). *Original note:* A gallery of painted warbands is a far better screen than a list of names, which is an argument for building §11 before investing further here.

### 4.8 Rules browser ✅

`/rules` and `/rules/:ruleId` — a searchable index of weapon rules, skills, and special rules, built from the same data the roster screens resolve against, so a rule shown on a model and a rule read in the browser can't disagree.

⚠️ **Redesigned for density and inline drill-in.** Search is the hero (you usually know the word at a table); below it, the dice roller (§20.1) is embedded in a collapsible row rather than a page of its own, reusing the same `DiceRoller` component the battle screen embeds. The browse is a **chapter accordion** — each of the rulebook's ~20 chapters is a row carrying a lucide icon and its real entry count, expanding in place to its entries, which link on to `/rules/:id`. A **coarse filter** above folds the data's eight fine categories into five groups (Core / Magic / Post-Battle / Trading / Warbands & Scenarios), Magic pulled out of Core because people look for it by name. Search stays a flat, highlighted result list, since collapsing matches into chapters would hide the thing searched for. The shared `RuleEntryList` (used by the embedded Warbands/Trading/Campaign rules panels) is untouched — this restyle is the standalone screen only.

This is the first screen to use an **icon library** (`lucide-react`), a deliberate exception to the app's otherwise hand-drawn icons, chosen for the per-chapter icon set; icons are named imports and tree-shake. Note the shadowing trap it introduced and the fix: lucide exports a `Map` icon, which shadows the global `Map` constructor — imported `as MapIcon` so `new Map()` in the same file still means the built-in.

### 4.9 Issue reports & the admin back-end ✅

> **The admin back-end described here was since split into sub-screens — see the revised §4.9 below (§4.9.1–§4.9.7), which supersedes the "one `/admin` page" model. This section stands for the issue-reporting feature (still accurate) and as the history of the original single-screen back-end.**

Not in either original draft. It exists because feedback was arriving as prose in a group chat, which had to be interviewed back into a reproducible report.

**Reporting** — a button at the foot of every screen opens a textbox in place and files to `issue_reports`. Filing rather than opening a mail client is the whole point: the row carries the path, the build, the user agent and a small context blob (which warband type, which unit), so "the Necromancer has no spells" arrives *with* `{warbandType: undead, unitType: Necromancer}` attached. It works signed out — the rules are public, so a stranger finding a wrong weapon price is exactly who you want to hear from — and insert is anonymous-friendly while **reading** is admin-only, so nobody can enumerate other people's reports.

⚠️ **Attribution is opt-in, not automatic.** A signed-in reporter was originally always attributed (`reporterId: user?.id ?? null` — the null branch only reachable signed out), with nothing said about it. That was quieter than the privacy posture the rest of the app holds itself to (§23.7.1's consent gating on analytics is the same discipline applied there), so it's now a checkbox — "Include my username with this report … leave unchecked to submit anonymously" — defaulting off. The inbox resolves a shared identity to a display name (a second query against `profiles`, since `reporter_id` points at `auth.users` and PostgREST has no relationship to embed through) and links it to that player's admin detail screen; an unshared report still just says "anonymous".

**`/admin`** (migration 0006, extended by 0007) carries three things:

- The **inbox** — filter by open/triaged/closed, expand for the captured context, mark triaged or closed.
- **Aggregate statistics** from `admin_stats()`: players, warbands, public warbands, campaigns, battles, open issues, a 30-day signup series, and the warband-type distribution — the one number actually worth having, since it says which lists people play.
- A **player list** (`admin_user_overview()`) and a per-player detail screen: counts, last activity, their warbands and campaigns.

Deliberately excluded from every admin function: **email addresses, roster `data` jsonb, and BTB objectives**. Owner-only objectives are the reason that table is separate at all, and an admin screen that reads them would undo it. Aggregates and counts, not row access.

The gate is a row in an `admins` table checked by a `SECURITY DEFINER` function, so an unlinked route is not what protects it — a non-admin who types the URL gets a rendered screen with nothing in it.

### 4.9 (revised) — Admin back-end, split into sub-screens ⚠️

_Amends the §4.9 above. The admin screen grew past one screen's worth once the §23 analytics landed. It is now split the same way the events panel split into three (§4.5): by the question each part answers, not by size. One `/admin` page was answering four unrelated operator questions — how are we doing, what's breaking, who is this user, and what chores are pending — and mixing a metrics dashboard with destructive purge actions, which cuts against §10.1's "deliberate, where it lives."_

This split is also a §12.2 fetch-narrowly win, not just cosmetics. On one combined page, opening admin to triage a single issue fires every query — stats, funnel, cohorts, acquisition, activity, inbox, player list. The cohort and funnel aggregates are exactly the ones §23.8 flags as instant-now / slow-at-scale. After the split each screen runs only its own queries, so the heavy `group by`s stop executing when you only want the inbox.

#### 4.9.1 Route structure & the shared gate ✅

| Route | Screen | Answers |
| --- | --- | --- |
| `/admin` | → redirect to `/admin/overview` | — |
| `/admin/overview` | Overview — `admin_stats()` counts + the §23 analytics (growth, retention cohorts, funnel, acquisition, activity) | "How are we doing?" |
| `/admin/issues` | Issues — the inbox (§4.9.3), paginated | "What's breaking / being reported?" |
| `/admin/players` · `/admin/players/:id` | Players — list + per-player detail (`admin_user_overview()`) | "Who is this user?" |
| `/admin/campaigns` · `/admin/campaigns/:id` | Campaigns — list + per-campaign detail (§4.9.5) | "What is this campaign, and is it healthy?" |
| `/admin/maintenance` | Maintenance — purge-queue drain (§10.5), manual purge trigger, photo cleanup (§11.5) | "What operator chores are pending?" |

The gate lives on a **shared layout route, once**. A single `/admin` element with an `<Outlet>` checks `admins` membership via the `SECURITY DEFINER` function (§4.9, unchanged); every sub-route inherits it. This keeps the §4.9 model intact — the gate is the function check, not the URL — so a non-admin who deep-links `/admin/campaigns/:id` still gets a rendered shell with nothing in it.

Navigate with a **tab strip at the top of the admin area, not a second left rail** — the app already uses a left rail for main nav (§4), and rail-on-rail is the thing to avoid. Highlighting goes through the existing `isNavItemActive` (§4): the sub-routes (`/admin/players/:id`) must light the Players tab, the prefix problem `activeFor`/`notActiveFor` already solves.

**Attention counts surface as badges on Overview**, not by making the operator open each screen: "open issues: N", "purge queue: N", "stranded campaigns: N" (§4.9.5). Same move as the next-event banner (§4.5) — the count on the glance screen, the full list on its own.

✅ **Decided: Maintenance kept as its own tab** (built). *Original question:* For a single-operator hobby admin, four tabs plus Overview may be one more than needed; if so, fold Maintenance into a section at the foot of Overview and ship four. **Recommendation: keep it separate** — destructive purge actions do not belong in a metrics dashboard.

#### 4.9.2 Overview ✅

✅ **Follow-ups in §26 (built):** Active/Online-today counts move to the shared `user_last_seen()` definition (§26.1); an "Unconfirmed accounts" attention badge (§26.3.1).

The §23.5 analytics panels move here — this is now their home. Glanceable, read-only: headline counts, rolling 7/30-day growth with delta, the retention cohort grid, the activation funnel, the acquisition breakdown, the activity series. **No destructive controls on this screen.**

#### 4.9.3 Issues ✅ → moved

The existing inbox (filter open/triaged/closed, expand for captured context, mark triaged/closed), unchanged except that it is now its own route and fetches only its own rows. Already paginated (25/page, §16).

#### 4.9.4 Players ✅ → moved, then deepened

✅ **Follow-ups in §26 (built):** a derived Last seen that never reads `never` (§26.1), a sticky player column on mobile (§26.2), and auth-health fields — email confirmed, last sign-in (§26.3.1).

The existing player list (`admin_user_overview()`) and per-player detail, moved to its own route, then grown well past "unchanged" as the drill-down questions piled up. This is the per-user drill-down; §4.9.5 is its per-campaign mirror.

⚠️ **Sortable, with real activity, not just counts** (migrations 0035, 0036, 0037, 0038). The list gained **New-30d** and **Edits-30d** columns, and every header became a real sort control (`aria-sort`, a direction caret, name A→Z first, numbers/dates highest-first, never-active players pinned last). The per-player screen gained activity tiles — battles, battles-per-warband, new warbands in 30/90 days, roster edits all-time and 30-day — and the **Battles tile drills into that player's own battle log** (scenario, date, campaign, result, expanding to the reported detail).

- **Roster edits are a real trigger-written log**, not an estimate: `warband_edits` (migration 0035) inserts one row per genuine change to a warband's `data` jsonb (a rename, a visibility toggle or a campaign move deliberately doesn't count — only a change to the roster itself), `SECURITY DEFINER` so it bypasses its own owner-only RLS regardless of who fired the update. Forward-looking by construction: rows accrue from the migration date on, so a long-standing warband reads 0 edits until it's next touched, and the admin UI frames the numbers as "since tracking began" rather than implying a fuller history exists.
- **The battle-log drill-in is its own `SECURITY DEFINER` function** (`admin_user_battles`, migration 0036), not a client query against `battles` — the `battles` RLS is member-shaped (§8.3), so a direct query would hand an admin only the partial slice of another player's battles that happen to share a campaign with someone else the admin can see, and none of their genuinely personal games. §4.9.7's content-blind boundary still applies: the function returns the same fields the owner's own battle log shows, not more.
- **Presence feeds the admin side too** (migrations 0037/0038, §23.2). A `last_seen_at` column on `profiles`, touched by a throttled `SECURITY DEFINER` heartbeat (`touch_last_seen()`, once per 5 minutes server-side on top of the client's own throttle) called on load, backs **active today** / **active 7 days** counts folded into `admin_stats()` on Overview (§4.9.2) — answering "did anyone actually open the app today", which edit/battle counts alone can't, since opening the app and reading the rules leaves neither trail.

#### 4.9.4.1 Player activity view ✅ _(migrations 0052, 0053)_

The per-player detail answered "who is this user" with counts and one last-seen timestamp. It couldn't answer "how do they actually use the app": a player with 40 battles logged in one weekend and a player with 40 battles over six months looked identical. This adds the time dimension, one player at a time.

**Two placements, one component.** `ActivityPanel` takes rows, not a user id; only the hook feeding it differs.

| Surface | Who sees it | Fed by |
| --- | --- | --- |
| `/admin/players/:id`, below the activity tiles | Admins, about any player | `admin_user_activity(p_user_id, p_from, p_to, p_tz)` |
| `/account` → "Your activity" card, collapsed until opened | A player, about themselves | `my_activity(p_from, p_to, p_tz)` — no user-id parameter |

✅ **Decided — self-view.** Players see their own activity. It is exactly what an admin can see about them, so nothing about a player is visible to the operator that the player can't see themselves.

**Screen.** A **Heatmap | Month** toggle, Heatmap default, over a fixed **26-week** window ending today.

- *Heatmap* — weeks across, weekdays down (Monday first, M/W/F labelled), one CSS grid so labels can't drift from their rows. Cells size to the column (≈10px on a 375px phone). Read by a screen reader as one `role="img"` with a summary; its cells are tappable shortcuts but not tab stops.
- *Month* — the §4.5 month-grid arithmetic, now shared in `src/lib/calendar.ts` (`dayKey`, `parseDayKey`, `monthCells`, `startOfWeek`, `addDays`) instead of living inside `CampaignCalendarScreen`. 48px cells with the day number and a count; prev/next bounded to the window. This is the keyboard/screen-reader path.
- *Day detail* — tapping a day in either view fills a panel under the grid (inline rather than a bottom sheet, matching §4.5's calendar) listing that day's activity by kind with counts. "Logged in" and "Signed up" show without a number: a visit is one row per day by construction.
- *Summary line* — `Active N of M days · Longest streak N days · Last active …`, computed client-side. Days before signup don't count against a player.
- *Tracking-start note* — kinds whose history starts partway (`TRACKED_FROM` in `src/lib/activityKinds.ts`: roster edits 2026-09-13, logins from 0052's ship date) are named under the grid while the window reaches back past them, so a quiet stretch reads as "not tracked" rather than "inactive".

⚠️ **Known deviation (§5.4).** Heatmap cells are far under 48px. Deliberate: the heatmap is for reading the pattern; the Month view is the tap target.

**Shading.** Five fixed steps — 0, 1–2, 3–5, 6–10, 11+ — never quantiles of the player's own data, which would make two edits in six months look as hot as a daily player. New tokens `heat-0…4` and `on-heat-0…4` (count text per step) in both themes; `npm run design-sheet` now asserts `heat-4` on `heat-0` ≥ 3:1 and every `on-heat-N` on `heat-N` ≥ 4.5:1. Logins count toward the shade: for "still here vs. drifted off", a visit is exactly the signal.

**What counts.** Only sources with a per-occurrence timestamp. A column overwritten on each change (`warbands.updated_at`, `profiles.last_seen_at`) records only the *last* change and would make every warband look edited once — a plausible-looking wrong answer, the §3.3 principle applied to metrics.

| Kind | Label | Source |
| --- | --- | --- |
| `login` | Logged in | `user_visits` (new, below) |
| `battle_reported` | Battles reported | `battles.reported_by`, `created_at` |
| `warband_edit` | Roster edits | `warband_edits` trigger log (0035), `edited_at` |
| `warband_created` | Warbands created | `warbands.created_at`, soft-deleted included |
| `campaign_joined` | Campaigns joined | `campaign_members.joined_at` |
| `rsvp` | Game-night RSVP (latest answer) | `campaign_event_rsvps.updated_at` — an upsert, so the latest answer only |
| `comment` | Comments | `warband_comments.created_at`, soft-deleted included |
| `signup` | Signed up | `profiles.created_at` |

✅ **Decided — roster edits.** The feared gap didn't exist: `warband_edits` (0035) is already a per-edit history, so edits ship as a real series from 2026-09-13. `updated_at` is never used as a fallback.

✅ **Decided — logins, the one new write path.** Supabase keeps no sign-in history the app can read (`auth.users.last_sign_in_at` is overwritten), and literal sign-ins are rare anyway — sessions refresh silently, so a loyal player might sign in once in months. So a "login" is **a day the player opened the app while signed in**: `user_visits (user_id, visit_day, first_seen_at)`, primary key `(user_id, visit_day)`, written by the existing `touch_last_seen()` heartbeat with `on conflict do nothing`. Nothing new runs on the client. The heartbeat gains an optional `p_tz` (the browser's IANA zone, validated against `pg_timezone_names`, falling back to Europe/Amsterdam) so a 23:30 visit files under that evening; deployed clients calling it without arguments keep working. RLS: owner-only select, no client writes. No device, IP or user-agent is stored — it's a day, not a fingerprint. Seeded once from each account's `last_seen_at`; nothing earlier exists. Joins the 3-year `purge_old_audit_logs()` retention (0043).

**Functions (0052).** One private worker, `_user_activity(uid, from, to, tz)` — the union, bucketed with `(ts at time zone tz)::date`, never `::date` on a `timestamptz` — executable by no client role. Two thin wrappers: `admin_user_activity` (asserts `is_admin()`) and `my_activity` (always `auth.uid()`). Both reject ranges over 366 days. Holding the union once means the admin and self views can't drift apart.

**Content-blind (§4.9.7).** Both return `day, kind, n` and nothing else — no names, no battle data, no comment bodies, no event titles, no objectives. Per-user counts and last activity were already exposed by `admin_user_detail()`; this adds granularity, not a new class of data.

✅ **Decided — naming in the day detail** _(migration 0053)_. Both views name what a tapped day's counts belong to: the warband for created / roster edits / comments (the warband commented on), the campaign for battles reported / campaigns joined / RSVPs. A battle outside any campaign reads *No campaign*; a warband since deleted keeps its name with a *(deleted)* tag. Never a comment body or an event title — those are content. Names are metadata the admin already has: `admin_user_detail()` lists the player's warbands and campaigns by name, so this adds *which one on which day*, not a new class of data (§4.9.7).

- **Fetched per day, on tap.** `_user_activity_day(uid, day, tz)` — the same union and the same day bucketing as `_user_activity`, so the named lines add up to the heatmap's count — returns `kind, ref_id, label, removed, n`. Wrappers `admin_user_activity_day` (asserts `is_admin()`) and `my_activity_day` (always `auth.uid()`). The 26-week heatmap call stays counts-only. Counts render at once from the heatmap rows; the names slot in when the day query lands.
- **Links.** Admin: a campaign opens `/admin/campaigns/:id`; warbands are plain text (no admin roster view, by design — 0008). Self: your own warband opens the editor, a warband you commented on opens its shared roster; campaigns stay plain text, as there's no per-id campaign route.
- **Client.** The selected day moved from `ActivityPanel` to its two hosts, which each run their own day hook (`useAdminUserActivityDayQuery` / `useMyActivityDayQuery`, keys `['adminUserActivityDay', userId, day]` / `['myActivityDay', userId, day]`) and pass the result and an `hrefFor` in. `activityWindow` moved to `src/lib/activityKinds.ts` so demo mode (`fetchDemoActivityDay`) can re-derive a day from the same window.

**Client.** `src/api/activity.ts`, `src/hooks/useActivity.ts` (keys `['adminUserActivity', userId, from, to]` / `['myActivity', userId, from, to]`, 5-min `staleTime`, one fetch per window — the Month view reads the same cached rows), `src/components/activity/ActivityPanel.tsx`, `src/lib/activityKinds.ts`, copy in `strings.activity`. Demo mode fabricates a stable per-player pattern (`fetchDemoActivity`). The Account card fetches only once opened (§12.2).

#### 4.9.4.2 Player detail — Warbands panel ✅ _(migration 0056)_

The player detail listed live warbands from `admin_user_detail()` but nothing opened from a row, and soft-deleted warbands didn't appear. The panel now reads `admin_user_warbands(p_user_id)` — metadata only, never `data` — which includes soft-deleted rows. Each row shows name, type, visibility pill, rating, campaign, last edit (or "deleted {date}") and edits in the last 30 days. Live warbands come first by `updated_at` desc, then deleted ones, dimmed. **Every row** — public, private or deleted — opens the admin read-only roster (§4.9.4.3). The activity day detail (§4.9.4.1) now links its warband items there too, and so do the names on the Deleted warbands screen.

Verified before writing SQL: `rating`, `campaign_id` and `visibility` are real columns on `warbands` (0001), so nothing here parses `data`.

Client: `src/api/adminWarbands.ts` (`fetchAdminUserWarbands`), `useAdminUserWarbandsQuery` (key `['adminUserWarbands', userId]`, 5-min `staleTime`). Demo mode fabricates the player's rows plus one soft-deleted one.

#### 4.9.4.3 Admin read-only roster ✅ _(migration 0056; amends §4.9.7)_

**Decided (Evin, 2026-10-15): the admin can read any warband's roster, private ones included.** Purpose: product insight. It shows how players actually use the warband features (advances, injuries, equipment, hired swords, custom content) and whether those features work on real data, not only on reported bugs. Evin is and stays the sole admin. As project owner he can already read every row from the Supabase dashboard, so this moves an existing capability into a safer, read-only, in-app surface.

- **Function:** `admin_warband_roster(p_warband_id)` returns `{ id, name, warband_type, owner_id, owner_name, visibility, campaign_name, updated_at, deleted_at, data }`. Soft-deleted warbands are included. It reads `warbands`, `profiles` and `campaigns` only. The BTB objectives table is never joined.
- **Logged:** `admin_roster_views (id, admin_id, warband_id, owner_id, viewed_at)`. RLS is on with no policies (deny-all), and the row is inserted by the function in the same transaction as the read. There is no FK to `warbands`, so the log outlives the 0014 hard purge. It joins the 3-year `purge_old_audit_logs()` retention.
- **No reason field and no owner notification** (decided).
- **Read-only:** no write RPC. The screen renders through `ReadOnlyRoster`, which was extracted from `SharedWarbandScreen` so the public roster and the admin view can't drift. It is never the owner's editable roster. Comments and awards are not shown.
- **Banner:** "Admin view · read-only", sticky at the top.
- **Routes:** `/admin/players/:userId/warbands/:warbandId`, plus `/admin/warbands/:warbandId` for entry from an issue report (whose `context.params.warbandId` gets an "Open roster →" link). The back link falls back to the roster's real owner.
- **Cache:** `useAdminWarbandRosterQuery`, key `['adminWarbandRoster', warbandId]`, `staleTime: 0`. Each open is a fresh, logged read.
- **Privacy text** updated in the same release: the share nudge (`strings.shareNudge.body` / `bodyInCampaign`), the visibility helper (`visibilityPrivate`), and `public/privacy.html` (new "Admin access to warbands" paragraph, the security paragraph, "Last updated"). Changelog entry 2026-10-15.

#### 4.9.5 Campaigns ✅ — the missing symmetric view

There is a per-player drill-down but no per-campaign one, even though a campaign is the other first-class object an operator needs to inspect. New, shaped exactly like Players: a paginated, searchable list and a metadata detail screen.

**Why it cannot just link to `/campaign/:id`.** An admin is deliberately not a member of every campaign and, by §8.3, cannot walk into a private one — campaign SELECT is `visibility = 'public' OR member`. A private campaign is invisible to an admin through the normal client path, and that is correct: member-level access would also expose the battle log and the BTB objectives, the one line that can never be crossed (§8.3). So this view goes through a new `SECURITY DEFINER` function that bypasses RLS to return **metadata and counts only** — the same shape as `admin_stats()`, and for the same reason an inline subquery would be filtered by the caller's own membership and could recurse through the membership policies.

- **List** (`/admin/campaigns`): name, visibility, creator, created date, member/battle/event/warband counts, leader count, last activity. Searchable by name, paginated (§13.3 — any list past ~50 rows needs a search field, not just paging).
- **Detail** (`/admin/campaigns/:id`): the metadata above, plus the member list with roles, display names, their entered warband's name/type/rating, and the leader badge — the same join the members panel (§4.5) already renders, reached as operator rather than member.

_Amended 2026-10-28 by §4.9.8:_ the detail screen now also shows the campaign's full content, read-only, through one logged function. The list, header and member rows stay metadata; objectives and the join code are never shown.

**Stranded-campaign diagnostic.** This view is where §10.3.1's stranded campaign — a single leader who stopped showing up, which the app has no petition or timeout for — becomes visible: `leader_count = 1` and stale `last_activity` flags them, surfaced as a filter on the list and a count badge on Overview. **Seeing them is all this does.** Whether an admin should get a lever to fix one — a `SECURITY DEFINER` escape hatch granting leadership to another member, bypassing §10.3.1's "caller must be a leader" check — is a separate ❓ deliberately not decided here. Surfacing is the safe, in-grain first step; an admin who can silently promote members inside campaigns they aren't in is a real power that wants its own justification, not a rider on a diagnostic screen.

Function signatures:

```sql
-- List. Order by created_at desc for a stable keyset cursor: last_activity
-- changes as battles are reported, so a cursor over it is as unstable as the
-- gallery's rating cursor (§16). Range paging is also acceptable here given
-- admin-only, low-frequency access.
create or replace function admin_campaign_overview(
  search  text default null,
  before  timestamptz default null,   -- keyset cursor on created_at
  lim     int default 25
)
returns table (
  id uuid, name text, visibility text,
  creator_id uuid, creator_name text, created_at timestamptz,
  member_count int, battle_count int, event_count int, warband_count int,
  leader_count int, last_activity timestamptz
)
language sql security definer set search_path = public as $$
  -- assert caller is in admins first (see admin_stats).
  -- last_activity = greatest(latest battle, latest member join). Events are
  -- future-dated (schedule, not activity), so they must NOT feed last_activity
  -- or every campaign with an upcoming game night reads as "active".
$$;

-- Detail. Metadata + member rows + counts for one campaign. Content-blind: no
-- battle jsonb, no event bodies, no objectives.
create or replace function admin_campaign_detail(p_campaign_id uuid)
returns json
language sql security definer set search_path = public as $$
  -- assert admin first.
  -- json: { campaign: {...counts, leader_count, last_activity},
  --         members: [ {user_id, display_name, role, warband_name, warband_type, rating} ] }
$$;
```

#### 4.9.6 Maintenance ✅

The operator chores with no "where the thing lives" home (§4.6) because they are operator-global rather than attached to a resource: the storage purge-queue drain (§10.5 — still outstanding, the "actions out of cloud" item, since it needs a session Postgres can't hold), the manual `admin_purge_deleted_warbands()` trigger, and the §11.5 photo/quota cleanup once it exists. Destructive actions here follow §10.1 — **type-to-confirm, not a bare button** — because "drain the queue" and "purge now" are irreversible.

#### 4.9.8 Admin campaign drill-down — clickable, full read-only content ✅ _(migration 0057; amends §4.9.4, §4.9.5, §4.9.7)_

**Why.** The 2026-10-15 roster decision (§4.9.4.3) let the sole admin read any warband to see how the features are used and whether they work. The campaign is the other first-class object, and counts alone can't answer "is the events panel used, does territory control work?" any more than roster counts could. Same decision shape: read-only, no member notification, no reason field, **every open logged**.

**Player → campaign links.** On `/admin/players/:id`, each campaign row is a whole-row link to `/admin/campaigns/:id` — never `/campaign/:id`, which RLS (§8.3) renders empty for a private campaign the admin isn't in. The way back is symmetric: on the campaign screen the creator, each member row and each standings player link to `/admin/players/:id`, and each standings warband opens the logged read-only roster (§4.9.4.3).

**Content.** `/admin/campaigns/:id` keeps its metadata header and member list (`admin_campaign_detail`) and adds, below a pinned "Admin view · read-only · you are not a member of this campaign" banner, collapsible sections: **Settings** (BTB, join code active/revoked, concluded, pinned announcement, notes, house rules that differ from the rulebook default), **Standings**, **Battle log** (with who reported each), **Events** (upcoming/past, RSVPs by status with names), **Narrative log**, **Territories**, **Honours & awards**.

**One function, not one per section.** `admin_campaign_content(p_campaign_id)` returns all sections in one call, with rows in the same snake_case shape as the member-side selects, so the client maps them through the very same exported mappers (`toCampaign`, `toMember`, `toCampaignWarband`, `toEvent`, `toRsvp`, `toEntry`, `toTerritory`, `toAward`). One call means one audit row per open; per-section lazy RPCs would have logged several rows per visit and bought nothing at admin-only frequency. The query does not refetch on window focus, for the same reason.

**Mirror, never exceed.**
- Standings come from `buildStandingsRows` — the member Standings tab's own derivation — so the two can't drift.
- The battle log renders the member `BattleRow` component with no `onDelete`; no write control exists anywhere on the screen.
- Warband rows carry the columns `fetchCampaignWarbands` reads (name, type, rating, owner) — never `warbands.data`. Soft-deleted warbands are excluded.
- `join_code` is returned as `null` with a separate `has_join_code` boolean.
- No objectives table is touched.

**Audit.** `admin_campaign_views (admin_id, campaign_id, viewed_at)` — RLS on, no policies, written only by the function, no FK to `campaigns` so the log outlives a deleted campaign; joins the 3-year `purge_old_audit_logs()` retention. The function is volatile (it writes), never `stable`.

**Privacy copy.** `privacy.html` §2 now reads "Admin access to warbands and campaigns", listing what the admin can see, that every view is logged, and that the join code and BTB objectives are never visible. Changelog entry 2026-10-28.

**Demo mode.** `demo.fetchAdminCampaignContent` composes the existing member-side demo fetchers, so the admin screen shows exactly what the demo campaign screen shows.

#### 4.9.9 Activity charts — players, edits, warbands, campaigns ✅ _(migrations 0068, 0070)_

The Growth panel's daily series (§23.5) counts signups, new warbands and battles. It can't tell whether players keep working on their rosters, how many warbands get thrown away, or whether campaigns are alive. Overview now has an **Activity** section above Growth that answers those three questions.

- **Players** _(migration 0070)_: *Active players* — distinct players per bucket who opened the app (`user_visits`, §4.9.4.1) or left any trace (a warband, an edit, a battle, a join, an RSVP, a comment). Same definition as `_active_players()` behind the weekly report (0055), so the chart and the report agree. One measure, so it gets the full row. App opens are logged since 27 September 2026 (0052); earlier days count actions only and read low, and the hint says so.
- **Edits:** *Warband edits* (one per saved roster change, from `warband_edits`, §0035) and *Players editing* (distinct editors).
- **Warbands:** *Warbands created* (soft-deleted ones included) and *Warbands deleted* (by `deleted_at`).
- **Campaigns:** *Active campaigns* (distinct campaigns with a battle, a join, a game night, a log entry or an edit to a warband entered in it), *Campaign battles* (friendly games excluded), *Players joining* (creators included), *Campaigns created*, *Game nights planned*.

**Form.** Small multiples: one bar chart per measure, all in the one ember hue, each with its own scale (the measures differ by orders of magnitude, and a shared or dual axis would flatten the small ones). The title names the measure, so colour never carries identity. Each chart shows its range total; hovering a bar shows that bucket's value instead. Every group has a *Show as table* view with the exact numbers, which is also the screen-reader path since bars aren't individually focusable. Hand-drawn, no chart library (§4.9).

**Range.** One control for all charts: *30 days* (daily buckets) or *26 weeks* (ISO weeks, Monday first). Buckets are in the admin's own time zone (`Intl` → `_valid_tz`), never server `::date`.

**`admin_activity_breakdown(p_bucket, p_count, p_tz)`**, SECURITY DEFINER, admin-asserted first, `authenticated` only. One round trip returns every series over the same zero-filled buckets plus a total per series. Totals of the distinct measures (*Active players*, *Players editing*, *Active campaigns*) are distinct over the whole range, not the sum of the buckets. Content-blind like §4.9.7: kinds and counts only. About 100 ms on production data for 30 days. `supabase/db-tests/admin-activity-breakdown.sql` (26 checks) covers the counts, the distinct totals (incl. a visit-only player and a deletion that is not activity), the week buckets, and that players and anon are refused.

Edits are only recorded since 14 September 2026, so earlier weeks in the 26-week view are empty; the chart's note says so.

#### 4.9.7 What every admin function must never return

**Never, for any admin, regardless of visibility: no email addresses, no BTB objectives, no campaign join codes.** Owner-only objectives are the entire reason that table is separate (§8.3); an admin function that returned them would undo it. A join code is a credential, not content.

Content is returned by exactly two functions, each writing an audit row on every call, and each mirroring what the owner/member already sees — never more:

| Function | Returns | Log | Decided |
| --- | --- | --- | --- |
| `admin_warband_roster` | one roster's `data` jsonb (§4.9.4.3) | `admin_roster_views` | 2026-10-15 |
| `admin_campaign_content` | one campaign's settings, standings inputs, battle log, events + RSVPs, narrative log, territories, honours (§4.9.8) | `admin_campaign_views` | 2026-10-28 |

No other admin function may return roster or campaign content, and none may return it unlogged. Every other admin function — `admin_stats`, `admin_user_overview`, `admin_campaign_overview`, `admin_campaign_detail`, the activity RPCs — returns aggregates, counts and metadata only.

_(Folded into §23.5: the analytics panels now live on `/admin/overview`, behind the same shared gate (§4.9.1), reading the same RPCs.)_

### 4.10 Discord link — community entry point ✅

A link to the Mordheim Manager Discord, so people know where to take questions and suggestions. Two placements, two URLs, because the audience differs by surface.

| Surface | URL type | Why |
| --- | --- | --- |
| In-app Home | Channel deep link (`discord.com/channels/{guild}/{channel}`) | The user is almost certainly already in the server, so the deep link drops them straight into the app channel. |
| Public landing page | Server invite (`discord.gg/…`) | A stranger here usually isn't a member yet; a channel deep link resolves only for members and hits a join-wall for everyone else. The invite is the one that works cold. |

This split is why the URL isn't a single shared constant — a channel deep link on the public page is the failure mode to avoid (fine for the owner, a silent dead-end for every new visitor). **As shipped**, both placements use the server invite (`discord.gg/mordheim-682102252080857148`, already the landing footer's link) via the exported `DISCORD_INVITE`; the in-app channel deep link is a documented TODO in `DiscordLink.tsx` awaiting the guild/channel ids.

**Design.** Rides the tokens (§5.1, §5.5), resolves in both themes, and is deliberately *not* Discord blurple (a social-media card in the woodcut look, the mismatch §11.4 rejects for photos) nor a second blood-fill button (that colour is used sparingly and means danger in §10; a filled Discord button beside the real primary CTA halves the emphasis of both). Instead: a 2px ink border on `parchment-raised`, bringing the accent in only on hover — the resting state carries the button signal on its own, which matters because there's no hover on touch. 48px min (§5.4), label in the UI font (§5.2). Icon is a Lucide `messages-square`, never a hand-copied Discord mark (§3.3 sourcing discipline for a vector). Hover foreground is the `on-accent` token, since white on Grimdark's ember fails AA (§5.1).

**Implementation.** `src/components/DiscordLink.tsx` (React, on Home's community section via `AboutSection`, so it reaches signed-out visitors too). On the landing page (§4.11) it's a plain `<a>` + CSS — that page runs off `data-theme` and inline SVG, not Tailwind or a sprite, so it uses the landing's own token names (`--ink`, `--raised`, `--accent`, `--on-accent`) and an inline Lucide path. The accent resolves through the app's `blood` token (the Tailwind alias for the theme accent), not a non-existent `accent` colour.

#### 4.10.1 Own Discord server ✅

The community channel on the general Mordheim Discord can't carry automation (no admin rights there), so Mordheim Manager gets its own server, **"Mordheim Manager"**, shared with Mord Hive Manager (own category behind an opt-in `Mord Hive` role; named after the app, not the game, since the game isn't ours). The general server's channel stays as an entry point and follows our `#announcements` (Discord *Follow*), so releases still reach it. This supersedes the "as shipped" note in §4.10: both placements now use the own server.

**URLs** (all in `src/components/DiscordLink.tsx`):
- `DISCORD_INVITE` → `https://discord.gg/F7HTH5zrmj` (permanent: never expires, unlimited uses, lands on `#rules`). Used on the landing page (hero + footer, §4.11), the About page (hero + footer, generated by `scripts/build-about.mjs`) and the signed-out Home.
- `DISCORD_CHANNEL_URL` → `https://discord.com/channels/1573273187393863851/1573273188132196434` (`#general`), on the signed-in Home and Account › About.
- `DISCORD_SOLO_PLAY_URL` → `https://discord.com/channels/1573273187393863851/1573275581007527986` (`#solo-play` forum: questions, feedback and bugs about solo play), a text link on the solo setup screen (§24). Members-only like `#general`, so signed-in screens only.
- Links posted *inside* Discord carry `?ref=discord` (§23.4); the invite itself does not.

**Automation is webhook-only** — no bot process for posting. Webhook URLs are secrets (GitHub Secrets / Supabase Vault), never in the repo.
- `#changelog` ← `.github/workflows/discord-changelog.yml` + `scripts/post-changelog-discord.mjs` on a push to `main` that changes `src/data/changelog.json`: new entries only (diffed on date + title against the previous head, oldest first, ≤10 embeds per message, mentions off), secret `DISCORD_CHANGELOG_WEBHOOK`. Mord Hive Manager's repo posts to its own `#mord-hive-manager-changelog` the same way (secret `DISCORD_MORDHIVE_CHANGELOG_WEBHOOK`).
- `#fixed-issues` ← migration 0073: closing an issue report with a non-empty `public_summary` posts only that summary (`public.notify_discord`, Vault secret `discord_fixed_issues_webhook`, pg_net, once per report via `fixed_posted_at`). A summary added after closing still posts once; edits and reopen/re-close never re-post. The report text, path, build, user agent and reporter are never sent; no summary, no post.
- **Admin UI** (§4.9.3): each report has a "Public summary · #fixed-issues" field (max 200 chars, one English sentence in changelog style) with a state hint (posts on close / closed without summary / posted at …). "Mark closed" with an unsaved draft saves status and summary in one update.
- **Admin stays in Slack.** Signup alerts (§23.9), new-issue alerts (0071) and other ops/report notifications remain on the Slack webhook; Discord is community-only.
- Server setup itself (channels, roles, onboarding, AutoMod, rules) is managed through the owner's MCP connector `Evin89/discord-admin-mcp`; the app has no runtime dependency on it.

**Out of scope here:** in-app feedback → forum thread (needs an Edge Function + rate limit; own spec), and an interactive Discord bot (later).

**Content rule.** Discord is readable by anyone with the invite: no GW rules text or profiles there (§3.3 sourcing discipline); link into the app instead. A `public_summary` describes the fix in our own words and never quotes the reporter.

---

### 4.11 Landing page ✅

The public front door at `/` — the page a stranger sees before anything else. Deliberately separate from the app, which is a client-rendered SPA mounted under `/app` (BrowserRouter `basename="/app"`): everyone lands on the marketing page first, and the app lives behind `/app`. This is the surface §4.10's Discord link, §5.5's token note and the §16/§12.4 font work each refer to as "the landing page".

**A single static file, no bundle.** `public/landing.html` is self-contained HTML + inline CSS — no React, no Tailwind, no JavaScript bundle. (The live `/` has no `#root` and loads zero scripts.) An unfurler or crawler reads it directly; there's no JS to wait on.

**Design parity without importing the bundle.** It can't use the app's Tailwind, so it mirrors the design by hand:

- Runs off `data-theme` on `<html>`, with a **pre-paint theme script** (reads the saved theme and sets `data-theme` before first paint, so a parchment reader never flashes the dark theme) and its own Grimdark/Rulebook toggle.
- **Pastes the §5.1 token _values_** as CSS custom properties under the page's own names (`--ink`, `--raised`, `--accent`, `--on-accent`, `--page`, `--ink-faded`, …) — space-separated RGB channels, matching the `<alpha-value>` setup in §5.5 — so the look tracks the app without the Tailwind names (`--color-*`) the app uses. Anything reading these must use the landing's names, not the app's (the §4.10 fix).
- Icons are **inline Lucide `<svg>` paths**, not a sprite. Fonts are the **self-hosted woff2** subsets (§5.2, §12.4), the same files the app and the About page link.

**Content.** A blackletter hero and tagline; CTAs into the app (Go to app / View warbands / Create an account); a short features + post-battle-wizard summary; the §4.10 Discord button; and a footer of links — app entry points, external Mordheim resources (mordheimer.net, broheim.net, the Discord), and About & changelog.

**SEO and link-unfurling.** Because it's static, all the meta lives in the markup: title, description, canonical, a full Open Graph + Twitter large-image card (pointing at `og-card.png`, 1200×630), and JSON-LD typing the site as a `WebApplication` — a *tool*, not a rules database, which is the positioning that keeps it out of the rules-reference lane. The Cloudflare **Worker** in front of the static assets (`worker/index.js`, `run_worker_first` scoped to `/` and `/rosters/*` in `wrangler.toml`) exists purely for this: a human falls straight through to the static asset, while an automated client (crawler/unfurler, matched by user-agent) is served real meta — the landing's own baked-in tags at `/`, and per-roster Open Graph tags injected into the SPA shell for `/rosters/:id`, so a shared warband link unfurls as *that warband's* card. A private warband is never enriched — it falls through to the plain shell and unfurls as nothing, which is the point. Serving a bot the same content a human sees is not cloaking. This is SEO path A; see the deployment notes.

**About page.** `public/about.html` — the changelog rendered to a static page by `scripts/build-about.mjs`, linked from the footer — is a sibling static surface sharing the landing's tokens and self-hosted fonts.

---

## 5. Design language — "Rulebook"

The visual direction is the 1999 Mordheim rulebook: aged parchment, heavy black woodcut ink, blackletter display type, blood red. Faithfulness never beats legibility — this is a tool used one-handed at a cluttered game table, on phones and tablets. Every rule below exists to keep both true at once.

### 5.1 Colour tokens

| Token | Hex | Use |
| --- | --- | --- |
| `parchment` | `#E8DEC4` | App background — flat base colour |
| `parchment-raised` | `#F1E9D2` | Cards, sheets, inputs |
| `ink` | `#221A12` | Body text, icons, borders — a warm near-black, not pure `#000` |
| `ink-faded` | `#6A5A44` | Secondary text, placeholders, disabled |
| `blood` | `#7A1E1A` | Primary actions, active tab, links, the accent — used sparingly |
| `verdigris` | `#4A5D4E` | Success/confirm states (aged copper green; never modern bright green) |

**Contrast requirements:** ink on parchment and white on blood must both pass WCAG AA (≥4.5:1) — verified by computing relative luminance, not by eye. `ink-faded` is never used for information the user must read in order to act.

⚠️ **Added token: `on-accent`.** "White on blood" holds in this theme. It does not hold in Grimdark, whose accent is a light ember orange — white on it measures 3.76:1 and fails AA. A shared component cannot hardcode white and stay accessible in both, so the legible foreground for the accent is itself a token: white under Rulebook, near-black under Grimdark.

✅ **Added tokens: `danger` and `on-danger`** (2026-10-09). The legacy blood scale was used for two jobs it could not do in both themes: red *text* on the page (`text-blood-500`, 2.51:1 on Grimdark's near-black) and dark-ink labels on a blood *fill* (`text-bone-100` on `bg-blood-600`, 1.45:1 under Rulebook, where bone resolves to ink). `danger` is the red for text — a brighter brick red under Grimdark (5.81:1 on the page, 4.98:1 on `ink-800`), plain blood under Rulebook (6.54:1). `on-danger` is the label on a blood fill — white in both (≥ 7.87:1). Both pairs are in `design-sheet.mjs`, which now runs with `--check` as the first step of `npm run build`, so a token edit that breaks AA stops the deploy.

A subtle parchment texture is allowed on the app background only: low-contrast CSS noise or gradient mottling, never a busy scanned-paper image, never behind body text — cards sit flat on top. If in doubt, flat colour.

### 5.2 Typography

Three roles:

- **Display** — blackletter (Pirata One): the wordmark and screen titles **only**. Minimum 24px, generous letter-spacing. Never body text, buttons, labels, or numbers. Blackletter numerals are unreadable; a number inside a title is set in the heading serif.
- **Heading serif** — IM Fell English (SC for eyebrows): section headings, warband names, unit names. Its rough antique texture carries the rulebook feel at sizes where blackletter fails.
- **Body & UI** — Alegreya for running text at ≥16px, Alegreya Sans for buttons, form labels, tab bar and table headers.

⚠️ **`lining-nums` alongside `tabular-nums`.** Alegreya defaults to oldstyle figures, where zero sits at x-height and reads as a lowercase "o" — which made statlines wrong at a glance. All numeric data uses `font-variant-numeric: tabular-nums lining-nums`.

✅ **Self-hosted** (conflict 8). `scripts/fetch-fonts.mjs` pulls the Latin (and latin-ext) woff2 subsets Google itself serves for exactly the four families and weights used — 19 faces, ~640 kB — to `public/fonts/`, and writes `public/fonts/fonts.css` with `font-display: swap`. The app, landing page and About page all link that local stylesheet; nothing requests the Google CDN. The two dominant above-the-fold faces are preloaded (body + UI in the app; blackletter + body on the landing hero). The whole "Rulebook" look now survives offline and on flaky game-store wifi, which the CDN version did not. See §12.4.

### 5.3 Signature element: the profile block ✅

Unit statlines rendered as the rulebook's profile table — the `M WS BS S T W I A Ld` header row in small caps, values beneath, framed by a heavy 2px ink border with a thin inner rule, on `parchment-raised`. A real `<table>`, so it is a table to a screen reader too. Editable in place via `onStatChange`, with an optional maximums row.

Implemented as `src/components/ProfileBlock.tsx`. ✅ Full form on the detail screens; collapsed form in all three roster listings — your own roster, the read-only shared roster, and the during-battle quick reference. At 375px the collapsed table is 198px wide and shrinks cell padding rather than font size, so its numbers stay at §5.4's 14px floor.

The collapsed form is that narrow-screen compromise **and nothing more**: past `sm` it takes back the printed cell padding and fills its container — 827px in a roster row at 1440px, against 198px before. A shrink-wrapped 200px table with 4px cells stranded in a 900px card read as a phone screenshot pasted into the desktop layout. Width is left to the context rather than hard-coded, so the block spans a block-level parent (a roster row) and still shrink-wraps as a flex sibling (the design sandbox, where it sits beside a name). Font size stays at the stat floor even when the spacing relaxes, keeping a listing one rung below the record it links to.

Supporting details, used with restraint: woodcut-style SVG divider ornaments between major sections (one or two designs, reused), and a drop cap on campaign-log battle narratives. No ornate borders around every card — the rulebook's pages are actually quite plain; its character sits in the type and the ink.

### 5.4 Readability & responsive rules

- Body text ≥16px; statline numbers ≥14px; nothing below 12px anywhere.
- Big touch targets (48px+); XP ± buttons usable with a phone in one hand.
- Phone (<640px): single column, bottom tab bar. Profile blocks may scroll horizontally, but prefer fitting nine stat columns by dropping cell padding, not font size.
- Tablet (≥768px): master-detail — roster left, unit detail right; standings and log side by side. The tab bar becomes a left rail.
- Respect `prefers-reduced-motion`; keep motion minimal regardless.
- **Numeric fields are always directly typeable.** Counts, quantities, gold, XP and shards use real number inputs (`type="number"` / `inputmode="numeric"`), select-on-focus so typing replaces rather than appends. No `<select>` dropdowns of numbers, no ±-only steppers as the sole input path.
- Every destructive action gets a confirm step — and the destructive ones that can't be re-derived get §10's type-to-confirm panel, not a browser confirm.
  - ✅ **No browser dialogs left in components** (2026-10-09). Every `window.confirm` moved inline: removing a player, leaving, handing over or giving up leadership, deleting a logged battle, importing a data file and removing a Hero, Hired Sword or Henchmen group from a warband are type-to-confirm (§10.1, §10.3) — the last because the model's gear, XP and advances go with it; the rest are `ConfirmAction`. Spending gold goes through one hook, `usePurchase` (`src/hooks/usePurchase.tsx`), used by all six purchase flows: rulebook limits a group may bend (slot cap, warband size, gold, the group's per-model cost) are listed together in one `ConfirmAction`, and the two-weapon limit is an inline notice. ⚠️ Connection-error `window.alert`s in `hooks/useCampaign.ts`, `useWarbands.ts` and `useObjective.ts` remain — a toast is the right replacement, not a confirm.

⚠️ **Known deviation:** tab buttons, the Buy button and the rules filters are 36–40px, short of the 48px minimum. A deliberate density trade-off on dense list screens, recorded rather than quietly accepted.

### 5.5 Two themes ✅

The design listed a dark variant as "optional later, not v1". It shipped first, as the default, because the dark palette was already built when the parchment work began (conflict 9).

- **Grimdark** — near-black surfaces, bone text, ember orange accent. **Currently the default**, and the source of the PWA manifest's `theme_color`/`background_color` (`#0b0a09`).
- **Rulebook / parchment** — §5.1 as written above.

✅ **Decided (conflict 1, 2026-09-25): Grimdark stays the default.** *Original question:* the merged draft asks for parchment as the default, with the manifest taking `ink` over `parchment`. Both themes are complete, so this is one constant in `src/lib/theme.ts` and two hex values in `vite.config.ts`. Worth deciding on a phone at a game table rather than on a monitor — the argument for Grimdark is battery and low light; the argument for parchment is that it is the actual design language and the one the app is named after.

Every colour resolves through a CSS variable (`rgb(var(--color-x) / <alpha-value>)`) keyed off `data-theme` on the root, so a theme swap redefines ~30 variables instead of rewriting ~1200 utility classes. The `<alpha-value>` form is what keeps Tailwind's opacity modifiers working for the save bar and connection banner.

A design sandbox at `/design` judges components against both themes before migrating screens. It is how the missing-token bug was caught: `parchment` was defined without `ink`, so `text-ink` didn't exist and the page rendered cream on cream — invisible in the CSS, obvious in a screenshot.

### 5.6 Shared UI kit ✅

The tokens and fonts were always consistent; the *components* were not — the same button was hand-written ~11 ways, the card surface 20-odd, and errors sometimes used a raw `text-red-400` that neither palette owns. `src/components/ui/` settles each into one primitive — `Button` (primary/secondary/danger/ghost, md/dense), `Card`, `SectionHeading`/`Eyebrow`, `Field`/`TextField`/`Textarea`/`Select`, with `buttonClasses`/`fieldClasses` for `<Link>`-as-button cases. The primary button's label resolves through the `on-accent` token so it stays legible on the accent in both themes (near-black on Grimdark ember, white on Rulebook blood). Every product screen was migrated onto the kit — including the admin screens, which had been written in the full parchment/ink idiom and were reconciled to the app's dark tokens (a border-and-fill swap, since the role tokens already resolved correctly). The `/design` sandbox carries a live gallery of the kit in both themes. The landing page (`public/landing.html`) is a separate static file that already mirrors the §5.1 token *values* with its own `data-theme` toggle, so it shares the design without importing the bundle.


### 5.7 Two token vocabularies — what each is for

The app speaks two colour vocabularies at once, and the audit of 2026-10-09 found that every contrast bug lived in the gap between them.

- **Role tokens (§5.1)** say what a colour *does*: `parchment`, `parchment-raised`, `ink`, `ink-faded`, `blood`/accent, `verdigris`, and the label-on-fill pairs `on-accent`, `on-danger`, `on-verdigris`, plus `danger` for red text. ~950 uses.
- **Legacy scale tokens** say where a colour sits on a ramp: `ink-950…700` (surfaces), `bone-100…400` (text), `ember-400…600`, `blood-500/600`. ~2,000 uses, including the UI kit itself. They resolve per theme too, so they are not wrong — but a scale step carries no promise about what it sits on, which is how `text-bone-100` ended up on a blood fill and `text-ink-950` on ember.

**The rule, effective now:** a label on a *filled* surface always uses its `on-*` token (`bg-ember-500 text-on-accent`, `bg-blood-600 text-on-danger`, `bg-verdigris text-on-verdigris`); red text on the page is `text-danger`. Every such pair is checked by `design-sheet.mjs --check` in the build. All existing fills were migrated on 2026-10-09 (0 remaining `text-ink-950` / `text-bone-100` on an accent, blood or verdigris fill).

✅ **Decided 2026-10-09 — keep both.** The scale tokens stay, officially, as the *neutral ramp*: surfaces (`ink-950…700`) and text steps (`bone-100…400`) alongside the roles. Only fills and their labels must use roles (the rule above), and the build check enforces that. A wholesale migration to roles (~2,000 class edits in 141 files, no visible change) is not planned; reopen it only if a third theme is added.

---

## 6. Build order (as executed)

1. ✅ **Scaffold** — Vite + React + TS + Tailwind + vite-plugin-pwa, Netlify-ready. Data model, Supabase client, JSON export/import.
2. ✅ **Data files** — definition format, `maneaters.json` first, then 21 more.
3. ✅ **Roster** — creation flow, roster view, model detail with XP, advances, injuries, equipment.
4. ✅ **Post-battle wizard** end-to-end with staged commit and undo snapshot.
5. ✅ **M4.5 — Supabase foundation** — auth screens, profiles, schema + RLS.
6. ✅ **M4.6 — Data layer cutover** — direct Supabase reads/writes, `updated_at` concurrency check, connection-lost banner.
7. ✅ **M5 — Shared campaign** — join codes, standings, shared log, read-only warband views, private objectives.
8. ✅ **Trading post, rules browser, exploration, public gallery.**
9. ✅ **PWA polish and Netlify deploy.**
10. ✅ **Rulebook design language** (§5).
11. ✅ **Multi-campaign membership** and the campaigns overview.

12. ✅ **M6 — Deletion, removal & naming** (§10). Type-to-confirm, soft delete, campaign deletion and leader-orphaning all landed; campaign names are unique per creator (0044) and the 30-day purge job runs (0014).
13. ✅ **M8 — Campaign events** (§4.5), as three screens — list, month calendar, detail. The schema had been waiting since 0002.
14. ✅ **M10 — Magic, prayers & rituals** (§15). Structure, data and unit-entry block all landed together, since the owner supplied the transcribed lists.
15. ✅ **Printable roster sheet** (§4.1.1), after the official 1999 sheet, through the browser's print path rather than a PDF library.

**Remaining, in recommended order.** Scale testing comes before photos because it tells you which screens can afford images; photos come before further gallery work because a gallery of painted warbands is a different product from a list of names.

16. ⚠️ **M7 — Scale testing** — seed and teardown scripts built (§13.2); the run itself awaits a throwaway project (§13.2–§13.4) and the caching fixes it exposes (§12).
17. ⚠️ **M9 — Photos** (§11) built for warbands and models; gallery card images (§4.7) remain. Gallery pagination is done.
18. ✅ **The two-account test** (§14.4) — tested by the owner and confirmed working (2026-09-25). The longest-standing open item: single-account paths are verified end to end, but the owner / campaign-mate / unrelated matrix — and with it the claim the separate objectives table exists to make — has never been exercised. Now also wants a non-admin second account confirming `/admin` yields nothing.

Tested continuously against one real dataset (the owner's Maneaters warband mid-campaign) and once against two live players in a session that produced roughly fifty items of feedback, all triaged and worked through.

---

## 7. Historical: the starting prompt

Kept for the record. This produced milestone 1. Note its instruction "not offline precaching" — §2 now distinguishes data from assets, which that line did not.

> Read `mordheim-manager-spec.md` in this folder. Build milestone 1: scaffold a Vite + React + TypeScript + Tailwind PWA per section 2, implement the data model from section 3.1 in `/src/types.ts`, and set up the Supabase client (env vars per section 8, schema + RLS per sections 8.2–8.3) as the sole data layer — no local database. Add JSON export/import per section 4.6 as a manual backup feature only. Set up vite-plugin-pwa for installability (manifest + icons) only, not offline precaching. Make sure `netlify.toml` + build work with the Supabase env vars. Do not invent any Mordheim game data — create the data file structure from section 3.3 with TODO placeholders only. When done, give me the dev-server command and a checklist of what to verify.

---

## 8. Accounts, Profiles & Shared Campaigns (Supabase)

### 8.1 Auth & profiles ✅

- Supabase Auth with email + password. Register, login, logout, forgot-password and reset-password are built; the reset link returns to `/reset-password`, which requires the redirect URL to be allow-listed in the Supabase dashboard.
- `profiles` (1:1 with `auth.users`): `id`, `display_name`, `avatar_seed`, `created_at`.
- ⚠️ The app is **not** login-only (conflict 10). `/gallery` and `/rosters/:id` are readable signed out. Everything else requires a session. This is a deliberate product decision and it changes the threat model for anything shown on a public warband — see §11.5.

### 8.2 Database schema (Postgres)

```
profiles         id (uuid, = auth.users.id), display_name, avatar_seed

campaigns        id, name, uses_btb, visibility, join_code, created_by, created_at
                 + deleted_at (nullable)                                    -- planned, §10.5

campaign_members campaign_id, user_id, role ('campaign_leader' | 'player'), joined_at

warbands         id, owner_id, campaign_id (nullable), name, warband_type, visibility,
                 data (jsonb — the Warband object from §3.1), rating (denormalized),
                 previous_data (jsonb — the undo snapshot), previous_data_at,
                 updated_at, created_at
                 + deleted_at (nullable)                                    -- planned, §10.5

battles          id, campaign_id (nullable — standalone battles), reported_by,
                 data (jsonb — BattleRecord), created_at

objectives       id, warband_id, owner_id, data (jsonb — BtbObjective), updated_at

campaign_events  id, campaign_id, title, event_datetime, location, notes,
                 created_by, created_at            -- migrated, no UI yet

photo_index      storage_path, warband_id, owner_id                        -- planned, §11.2
```

Rich game state stays as `jsonb` blobs matching the TypeScript types — heroes and equipment are not normalized into relational tables. The app is the only consumer; jsonb keeps sync simple and migrations rare. Only `rating` is denormalized.

**Migrations** (`supabase/migrations/`):

| File | What it does |
| --- | --- |
| `0001_init.sql` | All tables, RLS enabled, base policies |
| `0002_campaign_sharing.sql` | Join codes, the campaign-membership read path, `create_campaign` RPC |
| `0003_unlink_warbands_on_leave.sql` | Trigger: leaving a campaign drops your warbands out of its standings |
| `0004_public_gallery_anon.sql` | Signed-out read access for public warbands |
| `0005_standalone_battles.sql` | `battles.campaign_id` nullable, so a one-off game has somewhere to go |

✅ **Indexes to add before the scale test** (§13.4): `campaign_members (user_id)`, `campaign_members (campaign_id)`, `warbands (owner_id)`, `(campaign_id)`, `(visibility)`. Membership-subquery RLS policies are the usual thing that falls over at a few hundred rows. _Status 2026-11-04: all in place; `campaign_members (user_id)` came last, with migration 0067. `(campaign_id)` is served by the primary key, and `(visibility)` by a partial gallery index (§35.6)._

### 8.3 Row-level security ✅

**A. Warbands**

- The creator is `owner_id` and has full read/write on their own warbands, always.
- **Fellow campaign members can always read a warband linked to their shared campaign**, regardless of its `visibility` flag — visibility never hides a warband from its own campaign.
- `visibility` governs read access only from *outside* that campaign (or for an unlinked warband): `public` → any user, and since 0004 any anonymous visitor, may read; `private` → owner and campaign co-members only.
- Policies:
  - SELECT: `owner_id = auth.uid() OR visibility = 'public' OR (campaign_id IS NOT NULL AND EXISTS (campaign_members row for auth.uid() with the same campaign_id))`
  - INSERT: `owner_id = auth.uid()`
  - UPDATE / DELETE: `owner_id = auth.uid()` only — visibility and membership never grant write access. The UPDATE `WITH CHECK` also rejects a `campaign_id` the owner isn't a member of, so this can't push a warband into someone else's standings.

**B. Campaigns**

- The creator gets a `campaign_members` row with `role = 'campaign_leader'`. That role grants management rights; campaign ownership is not a separate concept. **This row must actually be inserted** — the `create_campaign` RPC does it in the same transaction, and its absence would break both the members list and every membership-testing policy.
- Leader: add and remove members, change settings and visibility, regenerate or revoke the join code, delete the campaign.
- Player: read what visibility and membership allow, insert battles, remove themselves.
- Policies:
  - `campaigns` SELECT: `visibility = 'public' OR EXISTS (membership row for auth.uid())`
  - `campaigns` UPDATE / DELETE: the member row with `role = 'campaign_leader'`
  - `campaign_members` SELECT: members of that campaign
  - `campaign_members` INSERT / DELETE: leader for any row; a player may delete only their own (leave)
  - Joining is **join-code only**, through a `SECURITY DEFINER` RPC that validates the code and inserts the `role = 'player'` row server-side. `campaign_members` is never directly client-writable, and the RPC is also what lets a code find a *private* campaign the caller can't yet SELECT.

**Objectives:** owner-only, read and write, regardless of warband visibility. This is precisely why it is a separate table from the warband jsonb — BTB objectives are secret even when the warband is public, and RLS on a separate table is verifiable, while "the client promises not to show that field" is not.

**Battles:** readable under the parent campaign's rule; insert by campaign members; update/delete by the reporter or the leader. A battle with `campaign_id IS NULL` is visible only to whoever reported it.

**Campaign events:** same read rule as the parent campaign; insert by any member; update/delete by the creator or the leader. Policies written; no UI.

✅ **Verification status.** Single-account paths are verified end to end against the live project, and the owner has since tested the two-account matrix and confirmed it works (2026-09-25). The two-account matrix — owner / campaign-mate / unrelated — is still outstanding, and with it the claim the objectives table exists to make. §16, and §14.4 for the matrix itself.

### 8.4 Data access model (online-only) ✅

- No local database, no offline writes. Every read and write goes to Supabase.
- Each warband carries `updated_at`; saves use an optimistic-concurrency check (update only if `updated_at` still matches what was loaded). On mismatch the app raises `ConcurrencyError` and asks the user to reload and redo, rather than silently clobbering. Verified against a simulated server: the old path loses the second purchase, the current one catches it.
- Entering or leaving a campaign deliberately sits *outside* that check — it isn't a change to the warband's game state and shouldn't collide with one.
- ⚠️ Real-time subscriptions are not used, and §12.2 argues they should stay unused: an open websocket per member per campaign is ongoing traffic for a screen that changes a few times a week. _Scoped exception decided in **§46.1** (◻️ not built): one subscription per player while a **linked battle** is open on the During Battle screen, closed on leaving it. Campaign and roster screens stay without Realtime._
- A connection-lost banner surfaces any failed Supabase call, since there is no offline fallback to hide behind.

### 8.5 Campaign flow ✅

1. A player creates a campaign (name, visibility) → becomes `campaign_leader` and gets a short join code (`MRDH-7F2K`; the code alphabet excludes characters that misread on a phone screen).
2. The leader shares the code — the invite card has WhatsApp and Discord share links. Each player registers, enters the code on `/campaigns`, and is added as `role = 'player'` by the RPC. The leader can regenerate the code to close off further joins.
3. Each player links a warband to the campaign and separately chooses that warband's own visibility.
4. Shared screens: **Standings**, **Campaign log**, and read-only views of other members' warbands.
5. The BTB objective stays private to its owner, enforced server-side.

⚠️ **A player belongs to many campaigns.** The original flow assumed one. `pickActiveCampaign` decides which the single-campaign screens (Home, the post-battle commit) treat as current, stored per device outside React Query; `/campaigns` is the overview, and switching is explicit.

---

## 9. Rules the app enforces

Three places where the app does more than warn. Each exists because the mistake is silent and the rulebook is unambiguous — the general non-goal in §1 still stands everywhere else.

### 9.1 Starting equipment ✅

Every model is created with a free dagger — cost 0, per the rule that every warrior has one. It is excluded from the weapon count in §9.2, since it is not a chosen weapon.

### 9.2 Weapon limits ✅

`src/lib/weaponSlots.ts`. A model may carry at most **two** melee weapons and weapons from at most **two** missile types. Counting distinct missile *names* rather than items is what makes "a brace of pistols counts as one" fall out of the rule instead of needing a special case.

### 9.3 Equipment eligibility ✅

`src/lib/equipmentEligibility.ts`, three rules applied in order:

1. **Warband locks** — exclusive gear is buyable only by the warbands that own it (`warbandIds`).
2. **Heroes only** — Miscellaneous equipment is Heroes-only unless explicitly marked `henchmenAllowed`.
3. **Per-model equipment list** — a model may only use weapons and armour (and list-bound extras such as mutations) from its own unit's list — Miscellaneous items are governed by rule 2 alone — *unless* it has the skill that lifts the restriction: **Weapons Training** for hand-to-hand weapons, **Weapons Expert** for missile weapons.

The **treasury is exempt** from all three. The rules restrict what a model may *use*, not what the warband may own, so buying is always allowed and the check happens at assignment.

⚠️ This is where a regression was introduced and caught: seven older warband files referenced equipment ids that didn't exist (`mace`, `hammer`, `club`, `cleaver`). Harmless until the shop started filtering by equipment list, at which point those warbands couldn't buy a club at all. 27 ids repaired, and a cross-file validation pass over all warband data is now part of adding a list.

---

## 10. Deletion, removal & naming rules ⚠️

**Mostly built.** `ConfirmByTyping` (§10.1) exists and is used by every destructive action; warbands soft-delete (migration 0009); campaign deletion is narrowed to a leader who is alone (0011); battle log entries are removable. What remains is naming (§10.6) and the 30-day purge job.

### 10.1 The type-to-confirm pattern

A single reusable `<ConfirmByTyping>` component, used by every destructive action:

- Rendered **inline on the page** — an expanding panel, or a danger zone at the bottom of the resource's screen — **not** as a pop-up or modal. Pop-ups get dismissed reflexively; an inline field forces the user to be where the thing lives.
- Shows what will be deleted, **what else it affects** (the impact lines below), a text input labelled with what must be typed, and a delete button **disabled until the typed value matches**.
- Matching is case-insensitive and trims surrounding whitespace — the point is deliberate intent, not a spelling test. Never accept a partial match.
- The confirm button carries the `blood` accent (§5.1). This is the only place in the app where that colour means danger rather than primary action, so it must sit alone with no competing primary button nearby.
- On mobile the input must not be obscured by the keyboard — scroll it into view on focus.
- After success, navigate away from the now-dead resource and show a toast naming what was deleted. Never leave the user looking at a blank detail screen.

✅ **Built as specced**, with one addition §10.1 didn't anticipate: an optional acknowledgement checkbox above the field. Typing the name proves you know *which* thing you are destroying; it does not prove you have read what else goes with it. Where there is a second party — a campaign losing a standings row — that gets its own deliberate tick, and the button stays disabled until both are satisfied. It appears **only** when there is genuinely a second party: a tick-box on a standalone warband would be ceremony, and ceremony is how people learn to tick without reading.

### 10.2 Deleting a campaign ✅

- Leader only. Type-to-confirm value: **the campaign name**.
- Impact text states, with live counts: how many players, how many battles logged, how many events scheduled.
- Cascade: `campaign_members`, `battles` and `campaign_events` go with the campaign. **Warbands are not deleted** — they belong to their owners; their `campaign_id` becomes `NULL` and they return to standalone. Say this explicitly, so the leader isn't afraid to proceed.
- ✅ **Only while the leader is alone in it** (migration 0011). Since 0001 a leader could delete at any moment, taking every other player's log, standings and game nights with them. Their warbands survive via the 0003 trigger, but the shared record does not — and it is not the leader's alone to discard. While others remain, the screen *explains what to do* ("6 other players are still in this campaign. Remove them, or let them leave…") rather than hiding the button: "why can't I delete this" is the question a hidden control leaves unanswered.
- Counting the members needs a `SECURITY DEFINER` helper. `campaign_members` carries its own RLS, so an inline subquery in the policy would be filtered by the caller's own visibility and could recurse through the membership policies.

### 10.3 Removing a player from a campaign

- The leader may remove any player; a player may remove themselves.
- ✅ **A leader may not leave while other members remain** (conflict 19), and both ways out the spec asked for now exist. Migration 0010 does it with a `before delete` trigger on `campaign_members` rather than a client check, because `removeCampaignMember` serves leave and remove alike and the client is not the only way that row can be deleted. Management rights live *on* that row — the campaigns UPDATE/DELETE policies test `role = 'campaign_leader'` — so a leader who left took them along and the campaign became read-only forever.
  - Last one out is deliberately allowed: leaving a campaign nobody else is in just abandons it, and demanding a transfer with nobody to transfer to would be a trap.
  - Leadership transfer was the missing exit, and it cannot be done from the client as two updates — demoting yourself first loses the rights needed for the second, promoting first leaves two leaders if the second fails. `transfer_campaign_leadership` is one `SECURITY DEFINER` statement pair that checks the *caller* first.
  - Deletion is guarded separately (§10.2, migration 0011): leaving is blocked while others remain, and so is deleting.

#### 10.3.1 Co-leaders ✅

The guards above close the *orphaned* campaign — nobody can walk away and leave it unmanageable. They do nothing about the **stranded** one: a single leader who simply stops turning up still holds the only set of rights, and no one else can rename the campaign, regenerate the code, schedule a game night or delete it. There is no petition and no timeout, so the group's only remedy was to start over.

Migration 0012 allows any number of leaders. Nothing in the schema ever required one: `is_campaign_leader` has always been an `exists (… role = 'campaign_leader')`, true for any count, and 0010's trigger already asks "does another leader remain" rather than "am I *the* leader". What was missing was a way to make a second one, and a way back down.

| Function | Effect |
| --- | --- |
| `grant_campaign_leadership` | Promotes a member. **The caller keeps their own role** — this is the whole difference from transfer. Idempotent: promoting an existing leader is not an error, because a request for something already true has already succeeded and reporting failure only invites a confused retry. |
| `revoke_campaign_leadership` | Demotes a leader, themselves included. Any leader may demote any leader — a hierarchy with an unremovable owner would reintroduce exactly the single point of failure this exists to remove. |
| `transfer_campaign_leadership` | Kept. It is grant + revoke, but as one statement it cannot stop halfway, and "you take over, I'm stepping back" is a real single intent for someone leaving the group. |

**The invariant — a campaign with members has at least one leader — is a `before update of role` trigger, not a check inside each function.** Same reasoning 0010 gives for guarding the leave path in the database: these functions are not the only way that column can ever be written, and a future migration or a console session should meet the same wall. It fires on demotion only, so a grant and the promote half of a transfer pass straight through — which is also why transfer's promote-then-demote order still works under it. `campaign_members` deliberately has no UPDATE policy at all, so a role can change *only* through one of these `SECURITY DEFINER` functions.

In the UI, the old single "Make leader" button silently demoted whoever tapped it. It is now two honest actions — **Make co-leader** (you both lead) and **Hand over** (they lead, you don't) — plus **Step down as leader** on your own row, which is distinct from Leave: conflating them was why handing over used to cost you your seat in the campaign as well. The only-leader notice names the way out rather than only the wall, since being the sole leader is now a fixable state.
- Type-to-confirm value: **the player's display name** (leader removing someone) or **the campaign name** (player leaving — their own name is too easy to type absent-mindedly).
- Impact: their warband leaves the campaign (`campaign_id` → `NULL`) but is not deleted; battles they reported stay in the log, attributed to their name. ✅ The unlink half already works — migration 0003 does it with a trigger.
- A removed player can rejoin with the join code unless the leader regenerates it.

### 10.4 Deleting a warband

- Owner only. Type-to-confirm value: **the warband name**.
- **If linked to a campaign**, the impact panel names the campaign and states that the warband will disappear from its standings and members list, and that its battle records stay in the log. Required within the panel, not a separate step.
- Cascade: the `objectives` row and all model photos in Storage (§11.5) go with it. Battles stay — they're campaign history, not warband data.

⚠️ **The soft delete had never actually worked, for anyone, ever.** A user report that two specific warbands "won't delete" led to a full audit of the live database, which found the report understated the problem: `deleted_at` had never been set on *any* warband, database-wide, across the table's entire history — every "deleted" warband anyone had ever made was still there. The write is `UPDATE warbands SET deleted_at = …`, governed by the `warbands_update_own` RLS policy's `WITH CHECK`. That check was rejecting the owner's own soft-delete of their own row, and — this is the honest part — **the exact mechanism resisted full static explanation** even after ruling out every plausible cause one at a time against the live database: a hidden restrictive policy (none exist; all five policies on `warbands` are permissive), a `BEFORE UPDATE` trigger rewriting the row before the check runs (none exist — the two custom triggers are both `AFTER UPDATE` and neither fires on a `deleted_at`-only change), a stale cached query plan (ruled out by elapsed time and by DDL's own plan invalidation), and the wrong Supabase project (confirmed identical project ref against the failing request's own response header).

Rather than keep chasing the mechanism, the fix sidesteps the question: deletion now goes through a `SECURITY DEFINER` RPC, `soft_delete_warband(warband_id)` (migration 0040), which takes only the id, checks `owner_id = auth.uid()` itself in its own body, and writes `deleted_at` **outside RLS entirely** — so it cannot be tripped by whatever the update policy's `WITH CHECK` was doing, whatever that was. This is also simply the correct shape for an owner-only destructive action, independent of the mystery that motivated it.

The same audit, since it was already inspecting the whole warband-adjacent schema, turned up three more things worth fixing alongside it (migration 0041):

- A **dead, dangerous DELETE policy**. `warbands_delete_own` (a real hard `DELETE`, owner-scoped) dates to migration 0001, predates soft-delete (0009) entirely, and nothing client-side has issued a real `DELETE` on this table since. Left alone, a future stray `.from('warbands').delete()` would silently succeed as a genuine hard delete — cascading away `warband_photos` **without** queuing their paths into `storage_purge_queue` first, which is exactly the orphaned-Storage-bytes failure mode §10.5's two-step purge exists to prevent. Dropped.
- A **duplicate index** on `objectives.warband_id` — a plain btree index sitting alongside a unique one on the same column, which already serves every query the plain one could. Dropped.
- **Three foreign keys with no covering index** (`objectives.owner_id`, `warband_comments.author_id`, `campaign_awards.created_by`), flagged by Supabase's own advisor. Added.

Also fixed app-wide, not warband-specific but found in the same pass: every query/mutation failure used to surface through one hardcoded message, "Connection to Supabase failed," regardless of cause — so a permission refusal and a genuine dropped connection were indistinguishable, which is exactly what made this bug hard to diagnose from the outside. `describeError()` (`src/lib/errorMessage.ts`) now classifies a thrown error into a network failure, an RLS/permission refusal (Postgres `42501`/`PGRST301`), an optimistic-concurrency conflict, or the generic fallback, and the roster's delete flow was also changed from fire-and-forget (`deleteWarband(id); navigate(...)` — it navigated away regardless of whether the delete had actually succeeded) to an awaited mutation that keeps the user on the page and shows the real reason on failure.

✅ **The two audit-log tables now have a ceiling** (migration 0043). `warband_edits` and `warband_rating_history` (§4.9.4, §18.3) are not actually unbounded by warband deletion — both cascade away when their parent warband is hard-purged (§10.5's job) — the real gap was a single warband kept alive and edited for years, accumulating rows with no cap at all. `purge_old_audit_logs()` deletes rows older than a parameterised window, defaulting to **3 years** — deliberately generous rather than aggressive, since `warband_rating_history` backs a real, visible feature (§18.3's rating chart) and a short window would quietly truncate it for any campaign that outlives the window. This exists to put a ceiling on literally-infinite growth, not to actively prune history anyone is still looking at; no Mordheim campaign here has run anywhere near three years. Same pg_cron pattern as §10.5's job (defensive extension check, an `admin_*` wrapper for a future manual trigger, not yet wired to a Maintenance-screen button).

✅ **RLS policies no longer re-evaluate `auth.uid()` per row** (migration 0042). Supabase's own advisor flagged 45 policies project-wide, discovered in the same audit, where a bare `auth.uid()` inside a `USING`/`WITH CHECK` clause is re-derived once per row scanned rather than once per query — invisible at this app's row counts, real at scale. 44 of the 45 (the 45th, `warbands_delete_own`, was already gone — dropped outright by §10.4's own migration 0041) are rewritten to `(select auth.uid())`, reproduced verbatim from each policy's authoritative, most-recently-redefined `create policy` statement with only the wrapping changed — no USING/WITH CHECK logic altered, so this changes performance characteristics only, never who can read or write what.

### 10.5 Soft delete, and what it does to cascades

Implement all three as **soft deletes**: set `deleted_at`, and filter it out of every query *and every RLS policy*. A mistaken deletion becomes recoverable by the operator, and battle history keeps its foreign keys intact. Purge rows older than 30 days with a scheduled job.

✅ **The purge exists** (migration 0014): `purge_deleted_warbands()` on pg_cron nightly at 03:17, with `admin_purge_deleted_warbands()` as the operator's manual trigger from §4.9. Retention is a parameter defaulting to 30 days, so the job can be exercised against a shorter window without re-pushing the function that deletes people's warbands.

⚠️ **It is two steps, because SQL cannot delete a Storage object.** `storage.objects` is metadata; removing a row there does not free the underlying file — only the Storage API does, which needs a session. And the ordering problem is sharper than it looks: `warband_photos` cascades away with the warband, so the instant the row goes, the only record of *which* files belonged to it is gone. The bytes remain as an orphan nobody can even name.

So paths are copied into `storage_purge_queue` **before** the rows are deleted, in the same transaction, and the queue is drained from the admin screen. This is the 0013 upload rule read backwards: there the row is written last so it never points at bytes that don't exist; here the row is deleted last so the bytes never outlive the last reference to them. §11.5 warns that client-side cleanup is unreliable — true of cleanup at *deletion time*, where a closed tab loses the work, and precisely what a durable queue answers: a failed drain changes nothing and is run again.

⚠️ **Resolving conflict 18.** The incoming draft asked for soft delete *and* described children being "removed with the campaign" by cascade. Those are incompatible: `ON DELETE CASCADE` fires on a real `DELETE`, which a soft delete never issues. Pick one per table and be explicit:

- **Soft-deleted parents, filtered children.** `campaigns.deleted_at` and `warbands.deleted_at` are set; `campaign_members`, `battles` and `campaign_events` are left in place and become unreachable because every query joins through a parent that is now filtered out. Simplest, fully reversible, and the recommendation.
- The alternative — soft-delete the parent *and* hard-delete the children — gets the worst of both: unrecoverable, and the parent row survives pointing at nothing.
- Warband photos are the one genuine exception: Storage objects cost quota whether or not a row is soft-deleted, so they are hard-deleted on the 30-day purge, not on the soft delete. Until then the warband is fully restorable.

If soft delete is skipped, be deliberate about it — hard deletes plus `ON DELETE CASCADE` will remove more than the impact text promises.

### 10.6 Campaign name uniqueness ✅

Two players in the same group both starting "Border Town Burning" is genuinely confusing. The question was how wide the uniqueness should be.

- **Global, case-insensitive** — `CREATE UNIQUE INDEX ON campaigns (LOWER(name)) WHERE deleted_at IS NULL;` Solves the confusion, but lets an unrelated group take a common name and block yours forever. That gets worse as the app grows, and "Border Town Burning" is exactly the name everyone reaches for.
- **Per creator** — `UNIQUE (created_by, LOWER(name))`. You can't have two campaigns with the same name; other people can. Solves the confusion actually described — players see one campaign per name in their own list — without the landgrab.

**Built: per creator** (migration 0044). Global uniqueness buys nothing extra here, since players find campaigns by join code rather than by searching names. `campaigns_created_by_name_idx` on `(created_by, lower(name))`; checked live against the database before applying, and no existing rows collided.

**No `deleted_at` filter, unlike the original plan assumed.** §10.5's soft-delete design was the proposal, not what got built for campaigns specifically: `campaigns` has no `deleted_at` column at all — `campaigns_delete_leader` (§10.2) is a real `DELETE`, gated on member count = 1. A deleted campaign's name is genuinely free the instant the row is gone, so the "a soft-deleted campaign still occupies its name" caveat this section originally raised doesn't apply to the system as actually built — nothing to free or suffix.

**Both halves built, matching the original ask.** An as-you-type availability check (`isCampaignNameAvailable`, debounced 400ms via a new generic `useDebouncedValue` hook), showing inline "That name is already taken." and disabling Start/Save while a known collision sits in the field — on both the create form and the Settings rename field, sharing one `useCampaignNameAvailability` hook (`excludeCampaignId` so renaming a campaign to its own current name never self-flags). And the submit-time race: `describeError()` (§10.4's classifier) now recognises Postgres `23505` and reports it the same way, so a collision that slips past the debounced check — another tab, another device — still surfaces as the same specific message rather than the generic connection banner. One real fix along the way: the Settings save path used to clear the pending draft unconditionally the instant `saveCampaign` was called, before the request even returned — a failed save (this one, or a genuine connection drop) would have silently discarded the user's typed edit at the exact moment the error appeared. `useSaveCampaignMutation` now takes an `onSuccess` too, so the draft only clears once the save actually lands.

---

## 11. Model & warband photos ⚠️

One photo per warband (group shot) and per hero, henchmen group and hired sword. Painted miniatures are half the hobby — this is the feature that makes a roster feel like *your* warband.

✅ **Both are built** — the warband group shot (migration 0013) and per-model portraits for heroes, hired swords and henchmen groups (0015).

⚠️ **The record does not live in the warband jsonb**, contrary to §11.1. That plan needed a `photo_index` table anyway, purely so Storage RLS could resolve ownership — and §11.2 then called keeping that index in step with the blob "the fragile part". So `warband_photos` *is* the record, and there is only one copy to keep in step. Two further reasons, both specific to this app:

- `warbands` saves carry the `updated_at` they last read and are queued per warband (§14, defect 3). A photo in the blob makes uploading a picture a roster **save**: it collides with pending characteristic edits and is refused as "changed elsewhere", and it drags the entire roster through the save path to change an image.
- A real row gets a foreign key, so deletion and the 30-day purge cascade. jsonb cannot.

One photo per warband is the table's primary key, not an application check.

### 11.0 CRUD ordering

Storage and Postgres cannot share a transaction, so **the order of operations is the whole design**. One rule holds it together: *the row is only ever written once the bytes it points at exist.* Orphaned objects are cheap, invisible and sweepable; a row pointing at a missing object is a broken image in the user's face.

| | Order | Why |
| --- | --- | --- |
| Create | upload → insert row | An upload that fails changes nothing |
| Replace | upload to a **new** path → update row → delete old objects | Never overwrite in place: every cached signed URL and CDN copy would go on serving the previous picture, so a replace would look as though it had silently failed |
| Delete | delete row → delete objects | The row is what the UI reads, so removing it *is* the deletion as far as anyone can tell |

There is deliberately **no UPDATE policy on `storage.objects`** — replacement writes a new path, so nothing ever needs to overwrite. Failures in the trailing cleanup cost quota and nothing else, and are not worth failing an upload the user has already watched succeed.

### 11.1 Summary

| Piece | Choice |
| --- | --- |
| File storage | **Supabase Storage** — a new service, same project and keys |
| Buckets | The project's shared **private** `images` bucket; access via signed URLs only |
| Path convention | `warbands/{owner_id}/{warband_id}/{full\|thumb}-{timestamp}.webp` — prefixed, since the bucket is shared |
| Database | No blobs in Postgres. Only the `ModelPhoto` record (§3.1) inside the existing jsonb |
| Client work | Resize and re-encode **before** upload, HEIC handling, camera capture, cropping |
| Cost | Free tier is 1 GB storage / 2 GB egress per month — §11.5 |

### 11.2 Bucket & security

- **Private bucket** (`public = false`). A public bucket serves every object at a predictable URL to anyone on the internet with **no policy consulted at all**, bypassing §8.3 entirely — and warbands can be private. Because `images` is shared with whatever else the project stores, 0013 does not merely assume this: it creates the bucket private if absent and **raises rather than proceeding** if it exists and is public, so the feature cannot quietly publish photos.
- Storage RLS mirrors §8.3, keyed on the path segments:
  - INSERT / DELETE: `(storage.foldername(name))[1] = 'warbands' and [2] = auth.uid()::text` — a user writes only under their own prefix, and these policies claim only warband objects rather than everything in a shared bucket whose first segment happens to be a uuid.
  - **No UPDATE policy at all.** Replacement writes a new path (see §11.0), so nothing ever needs to overwrite.
  - SELECT: the read cases from §8.3, via `can_read_warband`. Storage policies can't traverse into warband jsonb — which is one of the reasons the record is a table rather than a blob field, so the join has something real to join against.
- Serve via **signed URLs**, cached in TanStack Query for their lifetime so you aren't re-signing per render. See §12.3 for why the expiry length is a bandwidth decision, not just a security one.

### 11.3 Client-side upload pipeline

A modern phone camera produces 4–12 MB images. Uploading those raw is the single thing most likely to make this feature feel broken on mobile data. Before upload:

1. **Accept the file:** `<input type="file" accept="image/*" capture="environment">` — the `capture` hint opens the camera directly on Android while still allowing gallery choice.
2. **Handle HEIC.** ✅ Decided: **reject with instructions**, no decoder shipped. `heic2any` is several hundred kB on an entry chunk already over Vite's warning, for a case iOS mostly avoids by converting to JPEG on upload unless "Keep Originals" is set. The message names the exact setting (Settings → Camera → Formats → Most Compatible) and the Photos → Share → Copy Photo workaround for an existing shot. Silently failing on iPhone uploads is the classic version of this bug, so the one thing it must not do is nothing.
3. **Correct EXIF orientation** before resizing, or portrait photos arrive rotated.
4. **Downscale and re-encode:** longest edge max **1600px**, **WebP** at ~0.8 quality. Also generate a **320px thumbnail** for roster rows and the gallery — loading full images into a list is the second-biggest trap. Store both, thumbnail path derivable by convention.
5. **Square-ish crop UI:** miniature photos vary wildly. A fixed aspect ratio (1:1 for models, 3:2 for the group shot) keeps roster rows visually consistent.
6. **Validate:** reject non-images by actual type, not extension; cap raw input at ~20 MB and processed output at ~500 KB.
7. **Show progress and a clear failure state** — per §8.4 there is no offline queue, so a failed upload must say so rather than appearing to succeed.

### 11.4 UI integration

- **Roster rows:** small thumbnail at the left. ⚠️ **No placeholder when absent**, contrary to this section's original instruction. A silhouette in every row makes each warband without a picture look like one that failed to load — and since most warbands have none, that would be the app's ordinary appearance rather than an exception. The cost is accepted knowingly: rows no longer share a left edge, and a row without a photo simply uses the width. (Never a broken-image icon still holds; that was never the alternative.)
- **Detail screens:** photo above the §5.3 profile block, tap for full size. Owner sees replace/remove; others see the image only.
- **Warband list and gallery:** the group shot becomes the card image.
- **Design fit:** frame photos with the same 2px `ink` border as the profile block, so they read as plates in the rulebook rather than social-media cards. Slight desaturation on thumbnails is optional and should be tested, not assumed.

### 11.5 Cost, quota & moderation

- Free tier: **1 GB storage, 2 GB egress/month**. At ~150 KB per processed photo, 1 GB is roughly 6,500 images — plenty for a private group. **Egress is what bites first**, and the gallery is what spends it.
- ✅ Deleting a warband must delete its Storage objects — orphaned files silently consume quota. Done by the 30-day purge and its drain queue rather than at deletion time, since a soft-deleted warband is still restorable and must keep its photo. See §10.5 for why it is two steps and why the queue exists.
- ⚠️ **Moderation bar is higher than the incoming draft assumed (conflict 11).** It said public-warband photos become "publicly visible content" to *authenticated users*. Since migration 0004, the gallery is readable **without an account** — so a photo on a public warband would be visible to the open internet, and indexable.
- ✅ **Decided before shipping, as this section required: photos are signed-in only.** `warband_photos_select` and the storage read policy are both `to authenticated` with no `anon` counterpart. The gallery still works signed out — names, types, ratings — and pictures appear once you have an account. Deliberately narrower than the surrounding screen, because it drops the moderation and takedown burden a long way for the cost of one sentence in the UI, and because "you can browse warbands without registering" survives it intact.

### 11.6 Build order

1. ✅ Bucket + storage RLS + `warband_photos` (0013).
2. ✅ The processing pipeline as `lib/imageProcessing.ts` — `createImageBitmap` with `imageOrientation: 'from-image'` decodes and un-rotates in one step, and a canvas re-encodes to WebP, so §11.3 needs no dependency at all. Verified in demo mode: a 5.5 MB 3000×2000 PNG became a 13 kB 1600×1067 WebP with a 3 kB 480×320 thumbnail at exactly 3:2; a 1200×1200 source stayed 1200×1200 rather than being upscaled. Both failure paths report rather than fail silently — a text file named `.jpg`, a `.heic`, and a 21 MB input each produce their own message.
3. ✅ Wired into the roster (owner controls) and the warband list (thumbnails), and ✅ into heroes, hired swords and henchmen groups — each with its own portrait, cropped 1:1 against the group shot's 3:2, and carried onto the printed sheet (§4.1.1).
4. ✅ Deletion cleanup, via the 30-day purge and its drain queue (0014, §10.5). ◻️ The quota check — nothing warns as the 1 GB storage or 2 GB monthly egress limits approach, and `admin_stats()` does not report either.
5. ⚠️ Tested on a real **Android** phone (Galaxy S25) — camera capture, upload and per-model portraits all confirmed by the owner. ◻️ **iPhone is still untested**, which is where the interesting failure lives: HEIC is the one input the pipeline deliberately refuses rather than decodes (§11.3), and nothing has yet confirmed iOS actually hands over JPEG in the common case.

⚠️ **Not a crop UI.** §11.3 asks for one; the thumbnail is centre-cropped to 3:2 instead. That is what makes a row of cards line up, and a miniature is almost always in the middle of the frame — but choosing *which* part of a photo to show is a real feature and this is not it.

---

## 12. Caching & bandwidth

The app is online-only (§8.4), so every screen costs data. The Supabase free tier allows **2 GB egress/month** across database and storage combined — and once photos ship, images will dominate. §12.5 is the audit, already run against the current code.

### 12.1 Query caching (TanStack Query) ✅ (decided: global 30s, gallery tiered)

Currently configured globally in `src/main.tsx`: `staleTime: 30_000`, `gcTime: 5 * 60_000`, `refetchOnWindowFocus: true`, `retry: 1`. That already fixed the worst problem — with the library default of `staleTime: 0`, opening a hero, going back, and opening the next one re-ran the warband query each time, a visible stall per tap on a phone.

Target (conflict 15):

| Data | `staleTime` | Reason |
| --- | --- | --- |
| Static game data (§3.3) | `Infinity` | Bundled JSON; it cannot change at runtime |
| Warband / roster | 5 min | Only you edit it |
| Campaign standings and log | 1 min | Someone else may have reported a battle |
| Public gallery | 5 min | Changes rarely, costs the most |

- `gcTime` 30 min, so navigating back to a screen is free.
- `refetchOnWindowFocus`: keep **true** for campaign screens — coming back to the tab should show whether a campaign-mate reported a battle — and set **false** for the gallery and any list that fetches many rows. On a phone every app-switch is a focus event, which makes blanket `true` a silent drain on exactly the heaviest queries.
- Invalidate precisely after mutations: the affected warband's key, not the whole cache.
- ✅ **Optimistic updates** for small edits (XP +1, gold change): `useSaveWarbandMutation` writes the edit into the cache on `onMutate` (cancelling in-flight refetches and snapshotting for rollback), reconciles the server's fresh `updated_at` on success **without** invalidating (so no refetch per tap), and rolls back to the snapshot on error. Covers every discrete warband edit that routes through the save — XP, gold, buys, sells, advances, injuries. The optimistic-concurrency sequencing (§8.4) is unchanged: the record's `updated_at` is still read inside the queued save task.

### 12.2 Fetch narrowly — the biggest win

- **Never `select('*')` on `warbands` in a list view.** The `data` jsonb is the largest object in the app; a page of 25 warbands fetching blobs is megabytes for a screen showing names and ratings. This is what `rating` is denormalized for (§3.2).
- ✅ `fetchCampaignWarbands` and `fetchPublicWarbands` already select `id, owner_id, name, warband_type, rating` plus the profile join — the two list views that matter most are correct.
- ⚠️ **`fetchWarbands(ownerId)` still does `select('*')`** — the owner's own list at `/warbands`. Harmless at two warbands, wrong in principle, and the first thing to break for a player with a dozen. Narrow it, and fetch the blob only on the roster screen. §16.
- `battles` and `objectives` also use `select('*')`, but those rows are small and fully rendered; leave them.
- Use keyset pagination everywhere (§13.3), page size 20–25.
- Prefer a Postgres view or RPC for joined screens so one round trip returns exactly the columns the UI renders. The members panel is currently three batched queries, which is already far better than the obvious one-per-campaign loop.
- Realtime: keep it unused (§8.4), except for an open linked battle (§46.1).

### 12.3 Images — expect ~80% of egress once §11 ships

- **Serve the 320px thumbnail in every list.** The failure mode is quietly using the 1600px original in roster rows: one full-size image ≈ 10 thumbnails.
- `loading="lazy"` on all list images, with explicit `width`/`height` from the `ModelPhoto` record to avoid layout shift.
- **Signed-URL caveat:** a fresh signed URL is a new URL, so the browser cache misses and the image downloads again every time. In order of preference: (a) sign with a long expiry (7 days) and cache the URL in TanStack Query with a matching `staleTime`, so the same URL is reused; (b) set a long `cacheControl` at upload so the CDN and browser retain the object; (c) a public bucket path for genuinely public warbands only — but read §11.2 and §11.5 first, and never for private warbands.
- Upload-side compression (§11.3) is the other half: 150 KB WebP against a 6 MB original is 40× in both directions.

### 12.4 Static assets

- ✅ **Fonts self-hosted.** §5.2's four families now ship as Latin woff2 subsets from our own origin (`scripts/fetch-fonts.mjs` → `public/fonts/`, ~640 kB across 19 faces), `font-display: swap`, above-the-fold faces preloaded, and cached CacheFirst by the service worker for offline. No Google CDN request is made — closing the largest unclaimed first-load win and removing a third-party dependency from every page.
- ✅ **Service worker: already correct** (conflict 2). The incoming draft read "no precaching" as "no asset caching" and recommended enabling precache. The app instead uses **runtime caching** — `CacheFirst` on content-hashed `/assets/*.js|css`, `StaleWhileRevalidate` on fonts and images, `NetworkFirst` on the HTML shell, Supabase never cached. That achieves the repeat-visit saving *without* a precache manifest, which is what pinned a stale `index.html` through two deploys. See the table in §2. Do not reintroduce a manifest for HTML.
- ~~Verify Netlify serves hashed build assets with immutable cache headers.~~ Obsolete: Netlify retired 2026-11-03; on Workers, `public/_headers` sets `immutable` on `/assets/*`.
- ✅ Bundle size checked and fixed (2026-09-25): the entry was 1,312 kB / 362 kB gzipped; it's now three ~216 kB chunks, 648 kB / 194 kB gzipped — see §16's audit line for how. *Original note:* The production bundle was **1,068 kB raw / 285 kB gzipped** in one chunk, which already trips Vite's 500 kB warning. Look for full-library imports, a date library where `Intl` would do, and wholesale icon sets — then consider route-level code splitting, since the post-battle wizard and the rules browser are both large and rarely on the critical path.

### 12.5 Audit results

Run against the current code on 2026-08-03. This is the incoming §13.6 checklist, answered rather than left open.

| # | Question | Finding |
| --- | --- | --- |
| 1 | Query cache wired, or `supabase.from` in `useEffect`? | ✅ **Clean.** No `supabase.from` anywhere outside `src/api`; every screen goes through a TanStack Query hook. |
| 2 | `staleTime` / `refetchOnWindowFocus` configured? | ⚠️ Configured globally (30s / true), not tiered. Target in §12.1. |
| 3 | `select('*')` in list contexts? | ⚠️ **One real hit:** `fetchWarbands` (owner's list). `battles` and `objectives` also use it but return small, fully-rendered rows. The two big list views are already narrow. |
| 4 | Fonts from the Google CDN? | ✅ **No longer** — self-hosted Latin woff2 subsets (`scripts/fetch-fonts.mjs` → `public/fonts/`), `font-display: swap`, no third-party request. |
| 5 | Originals or thumbnails? `loading="lazy"`? | N/A — one `<img>` in the whole app (the banner). Revisit the moment §11 ships. |
| 6 | Duplicate requests per screen load? | Not yet measured; needs the seeded dataset and a Network-tab pass (§13.3). |
| 7 | Service worker, and what does it cache? | ✅ Registered, runtime-caching only, no precache manifest. Correct as built — see §12.4. |

### 12.6 Targets

Add to the §13.3 scale test: DevTools → Network, hard-reload each screen, record **transferred bytes** for first load and repeat visit. On a seeded database: first load under ~1 MB, repeat visit under ~150 KB, any list screen under ~300 KB. Watch Supabase's egress graph while running the seeded gallery — that is the number that decides whether the free tier holds.

---

## 13. Scale testing, seed data & dev tooling

The app has been tested with one real warband. Every list is a "fetch everything and map" — fine at 5 rows, not at 500. Two separate tools serve two separate purposes, and conflating them is conflict 14.

### 13.1 Demo mode ✅ — UI volume, zero writes

`src/dev/` — a dev-only mode filling the app with fabricated data so screens can be judged at realistic volume: **50 players, 2 warbands each, 10 campaigns of 5–10 members**, with battle logs and standings.

- **Nothing reaches the database.** Every read is answered from an in-memory generated set; every write stays there. This is the point: seeding a hundred warbands into the live project would put them in the same tables as the real campaign and surface them in other players' standings and the public gallery.
- **Dev builds only.** Gated on `import.meta.env.DEV`, which Vite replaces with `false` in production, so the branch and its imports are dropped at build time rather than merely unreachable. Verified against `dist/`: none of `demo-user-`, `generateDemoDatabase`, `mordheim.demoMode` or the generated campaign names survive the build.
- **Shaped as a normalised database**, not ready-made screen props, so `demoApi.ts` answers each query the way the real API layer does. Anything the API composes from smaller calls (standings = members + campaign warbands) needs no demo implementation, because the calls it composes are themselves intercepted.
- **Seeded**, so the same run produces the same warbands and ratings and screenshots stay comparable.
- Rosters are built through the app's own factory, so standings ratings are computed numbers. A fabricated rating would make the sorting look right while saying nothing about whether the calculation is.
- Toggle with `?demo=1` / `?demo=0`, or from Settings in a dev build.

**What it cannot tell you:** anything about queries, indexes, RLS performance or egress — all of which it replaces. That is what §13.2 is for.

### 13.2 Seed script ✅ — real rows, for measuring (built; run pending)

| Entity | Count | Notes |
| --- | --- | --- |
| Users | 100 | `auth.admin.createUser`, each with a `profiles` row |
| Warbands | 300 | 3 per user; vary type, rating and `visibility` (~60% public) |
| Campaigns | 20 | Vary visibility; unique names (§10.6) |
| Campaign members | 300 | 15 per campaign, so each user sits in ~3 |
| Battles | ~40 per campaign | ≈800 total, over believable dates |
| Campaign events | 5 per campaign | Some past, some upcoming |
| Photos | Skip, or a handful of placeholders | Don't burn the 1 GB quota (§11.5) on seed data |

Rosters must be realistic, not minimal — 6 heroes, 3–4 henchmen groups, 1–2 hired swords, varied XP, injuries and equipment. A realistically-sized jsonb blob is what makes the §12.2 measurements honest.

- A standalone `scripts/seed.ts`, run with the **service-role key** from a local `.env`. Never bundled, never committed. This is the only thing in the project that needs that key.
- Deterministic (fixed seed) so runs are reproducible and bugs repeatable — the same reasoning as §13.1.
- `scripts/seed-teardown.ts` removes everything it created, matching on an email pattern like `seed+{n}@example.test`.
- ⚠️ **Run against a separate Supabase project.** Not "before your real data exists" — that ship has sailed; the live project holds a real campaign and a second player's data. A throwaway project is now the only safe option.
- Log in as a seeded user to *experience* the app at scale, not only to measure queries.

### 13.3 What to measure, screen by screen

Load time on a throttled connection (DevTools "Fast 3G"), and whether the query fetches more than it displays:

| Screen | Risk | Expected fix |
| --- | --- | --- |
| Public gallery (§4.7) | 180+ public warbands; currently one `.limit(200)` with no paging | Paginate; already selects narrow columns |
| Campaign members (§4.5) | 15 rows joining profiles + warbands | Verify it's one round trip, not 15 |
| Campaign log | ~40 battles per campaign | Paginate or infinite-scroll, newest first |
| Warband list | 3 per user | Fine — but fix the `select('*')` (§12.2) |
| Roster / detail | Large jsonb blob | Fine; confirm one warband, not all |
| Standings | 15 warbands with ratings | Confirm it reads the denormalized `rating` column |

**Pagination approach**, in order of preference on a phone:

1. **Infinite scroll with a sentinel** (IntersectionObserver + `useInfiniteQuery`) — no tiny page-number targets.
2. **Explicit "Load more"** — better when the user wants to reach the bottom (the campaign log) and for accessibility; also cheaper to get right.
3. Numbered pagination — avoid on mobile.

Page size 20–25. Use **keyset pagination** (`WHERE created_at < :cursor ORDER BY created_at DESC LIMIT 25`), not `OFFSET`, which degrades and can skip rows as data shifts. Skeleton rows while loading, never a layout-shifting spinner. Any list that can exceed ~50 rows needs a search or filter field, not just paging — scrolling to find one warband among 180 is not a feature.

### 13.4 Also check under load

- Does the campaign-name unique index (§10.6) actually reject a duplicate across 20 campaigns?
- Do RLS policies still perform with 300 `campaign_members` rows? Membership-subquery policies are the usual culprit — add the indexes listed in §8.2 first, then measure.
- Does deleting a seeded campaign with 15 players and 40 battles behave exactly as §10.2 promises?

### 13.5 Design sandbox ✅

`/design` — components rendered against both themes, for judging them before migrating screens. It is the authority for anything interactive: focus rings, editable profile cells, hover and pressed states, and how a block reflows when nine stat columns meet a 360px phone.

The sheets below are the static half of that, generated so the spec can show the design rather than describe it:

```bash
npm run design-sheet
```

`scripts/design-sheet.mjs` reads the theme tokens straight out of `src/index.css` and writes one SVG per theme into `docs/design/`. Nothing in them is hand-drawn or hand-copied — the swatch hexes come from the stylesheet, and **the contrast ratios are computed from those same values** rather than transcribed. A token edited without re-running shows up as a diff; a token change that drops a pair below AA prints `FAIL` and exits non-zero.

#### Rulebook (parchment) — §5.1 verbatim

![Rulebook theme design sheet: colour tokens, measured contrast, profile block, type scale and actions](docs/design/parchment.svg)

#### Grimdark — the same roles, different values

![Grimdark theme design sheet: colour tokens, measured contrast, profile block, type scale and actions](docs/design/grimdark.svg)

Reading them side by side is the point of §5.5: the token *names* are the spec's, but what they mean is the **role**, so `parchment` is "the page" and `ink` is "text on it" even where that resolves to bone on near-black. The profile block, the type scale and the touch targets are identical in both — only the values move.

**Two limits worth knowing:**

- **Fonts don't load.** An SVG embedded via `<img>` can't fetch a webfont, so the type scale shows the *sizes* and names the intended family beside each line rather than pretending to render Pirata One. For the real thing, open `/design`.
- **The sheet has to render what the components render.** The first draft put `parchment-raised` on the verdigris confirm button and produced a 3.95:1 failure that exists nowhere in the app — the components use white, which measures 4.73:1 under Grimdark and 7.08:1 under Rulebook. That pair is now in the checked set. A sheet that invents a plausible substitute is worse than no sheet, because it reports bugs that aren't there.

The generator also caught a real error in the other direction: the Grimdark `on-accent` comment in `src/index.css` claimed 8.9:1 for near-black on ember. It is **5.26:1** — still comfortably past AA, so the decision to use near-black over white (3.76:1) was right, but the recorded number was not. That is the whole argument for computing these rather than writing them down.

### 13.6 Repository conventions

- **Never commit real data exports.** `mordheim-backup-*.json` is gitignored.
- **Never put design sources in `public/`.** Vite copies that directory verbatim into `dist/`, so anything there is served publicly; `public/**/*.ai` and `*.psd` are gitignored for that reason.
- **Verify pushes.** A push once failed silently and GitHub sat a commit behind local for a day. Run `git ls-remote` after pushing, not just a clean exit code.
- **Never seed, test against, or point a script at the live Supabase project.** §13.2.

---

## 14. QA checklist

The incoming draft carried six open defects. **All six are fixed** (conflict 12). They are kept here as a regression checklist, because each was found by a real player and each is the kind of thing that quietly comes back.

### 14.1 Closed defects

| # | Area | Symptom | Status |
| --- | --- | --- | --- |
| 1 | Campaign members | Leader not listed as a member | ✅ Fixed — standings are built from *membership*, not from warbands (§3.1, §4.5) |
| 2 | Campaign members | List lacked name / warband / rating | ✅ Fixed — joined through `profiles` and `warbands` |
| 3 | Henchmen | Group count couldn't be typed | ✅ Fixed — real number input (§4.1) |
| 4 | Warband creation | "Doesn't work well" | ✅ Audited and fixed; acceptance tests below |
| 5 | Trading post | "Purchases don't work well" | ✅ Audited and fixed; group gear now priced per model |
| 6 | Public warbands | View didn't exist | ✅ Built, and readable signed out (§4.7) |

### 14.2 Warband creation — acceptance tests

1. Name, type and starting gold persist and survive a reload (confirm the row in Supabase, not just the UI).
2. The warband appears in the owner's list immediately after creation (cache invalidation, not a stale query).
3. Adding a hero respects slot limits; exceeding one warns without hard-blocking (§1).
4. A henchmen group with a typed count of 7 stores 7 — not 1, not NaN.
5. Recruitment cost is deducted, and gold cannot silently go negative — warn instead.
6. Rating recomputes and the denormalized column updates on every save (§3.2).
7. Linking to a campaign sets `campaign_id`, and the warband appears in that campaign's standings.
8. A second account cannot see it if `private` with no shared campaign; can if `public`; can always if they share a campaign (§8.3).

### 14.3 Trading post — acceptance tests

1. Buying a common item deducts the correct price and adds it to the treasury.
2. Buying with insufficient gold warns and does not complete. *(Pick one behaviour and keep it consistent — warn-and-block, or warn-and-allow-with-override. Do not let it vary by screen.)*
3. ⚠️ **Amended from the incoming draft.** It asked that buying the same item twice increment `quantity`; there is no `quantity` field (conflict 3), so the correct assertion is that it creates a **second entry**, and that both are independently assignable and sellable — which is the behaviour a Gromril sword among two ordinary ones requires.
4. Rare items: the roll is entered by the user, never auto-rolled, and a failed roll costs nothing.
5. Assigning from treasury to a model removes it from the treasury and adds it to the model, subject to §9.2 and §9.3.
6. Henchmen group gear costs `price × group.count`, with its own confirmation.
7. Selling returns half price rounded down, with the override respected.
8. All of the above persist across reload and are visible from a second device on the same account.

### 14.4 The RLS matrix — still outstanding

The one test that has never been run, and the one that validates the central privacy claim. Four accounts against one campaign:

| Viewer | Owner's private warband, shared campaign | Owner's private warband, no shared campaign | Owner's public warband | Owner's BTB objective |
| --- | --- | --- | --- | --- |
| Owner | read/write | read/write | read/write | **read/write** |
| Campaign-mate | **read** | — | read | **must be denied** |
| Unrelated user | — | — | read | **must be denied** |
| Anonymous | — | — | **read** (0004) | **must be denied** |

Also confirm: removing a player drops their warband out of the standings via the 0003 trigger. Repeat the whole matrix after any schema change.

✅ **Automated (2026-10-12, §35.7).** `supabase/db-tests/rls-matrix.sql` runs the matrix above on every `npm run db:test`, against all migrations on an in-process Postgres. It has 26 checks:
- reads and writes for owner, mate, unrelated and anon;
- the objective denial for every non-owner, including anon on a public warband;
- that a mate cannot add an objective to the owner's warband;
- that a non-admin is refused by the `/admin` RPCs;
- the 0003 unlink when a player is removed, after which the removed player loses access.

A deliberately leaking objectives policy makes it fail. This complements, and does not replace, the owner's live two-account test of 2026-09-25: it proves the policies, not the deployed project.

### 14.5 General regression checks

- Every numeric field accepts typed input (§5.4).
- Every write shows a clear error state on failure — no silent failures (§8.4).
- The optimistic-concurrency check still catches a two-tab edit (§8.4).
- The production bundle contains no demo-mode code (§13.1).

---

## 15. Magic, prayers & rituals ✅

Wizards, priests and shamans carry a list of spells or prayers the way a fighter carries weapons. **Built and since expanded**: `src/data/spells.json` now holds **30 lists (182 entries)** — the original ten curated lists plus twenty converted from the Mordheimer Sourcedata (markup and mojibake scrubbed at conversion), wired to **26 caster hero slots** across the imported warbands (Arabian Mystic, Chaos-Dwarf Sorcerers, Dark Elf Sorceress, the Marauder Seer's four mark-rituals, and so on) plus the Warlock hired sword, rendered on the unit entry and rolled or chosen in place. All 30 lists are also browsable and searchable in the Rules Reference under a **Magic** category (`spellEntries()` in `rulesIndex.ts`), which previously had no content behind its filter.

**The model rolls in-app, or the player chooses.** Both, side by side, exactly as injuries, advances, rare items and Exploration already work (§1). This is not a new principle; it is the established one applied to one more table.

### 15.1 What the data already tells us

Every claim below is cited from a file in this repo, not from memory. The spell *contents* are not — see §15.6.

| Warband | List named in its data |
| --- | --- |
| Sisters of Sigmar, Witch Hunters | Prayers of Sigmar |
| Ostlanders | Prayers of Taal |
| Cult of the Possessed, Carnival of Chaos, Beastmen Raiders | Rituals (Chaos) |
| Amazons (Mordheim and Lustria) | Rituals (Amazon) |
| Skaven | Magic of the Horned Rat |
| Orc Mob | Waaagh! Magic |
| Undead | Necromantic magic |
| Lizardmen | Lizardmen magic — "the Skink Priest is a Wizard" |
| Hired Swords | Lesser Magic |

Four mechanics fall out of that same data, and they are why this can't be modelled as "one spell, chosen once":

- **Counts vary.** The Amazon priestess "starts with one ritual chosen at random from the list"; the Wizard hired sword "has two spells generated at random from the Lesser Magic list". Starting count is per unit, not global.
- **Advances can grant spells.** The Wizard may "randomly determine a new Lesser Magic spell instead" of taking an Academic skill. So the advance flow is a second entry point into the same picker.
- **Prayers are rolled for in play.** The Sisters' High Matriarch handmaiden gets "+2 to all rolls to see whether her Prayers of Sigmar are granted" — so an entry carries a difficulty, and a model can carry a modifier to it.
- **A model can know a whole list.** A dramatis personae entry "knows all six Prayers of Sigmar" — which also pins that list at six entries, i.e. a D6 table.

### 15.2 Data model

Mirrors skills deliberately. `skillLists`/`skills` is a pattern the codebase, the data files and the unit entry already understand, and magic is the same shape: a set of tables a unit may draw on, plus what it has actually drawn.

```ts
// src/data/spells.json — one entry per list
type SpellList = {
  id: string;                       // 'prayersOfSigmar'
  name: string;                     // 'Prayers of Sigmar'
  kind: 'magic' | 'prayer' | 'ritual';  // drives the label; see §15.4
  die: string;                      // 'D6' — what `roll` below indexes
  source: string;
  spells: Spell[];
};

type Spell = {
  id: string;
  roll: number;                     // its number on the list's die
  name: string;
  // The 2D6 a caster must beat. Null where the entry is not cast against a
  // number at all — do not default it to 0, which would read as "always works".
  difficulty: number | null;
  effect: string;
  source: string;                   // 'TODO: verify vs rulebook p.XX'
};
```

On the unit definition (`HeroSlotDefinition`, and the Hired Sword equivalent):

```ts
spellLists: string[];   // ids into spells.json — empty for a non-caster
startingSpells: number; // 1 for most, 2 for the Wizard, 0 where none
```

On the model (`Hero`, `HiredSword`):

```ts
spells: string[];       // spell ids known — mirrors `skills`
prayerModifier?: number;// e.g. the handmaiden's +2; omitted when zero
spellReductions?: Record<string, number>; // spell id → times lowered by 1 (§15.3.1); omitted when none
```

**Henchmen have none.** No henchmen type in the data names a list, and henchmen advance as a group, which a per-model spell list can't express. If a supplement ever needs it, it goes on the henchmen type explicitly rather than being assumed.

### 15.3 Choosing a spell — roll or pick

One component, `<SpellPicker>`, modelled directly on the injury step (`StepInjuries.tsx`), which already puts a **Roll** button and a picker side by side feeding one handler:

- **Roll** — rolls the list's die via `src/lib/dice.ts`, shows its working ("D6 → 4: *Wings of Doom*"), and applies the result.
- **Choose** — the same list as a picker, for a player who rolled a physical die, or whose group lets you choose, or who is rebuilding a roster that already exists on paper.
- **Duplicates: roll again or lower the difficulty** — see §15.3.1. *(Superseded: this point originally said duplicates re-roll automatically. That was half the rule.)*
- **Nothing is applied without a tap.** No auto-roll on recruitment; a new caster arrives with an empty spell block and a prompt.

Entry points, all reaching the same picker:

1. **Recruitment** — `startingSpells` prompts that many times.
2. **Advances** — both the roster's Record Advance panel and the post-battle wizard's Advances step offer a third option beside Characteristic Increase and New Skill, labelled by list kind ("Prayer", "Ritual", "Spell") and shown only for a caster. Taking one is recorded as a **skill** advance whose detail names the entry: the advance rolled *was* a new skill, and it was spent on a spell. A third `Advance` type would have meant migrating stored data to record something the detail already says.
   The wizard's "*n* of *m* advances recorded" tally counts spells alongside stats and skills — without that a caster could take the spell and still be owed the skill.
3. **The unit entry** — add or remove by hand, for corrections and house rules.

#### 15.3.1 Same spell twice ✅

Raised by a player (issue `2711d406`, 2026-10-31): the app re-rolled every duplicate automatically, but the rule gives a choice. Mordheimer, *Magic*: **"If you get the same spell twice, roll again or lower the spell's difficulty by 1."** The source's editor's ❓ on this sentence points to a rulebook FAQ, which settles it: *"There is no limit to the number of times you can reduce the difficulty of the spell. Of course after 2+ there would be no point. Luckily, you can choose to roll again instead."*

- **A duplicate roll stops and offers both.** "Rolled 3: *Wendala's Maelstrom* — already known." Next to it are two buttons: **Lower to 6+** and **Roll again**. Nothing is applied until the player taps one (§15.3). "Roll again" keeps the re-roll history visible, as before.
- **The exception is when lowering would do nothing.** That covers an entry with no difficulty (`difficulty: null`, e.g. *Spell of Awakening*) and one already at **2+**, where any 2D6 succeeds. Re-rolling is then the only useful option, so the app does it automatically.
- **If every entry is already known,** rolling can only lower a difficulty. "Roll again" is hidden.
- **For a physical die:** the choose list also shows the model's known entries, under "Already known — rolled again?". Each has a **Lower difficulty by 1** action.
- **It applies at every entry point.** The rule says "same spell twice", not "via advance", so it covers recruitment (the Warlock's two starting spells), the Record Advance panel and the post-battle wizard. In the wizard, a known id in `newSpells` *is* the lowering, and `applySpellGains` resolves it at commit, so the draft shape stays the same.
- **It still spends the advance.** It is logged as a `skill` advance whose detail reads "*[spell]* (difficulty −1)". It also counts in the wizard's "*n* of *m*" tally.
- **Storage:** `spellReductions` on `Hero`/`HiredSword` (§15.2). `spells` stays free of duplicates (§15.5). Effective difficulty = printed − lowered − `prayerModifier`. The working is shown ("6+ (7+ lowered by 1)") so the number never reads as a data error.
- **Hand correction:** the unit entry's known row gets an **Undo −1** action. Removing the spell clears its lowering. Removing a lowered-difficulty advance with the §4.2.1 grant option ticked takes off the −1, not the spell.
- ✅ **Repeats and floor (FAQ).** No limit on how many times one spell is lowered, so every further duplicate takes another −1. The only stop is 2+, where the FAQ says there's no point. The app simply stops offering the −1 there; it is not a rule cap.

### 15.4 In the unit entry

Rendered exactly like equipment and skills: its own block on the detail screen, between skills and equipment.

- **Heading follows `kind`** — "Prayers" for a priest, "Rituals" for a Chaos or Amazon caster, "Spells" for a wizard. The app should call the thing what the player's book calls it; a Sigmarite Matriarch does not cast spells.
- **Each entry is an expandable row** like `SpecialRulesList`: name and difficulty collapsed, effect text expanded. A statline block is wrong here — spells are prose, not numbers.
- **Difficulty is prominent**, since it is the number actually needed at the table, set in `tabular-nums` like every other figure (§5.2). Where `prayerModifier` is set, show the effective number and the modifier that produced it, not just the total.
- **Roster rows** show a small caster badge only. The full list belongs on the detail screen; a roster row that expands nine prayers is unreadable at a game table.
- Spells appear in the **rules browser** (§4.8) from the same data, so a spell read on a model and one read in the browser cannot disagree.

### 15.5 Rules the app should enforce

Following §9's standard — enforce only where the mistake is silent and the rulebook is unambiguous:

- **Only a caster may hold spells.** A unit whose definition has an empty `spellLists` gets no block and no picker.
- **A model may only draw from its own lists.** Same shape as the equipment-list rule (§9.3), and the same exception mechanism if a skill ever lifts it.
- **No duplicates.** Enforced at the point of adding. A second copy of an entry is stored as a lowering (§15.3.1), never as a repeated id.
- Everything else — how many spells a model may end up with, whether a house rule lets a priest choose rather than roll — stays a warning at most.

Spells do **not** affect warband rating (§3.2); nothing in the rating formula accounts for them.

### 15.6 Data sourcing — the blocking constraint

The lists in §15.1 are named in the repo. **Their contents are not, and must not be invented.** Per §3.3, stat lines, prices and table entries never come from memory, and a spell's difficulty is exactly as load-bearing as a weapon's Strength. Getting *Wings of Doom* wrong is worse than leaving it blank, because a filled-in table looks finished.

That constraint was lifted by the owner supplying the lists, so structure and contents landed together. What is in the file:

| List | Kind | Casters wired |
| --- | --- | --- |
| Prayers of Sigmar | prayer | Sisters Matriarch, Witch Hunter Warrior-Priest |
| Amazon Rituals | ritual | Serpent Priestess, Priestess |
| Chaos Rituals | ritual | Magister, Beastmen Shaman |
| Nurgle Rituals | ritual | Carnival Master |
| Waaagh! Magic | ritual | Orc Shaman |
| Lizardmen Magic | magic | Skink Priest |
| Magic of the Horned Rat | magic | Eshin Sorcerer |
| Necromancy | magic | Necromancer |
| Prayers of Taal | prayer | Ostlander Priest of Taal |
| Lesser Magic | magic | Warlock (Hired Sword), 2 starting entries |

Every list is a D6 covering 1–6, and all 60 ids are unique — both asserted after generation rather than assumed. Two entries succeed automatically (Spell of Awakening, Children of the Horned Rat) and carry `difficulty: null`; two resolve on a second roll of their own and carry a `subTable`; seven carry `errata` where the source flags a passage as queried or amended by its editors, shown in the expanded row so a contested rule reads as contested.

Three lists carry a `notes` caveat that changes how the model plays rather than how one entry resolves — the Priest of Taal wears no *heavy* armour, Lizardmen magic works like prayers, Lesser Magic is hedge magic. These render under the block heading; leaving them in the data unread would have been the easy mistake.

Every caster in the app now has its list: **13 wired**, and no list is left without a caster.

### 15.7 Build order

**M10**, after photos (§6). It touches the model type, the warband definitions, a new data file, the advance step and the unit entry, so it wants the roster screens stable — but it is independent of §10–§13 and could move earlier if the casting warbands are what the group is actually playing.

---

## 16. Known gaps

Deliberate, with reasons. Kept here rather than in a tracker so the spec and the truth stay in one file.

**Unbuilt sections:** the §12/§13 work, and §17–§21 in full, are gaps by definition and aren't repeated here.


- **Offline.** There is none, by design — data is server-side and the app requires a connection. Asset caching is a separate question, and is handled (§2).
- ✅ ~~**The RLS matrix has never been run with a second account.**~~ Automated since §35.7: `supabase/db-tests/rls-matrix.sql` runs the matrix with several roles in `npm run db:test`, including that a campaign-mate cannot see the owner's BTB objective.
- **`fetchWarbands` selects the full jsonb blob** for the owner's list view. §12.2.
- **Fonts are self-hosted** — Latin woff2 subsets under `/fonts/`, no Google CDN request. §12.4.
- ✅ **The entry bundle is 648 kB across three chunks** (194 kB gzipped; was 1,312 kB / 362 kB at 49 warbands), under Vite's warning. Demo mode is compiled out of production (a build plugin rewrites `isDemoMode()` to `false`), which was what actually dragged every warband file in; names come from `warbandNames.ts` (the warband JSON under a `?names` query, tree-shaken to `id`/`name`); the registry's top-level sort is `/* @__PURE__ */`; Roster and Account are lazy with a signed-in idle prefetch; React/router/Supabase are vendor chunks so a deploy invalidates only the app chunk. §12.4.
- ⚠️ **Pagination is on the two unbounded lists, not everywhere.** The public gallery (24/page) and the admin issue inbox (25/page) load incrementally with a Load more button. Deliberately **not** paginated: campaign members, standings and a user's own warbands are bounded by campaign or account size, and the campaign battle log is left whole because standings derive W/L/D from that same array — paging it would silently show wrong records. Doing the log properly means a separate aggregate query for the record, which is a larger change than the list itself.
- ⚠️ **Gallery paging uses `.range()`, not the keyset cursor §13.4 asks for.** The sort key is `rating`, which changes whenever a warband gains Experience, so a cursor over it is no more stable than an offset — a row can cross the page boundary either way. Neither is exact under concurrent edits and the offset version is much harder to get wrong. The inbox orders by `created_at`, which never changes after insert, so its paging *is* exact. Revisit if the gallery reaches thousands of rows, where OFFSET's cost starts to matter.
- ⚠️ **Gallery search and filter run over loaded pages, not the whole table.** Matching resolves a warband type's *display* name against the local registry ("possessed" finds `cult-of-the-possessed`), which the database cannot do — the column stores the slug. The row count states how many are loaded while more remain, so an empty result reads as "not in what's loaded" rather than "doesn't exist". Server-side search would need the type names denormalised into the table or a search view.
- **Settings (now Account).** The data-file version display is built (§4.6's *Game data* card). The strict-validation toggle is **decided against** (2026-09-25): the app settled on warn-don't-block, and the Warband check already surfaces every issue. The "report a data error" link is superseded by the report button in §4.9, which files to a table with the page and build attached rather than opening a mail client.
- **Static-data versioning.** Every data file has a `schemaVersion`, but nothing compares them across releases, so a corrected weapon price can't announce itself in the changelog. Doing it properly means a build-time diff, not a hand-maintained number.
- ✅ **Exploration results are applied** (§27.2): structured `grants` in exploration.json, confirmed in the wizard, committed to the roster.
- ✅ **Jewelsmith and Merchant's House** (§27.2): sell-or-keep choice, and the Merchant's House double roll.
- ◻️ **Per-scenario page references.** `scenarios.json` cites the chapter (p.85–92); the mordheimer.net dataset has no page numbers, so exact pages need the physical rulebook.
- ⚠️ **Unsplit unit special rules — partly cleared.** The "39 units" this line quoted was never right: a fresh count found **76** units with non-empty `notes`, and most of those weren't missing rules at all — the "to do" badge fires on *any* non-empty note, with no distinction between a genuine unsplit rule and a stale remark. Auditing all 76 against the app's own `racialProfile` field found **26** were flavour text glued to a leftover dev note ("statMaximums null: fill from the X Maximum Profile table if/when sourced") that a *later* pass had already resolved via `racialProfile` without anyone going back to clear the note that prompted it — the badge was firing for a gap that no longer existed. Cleared (14 units) or trimmed to just their real content (12 units); **3 left untouched** because they're genuinely correct — Daemons (Carnival of Chaos's Plague Bearers, Nurglings) and an animal (Kislevites' Trained Bear) have no published Maximum Profile at all, by rule, not by gap. **62 units remain** with a non-empty note, and most of *those* are legitimate flavour or cross-reference text ("Core fighters of the warband", "Use the Marksman equipment list") that the badge over-flags rather than real unsplit rules — the genuine remaining candidates (roughly 20, things like "A warband must include at least one Amazon Warrior" or "Burn the Witch!: hates all models that can cast spells") still want the actual splitting work, which is transcription, not sourcing.
- ✅ **Filled.** This line undercounted the gap — 19 `exclusiveEquipment` entries across 8 warband files (13 unique items, some shared by the three human Mercenary variants) carried a `TODO: verify` `rulesText`, not the 6 named here. Resolved against a local copy of the mordheimer.net structured dataset (`Sourcedata/equipment.json` and the per-warband `Sourcedata/warbandFiles/`), cross-checking each item's *warband-specific* cost against its own equipment list rather than the universal chart — the two aren't always the same price for the same item (Cathayan Silk Cloak is 40gc on Battle Monks' own list, 50gc as a generic core-rulebook item), and every warband-specific cost already in the app's data turned out correct. Two judgment calls, disclosed rather than silently resolved: the Cathayan Longsword's second listed special rule ("Cutting Edge") is verbatim an *axe* rule in the source, clearly a copy-paste error — omitted rather than propagated; and the Cathayan Silk Cloak's rule text was written for "a Mercenary warband" in the source, so it was generalised to "a leader" for a non-Mercenary warband carrying an item of the same name. Also surfaced, not resolved: the Reiklander/Middenheim/Marienburg Hunting Rifle isn't actually on those warbands' own equipment list in the source at all — it's a universal Rare-11 item there (all warbands but Dark Elves) — while this app has always modelled it as a warband-exclusive fixed-price item. The rules content is correct either way; which structure is right is an open question left for a deliberate pass, not decided here.
- ✅ **Hired Sword rating** now uses the rulebook's per-type bonuses. §3.2.
- **Touch targets below 48px** on tabs, Buy, and the rules filters. §5.4.
- **Seven bottom tabs** is one or two more than comfortable on a narrow phone. §4.


---

## 17. Campaign flavour features ✅

**All four shipped** — 17.1 Territory (migration 0020), 17.2 Rivalries (extended to full head-to-head match logs), 17.3 Narrative log (0017), 17.4 Awards. What follows is kept as the as-built record, not a plan.

Four additions to make a campaign read as a story, not just a stat sheet. All four follow §1's non-goal — no automated rules enforcement, warnings only where a mistake is silent — and reuse the existing patterns: campaign-membership RLS (§8.3), the `Campaign`/`CampaignMember` shapes already in `src/types.ts`, and `ConfirmByTyping` (§10.1) for anything destructive.

**Build order as executed:** 17.4 (Awards) → 17.2 (Rivalries) → 17.3 (Narrative log) → 17.1 (Territory). Awards need zero new tables and validate the read patterns; rivalries are read-mostly with one small write; the narrative log is a straightforward new table on a well-worn RLS shape; territory is the only one with real write contention (several players claiming the same thing) and benefits from going last.

### 17.1 Territory control ✅

Built — migration `0020_territories.sql`, `src/api/territories.ts`, `src/hooks/useTerritories.ts`, and the `TerritoryTab` fourth tab on `/campaign`. The open write-contention question resolved as designed below: the map is a **shared, members-writable board** — any member adds a territory or reassigns its holder (no leader-approval step, since it changes hands at the table), and removal uses the §10.1 type-to-confirm panel. `controlled_by_warband_id` is a FK with `ON DELETE SET NULL`, so a departing warband returns its territory to unclaimed rather than orphaning it.

Mordheim's territory rules are themselves campaign-variant and often house-ruled, so the app tracks **who controls what**, not income or effects — matching the treatment Exploration already gets in §16 ("persistent effects ... not fed back ... doing it properly means real fields and a migration, deferred").

```ts
type Territory = {
  id: string;
  campaignId: string;
  name: string;              // "The Wyrdstone Mine", or a player-typed name
  territoryType?: string;    // free text; not validated against a table —
                             // house rules vary the list too much to enumerate
  controlledByWarbandId: string | null;  // null = contested/unclaimed
  controlledSince: string | null;        // ISO date, set on claim
  notes: string;             // income, effects — left prose, same reasoning as §16
};
```

**Schema**

```
territories   id, campaign_id, name, territory_type, controlled_by_warband_id (nullable),
              controlled_since, notes, created_at
```

**RLS** — the same shape as `campaign_events` (§8.3): read follows the parent campaign's rule; insert by any member (claiming or adding a territory); update (reassigning control) by any member, since territory changes hands at the table rather than through a leader approval step; delete by the creator or the leader, as with events.

- `controlled_by_warband_id` is a foreign key, not a free-text player name, so a warband that leaves the campaign or is deleted does not orphan a territory silently — it returns to `null` via `ON DELETE SET NULL`, the same instinct as the 0003 trigger unlinking warbands from standings on leave.

**Screen**

- A new panel on `/campaign/:id`, likely a fourth tab (Log / Standings / Players / Territory) rather than folded into Players — territory is per-campaign state, not per-member.
- A list of territories, each showing its current holder (or "Unclaimed") and a Claim / Reassign action: a simple picker of the campaign's warbands, with no confirm step, since it is non-destructive and any member can reverse it.
- The leader can add and remove entries; the type-to-confirm panel (§10.1) applies to removal, which *is* destructive to campaign state.

✅ **Resolved (as shipped):** claiming is **open to any member** — the territory board is members-writable, consistent with §1: the app records the outcome of a decision made at the table, it does not adjudicate one.

### 17.2 Rivalries / nemesis tracking ✅

Mostly derived rather than new state — `BattleRecord.opponents` already exists (§3.1) — plus one small explicit field for the part that cannot be derived: which rivalry a player actually cares about.

```ts
// Computed, not stored — src/lib/rivalries.ts
type RivalryRecord = {
  opponentWarbandId: string;
  opponentWarbandName: string;
  wins: number; losses: number; draws: number;
  lastBattleDate: string;
};

// The one new field, added to Warband (§3.1)
nemesisWarbandId?: string;   // player-designated; never implied by battle count
```

**Why not a table:** a rivalry's W/L/D is arithmetic over the campaign's existing `battles` rows, matched by warband id because the pre-battle flow already picks an opponent from the campaign roster (§4.3). Materialising it would be a second copy of what the log already holds — the same reasoning that kept `rating` as the only denormalised column (§8.2).

**Schema change:** one nullable column, `warbands.nemesis_warband_id`. No RLS change; it is covered by the existing owner-only warband UPDATE policy.

**Screen**

- A Rivalries card on the warband detail screen and/or the campaign Standings tab: opponents ranked by battles fought, with W/L/D each, computed client-side from the campaign's `battles` array — the same array `useStandingsQuery` already derives W/L/D from (§4.5), so this reuses a fetch that is already happening.
- A "Mark as nemesis" action on any row past a small threshold (2+ battles). Purely cosmetic — a badge on the standings row — so it needs no enforcement and no confirm.

✅ **Resolved (as shipped):** **campaign-scoped**, and extended to a full head-to-head match log per opponent. Cross-campaign rivalry needs a canonical "same person" identity that opponents-as-text cannot guarantee, so it stays out.

⚠️ **Built, but grouped by opponent *name*, not warband id** — because the premise didn't hold. `BattleRecord.opponents` is `string[]`: the names typed or picked in the pre-battle flow, never the opponent's warband id. So `lib/rivalries.ts` groups by that name and tallies W/L/D per opponent, shown as a card per the viewer's own campaign warband on the Standings tab (a rivalry is *yours*, and the log holds every player's battles). The persisted `nemesisWarbandId` is **not built**: there is no id to point at until the battle record starts capturing the opponent's warband id, which is a separate change to the pre-battle flow and its commit. The derived view — the valuable half — is what shipped.

### 17.3 Campaign narrative log ✅

Built — migration `0017_campaign_log_entries.sql`, `src/api/campaignLog.ts`, `src/hooks/useCampaignLog.ts`, and the `NarrativeLog` composer on the campaign Log tab. Each entry may optionally link a recent battle; the author's display name is denormalised onto the row (the way standings denormalise player names) rather than joined per entry; the RLS mirrors `campaign_events` (author-or-leader to remove).

A free-text log distinct from `BattleRecord`: entries between games, side notes, things that happened at the table that are not a win or a loss. The same instinct as `campaign_events` splitting off from the Players tab (§4.5) — battle records are a tally, this is a story, and the two do not want the same screen.

```ts
type CampaignLogEntry = {
  id: string;
  campaignId: string;
  authorId: string;
  authorDisplayName: string;   // denormalised for the list, same reasoning as
                               // StandingsRow (§3.1) — avoids a join per row
  title: string;
  body: string;
  battleId?: string;           // optional link to the BattleRecord it narrates
  createdAt: string;
};
```

**Schema**

```
campaign_log_entries   id, campaign_id, author_id, title, body, battle_id (nullable, FK),
                       created_at
```

**RLS** — identical in shape to `campaign_events` and `battles`: SELECT follows the parent campaign rule; INSERT by any member; UPDATE/DELETE by the author or the leader. `battle_id` is a nullable FK with `ON DELETE SET NULL`, so removing a battle record does not take the narrative with it — matching §10.4's "battles stay, they are campaign history".

**Screen**

- Folds into the existing Log tab on `/campaign/:id`, interleaved chronologically with battle records rather than taking a tab of its own. This is the one place a fifth tab would be one too many, and the Log tab is already "things that happened over time", which a narrative entry is.
- Composer: title, body, and an optional link to one of the campaign's last ~10 battles.
- The drop-cap styling in §5.3 ("used with restraint ... on campaign-log battle narratives") already exists for this — the design language anticipated the feature before it had a table.

**Non-goal:** no rich text and no images. Photos are their own §11 effort with their own storage and moderation cost; this is plain body text, like every other `notes` field in the schema.

### 17.4 Awards & titles ✅

Pure read: aggregates over data that already exists, zero new tables and zero new writes. The safest of the four to build first, because it validates nothing more than a query.

```ts
// Computed client-side or via RPC — src/lib/awards.ts
type CampaignAward = {
  id: string;              // 'most-wyrdstone' | 'longest-streak' | ...
  title: string;           // "Wyrdstone Baron"
  holderWarbandId: string;
  holderWarbandName: string;
  value: string;           // "14 shards found" — pre-formatted, not a raw number,
                           // since each award's unit differs
};
```

Candidates, all derivable from `battles` plus `warbands.rating`:

- **Most wyrdstone found** — sum of `BattleRecord.wyrdstoneFound` per warband.
- **Longest win streak** — consecutive `result: 'win'` in date order.
- **Most battles fought.**
- **Highest rating** — reads the denormalised column directly (§3.2), no computation.
- **Bloodiest** (most models lost) ✅ **and Slayer** (most enemies taken out) ✅ — both now built. They read structured counts the post-battle wizard records — `modelsLost` (derived from the battle's own deaths) and `enemiesTakenOut` (self-reported) — added to `BattleRecord` on the jsonb blob, so no migration was needed and older records read as zero.

**Screen** — a small Campaign Awards card on the Standings tab, beside or above the table. A handful of badges, not a screen of its own, recomputed on every Standings load from the `battles` array already fetched.

**No persistence (for the computed badges):** a computed award is a snapshot of current standings, not an achievement earned and locked in, so nothing needs to survive a warband's stats changing later.

✅ **Resolved** — rather than parse the free-text `casualtiesSummary`, the wizard records structured `modelsLost` and `enemiesTakenOut` counts on `BattleRecord` (jsonb, no migration; older rows read as zero). Bloodiest and Slayer compute from those. The during-battle enemy-OOA tally (§4.3.1 A) feeds `enemiesTakenOut`; deaths at commit feed `modelsLost`.

**Manual honours (added later) ✅** — the computed badges answer "who leads on the numbers"; they can't record the things a group actually hands out at the table — Best Painted, MVP, a one-off title for the bloodiest night. So a second, *persisted* strand sits beside them: **honours a campaign leader grants to a warband by hand.** A new `campaign_awards` table (migration 0027 — `campaign_id`, `warband_id` ON DELETE CASCADE, `title`, optional `note`, `created_by`, `created_at`), on the same RLS shape as territories except **writes are leader-only** (`is_campaign_leader`, `created_by` pinned to the granter against spoofing); every member reads them. The `CampaignHonours` card renders on the Standings tab under the computed "Campaign awards" badges — leaders get a grant form (pick a warband, title, optional note) and a per-honour remove; members see the list read-only. A grant also surfaces in the campaign activity feed ("Honour granted — {title} · to {warband}"). Deliberately named **"Honours"** in the UI so the two award strands — computed snapshots vs. granted distinctions — don't collide. Files: `api/campaignAwards.ts`, `hooks/useCampaignAwards.ts`, `components/CampaignHonours.tsx`.

### 17.5 Cross-cutting notes

- None of the four need new bottom-tab space except optionally Territory — §4 already flags seven tabs as tight (conflict 7). Rivalries and Awards live on screens that exist, and the narrative log folds into an existing tab.
- The RLS pattern is reused twice more (territory, log entries) and is exactly the `campaign_events` one: read by campaign membership, write by member, delete by author-or-leader. Worth extracting into a helper if a fourth table ever needs it, rather than hand-copying a fourth time.
- **Indexes:** add `territories (campaign_id)` and `campaign_log_entries (campaign_id, created_at)` to the same pre-scale-test batch as §8.2's list, since both are read once per campaign-screen load.

---

## 18. Roster & model depth ✅

Three additions that make individual models feel lived-in without touching rating or rules mechanics, so none of them trip §1's non-goal.

### 18.1 Model nicknames & epitaphs ✅

Two small text fields, no new tables.

```ts
// Added to Hero, HiredSword (§3.1)
nickname?: string;       // "One-Eye", shown beside the given name

// Added to Injury (§3.1) — only meaningful when the injury is 'dead'
lastWords?: string;      // epitaph, written at the point of death
```

**Screen:** the nickname is an editable field on the detail screen header, shown in parentheses after the name everywhere the name renders — roster row, print sheet, gallery. The epitaph is a one-line prompt that appears **only** in the post-battle wizard's Dead Models step (§4.3 step 5) when a model is marked dead: the moment it is narratively relevant, rather than a field sitting unused on every living model.

No RLS change (both live in the existing `warbands.data` jsonb) and no rating effect.

✅ **Built**, with one deviation the spec's own storage choice couldn't survive contact with the app. §18.1 puts `lastWords` on the killing `Injury` — but this app **removes** a dead hero from the roster on commit (draftHelpers), rather than keeping him with `status: 'dead'`. There is no model left to hang an epitaph on. So the epitaph is captured in the Dead Models step and folded into the battle's **casualty summary** (`Grukk — "last words"`), where a fallen hero's memory belongs anyway: campaign history, not a roster field. The `lastWords` field is kept on `HeroBattleState` rather than `Injury`. The nickname works as specced — an editable field on the detail screen, shown in parentheses via a single `modelDisplayName` helper on the roster row, the print sheet and the shared roster.

### 18.2 Equipment history log ✅

A per-model append-only log of gear gained and lost, distinct from the `equipment: EquipmentItem[]` snapshot (§3.1), which only ever shows *now*.

```ts
type EquipmentLogEntry = {
  id: string;
  itemName: string;
  action: 'acquired' | 'lost' | 'sold' | 'destroyed';
  date: string;             // ISO date
  context?: string;         // "Found in Exploration", "Sold at half price"
};

// Added to Hero, HenchmenGroup, HiredSword
equipmentLog: EquipmentLogEntry[];
```

**Where it is written:** not a new form — a side effect of actions that already exist (trading post purchase and sale, the post-battle equipment-to-treasury step, dead-model cleanup). Each call site appends one entry instead of asking the player to log anything, matching the wizard's staged-then-committed pattern (§4.3).

**Screen:** collapsed by default under the model's Equipment block, behind a History toggle. Read-only — it is a log, not a field. Renders nothing when empty, so a warband predating the feature stays silent rather than showing an empty box that reads as a fault.

✅ **Built.** `appendEquipmentLog` is called from the three per-model gear write sites on the detail screen — buying onto a model, assigning from the treasury, moving to the treasury — each stamping a dated entry with context ("Bought for 5 gc", "Assigned from treasury"). The Trading Post's own buy/sell is deliberately *not* logged: it moves gear to and from the **treasury**, which has no model to attribute a line to. Dead-model cleanup is likewise moot as a write site, for the same reason 18.1's epitaph moved — the model is removed, so there is nothing left to log against.

✅ **Resolved (as shipped):** left empty to fill forward — matching how `xpThresholds` and `racialMaximums` gaps were closed forward rather than invented. A fabricated history is worse than a short one; the chart renders nothing until there are two real points.

### 18.3 Warband rating over time ✅

Already flagged as a nice-to-have in §4.5. Needs one new table, not a new column — rating already recomputes on every save (§3.2); this keeps the old values.

```
warband_rating_history   warband_id, rating, recorded_at
```

Written by a trigger on `warbands` `AFTER UPDATE OF rating` — append-only, never written by the application layer. Same reasoning as the purge queue in §10.5: a durable side effect belongs in the database, not in every call site that might change rating.

**Screen:** a line chart on the warband detail screen and on the campaign Standings tab (one line per warband).

**RLS:** SELECT follows the same rule as `warbands` SELECT (§8.3) — if you can read the warband you can read its history, reusing `can_read_warband` (migration 0013) rather than restating the branches. **No INSERT/UPDATE/DELETE policy at all**; only the trigger writes it, exactly as §11.2's storage policies omit UPDATE on purpose rather than by oversight.

✅ **Built** (migration 0016). The trigger fires `after insert or update of rating`, guarded by `is distinct from` so a save touching only gold or a name plants no duplicate point. One backfill row per existing warband at its current rating, so a warband with history doesn't start its chart at a single dot today — the honest amount, since the path that led there was never recorded and isn't invented (cf. 18.2). The chart is hand-drawn SVG on the warband detail screen, collapsed under the rating figure and shown only past two points (one is a dot, not a trend) — the same no-dependency choice as the admin signups sparkline.

✅ **The standings-tab comparison view is now built too** — `CampaignRatingChart`, one overlaid line per entered warband, shown on the Standings tab whenever at least two warbands are entered (a lone one has nothing to compare against, and its own detail screen already carries the single-line version, left completely unchanged per the product call to keep that one simple). Two decisions worth recording:

- **Time-based x-axis, not point-index.** Two warbands' ratings change on different battle nights, so the detail chart's `i / (points.length - 1)` index spacing would silently misalign the calendar if reused here — warband A's 3rd point and warband B's 3rd point are not the same date. The comparison chart scales every point by its real `recorded_at` timestamp against one shared time domain instead.
- **A genuine categorical palette, added to the token system rather than hardcoded.** This is the app's first multi-series chart, and the existing single-accent chart style (one ember line) had nothing to reuse. Six new theme-aware tokens (`chart-1`…`chart-6`, `index.css` + `tailwind.config.js`, following the exact pattern `--color-accent`/`--color-verdigris` already set) — muted, "aged ink" hues (gold, slate blue, dusty plum, olive-sage, terracotta, grey-teal) rather than a bright modern chart palette, chosen to avoid any hue already carrying meaning elsewhere (nothing orange/red near ember or blood, nothing blue-green near verdigris) and to fit the Rulebook aesthetic's general avoidance of saturated colour. Colour is assigned by warband *identity* (alphabetical order), never by current rank — a warband's line can't change colour just because someone overtook it. A campaign beyond six entered warbands folds the rest into the existing `ink-faded` token rather than a seventh invented hue, so a large campaign's chart fades out gracefully instead of running out of distinguishable colour; the legend still names every warband regardless. ✅ **Measured, not eyeballed.** `design-sheet.mjs` now checks the chart palette too — against WCAG 1.4.11's 3:1 non-text floor (a chart line is a graphical object, not body text, so 1.4.3's 4.5:1 is the wrong bar) rather than the page background these lines actually sit on (`bg-ink-950` in `index.html`, which the parchment theme redefines to the parchment value — the same background in both themes by construction). All 12 (six hues × two themes) clear it: weakest is chart-1 on Rulebook's parchment at 4.04:1, strongest is chart-1 on Grimdark's near-black at 8.52:1. `npm run design-sheet` fails the build if a future edit drops one below the floor, the same guarantee the rest of the palette already had.
- ⚠️ **The app's first interactive chart.** Shipped static at first — no hover, matching every other chart in the app — then given a hover crosshair + tooltip on request, still no chart library. Built on **Pointer Events, not `mouse*`**, because the app is mobile-first and a mouse-only hover would simply never fire at the table: a mouse tracks continuously (`pointerType === 'mouse'`), a touch only tracks while actively pressed (`pointerdown` + drag, matching common mobile chart UX — tap and drag to scrub, lift to dismiss) rather than eating every scroll-past touch on the tab. The tooltip shows each warband's rating **as of the hovered date via a step lookup (the last point at-or-before that time), never interpolated** between two points — a rating changes on a battle night, not continuously, so guessing at an in-between value would state something the data never claimed. Flips from the chart's left to right edge past the horizontal midpoint so it can't run off either side. The always-visible legend stays, both as the non-hovering state's summary and because colour is never the only way to tell two lines apart.

---

## 19. Social & multiplayer ✅ (RSVPs, gallery comments, announcements and push all built)

**Status:** all four are now **built**. 19.1 Event RSVPs and 19.3 Leader announcements first (migrations 0019 / 0018); 19.2 Gallery comments (migration 0029) and 19.4 Push notifications (migration 0028) shipped last, their costs — moderation, and the project's first server-side sending — finally taken on rather than deferred further.

### 19.1 Event RSVPs ✅

Built — migration `0019_event_rsvps.sql`, `src/api/rsvps.ts`, `src/hooks/useRsvps.ts`. A Going / Maybe / Can't row on each game night's detail screen (self-only writes; tapping your current choice withdraws it), a per-status roster of who's coming, and a `going · maybe` tally on the next-event banner. Names come from the member list the event screen already loads, not a per-row profile join.

Extends `campaign_events`, whose three screens are now built (§4.5), rather than adding a table.

```ts
type EventRsvp = {
  eventId: string;
  userId: string;
  status: 'going' | 'not_going' | 'maybe';
  respondedAt: string;
};
```

**Schema:** `campaign_event_rsvps (event_id, user_id, status, responded_at)`, composite PK `(event_id, user_id)` — one row per member per event, upserted on change.

**RLS:** SELECT follows the parent event's campaign-membership rule; a member may INSERT/UPDATE **only their own row** (`user_id = auth.uid()`), mirroring the self-leave policy on `campaign_members` (§8.3).

**Screen:** a three-button row (Going / Maybe / Can't make it) on `/campaign/events/:id` and inline on the list row. The next-upcoming banner gains a "4 going, 1 maybe" count.

### 19.2 Gallery comments ✅

**Built** — migration `0029_warband_comments`, exactly to the shape below: the table, the signed-in-only-plus-admin SELECT, the any-authenticated INSERT, and the author-or-admin soft-delete UPDATE. A `WarbandComments` section renders on the shared roster (`/rosters/:id`); a signed-out visitor sees a sign-in prompt rather than the thread, and Report files into `issue_reports` (§4.9) so an admin's hide is the same soft-delete write the author can make. The rest is the as-built record.

The riskiest item on this list. Moderation is why §11.5 spent a paragraph narrowing photo visibility to signed-in users, and a comment box is a strictly larger moderation surface than a photo: unbounded free text attached to a resource that anonymous visitors can read.

```
warband_comments   id, warband_id, author_id, body, created_at, deleted_at (nullable)
```

**RLS:** SELECT signed-in only, with no `anon` policy — the same decision as photos (§11.5). The gallery stays anonymously readable for names, types and ratings; comments do not extend that. INSERT by any authenticated user, not only campaign members, since this is the public gallery. UPDATE (soft-delete via `deleted_at`) by the author or an admin.

**Moderation** reuses the `issue_reports` shape (§4.9): a Report action files into the same table with a `context` blob naming the comment, so the existing admin inbox handles it without a second one. Admins get a hide action alongside triage.

✅ **Resolved — built (see status above).** *Original recommendation:* given the moderation cost, and that this is the one feature here with no precedent for a solo-maintained app absorbing ongoing abuse handling, ship RSVPs, announcements and the §17.3 narrative log first. Revisit comments only if the gallery grows past the size where an admin can plausibly handle them by hand.

### 19.3 Leader announcements ✅

Built — migration `0018_campaign_announcement.sql` (two nullable columns on `campaigns`, no new table), the `setCampaignAnnouncement` API, and the `AnnouncementBanner` pinned above the campaign tabs. Reading rides the existing `campaigns_select` policy and writing rides `campaigns_update_leader`, so only a leader can pin or clear it and no new RLS was needed.

A single pinned note per campaign, not a feed — deliberately smaller than a comment system, and a field rather than a table.

```ts
// Added to Campaign (§3.1)
pinnedAnnouncement?: { body: string; postedAt: string; postedBy: string };
```

**Schema:** two nullable columns on `campaigns` rather than a jsonb blob — it is one value, not a collection, so it does not want the `objectives`-style separate table.

**RLS:** covered by the existing leader-only `campaigns` UPDATE policy (§8.3). No new policy.

**Screen:** a banner at the top of `/campaign/:id`, above the tabs, dismissible **per session rather than per account** — it reappears next visit, deliberately, so a leader can always reach the group without anyone building a notification system.

### 19.4 Push notifications ✅

**Built** — migration `0028_push_notifications` (the `push_subscriptions` table + a `reminder_sent_at` marker) and the project's first server-side sending, in the two phases the open question below called for. **Phase 1**, the reminder: a `pg_cron`-driven Edge Function (`send-event-reminders`) finds events ≤24h out and pushes to their Going/Maybe RSVPs, once per event. **Phase 2**, the battle: a second function (`notify-battle-logged`) alerts the campaign's other members. ✅ The database webhook it was written for was never created, so until 2026-11-02 it never fired; it is now called by the `battles_notify` trigger (migration 0063) with only the battle id, and claims the battle through `notified_at` before sending, the same no-secret pattern as the invite push (§38). Both sign Web Push with VAPID and prune dead subscriptions on 404/410. The push handler is a separate file imported into the tuned caching worker (`workbox.importScripts`) so §2's carefully-built SW is untouched; a Settings toggle subscribes per device, honest that iOS needs a Home-Screen install (16.4+). What follows is the plan it was built from.

The largest infrastructure lift here. The PWA groundwork (§2) supports it, but nothing in the stack sends anything today. Two triggers are worth having: an event within 24 hours, and a campaign-mate reporting a battle. Both read data that already exists.

**Requires:** a service worker push handler (new — the current worker is caching-only, §2), a `push_subscriptions` table (`user_id`, `endpoint`, `keys`; one row per device), and a server-side sender, which this project has never had — every write today comes from the client (§8.4). A Supabase Edge Function driven by `pg_cron` for reminders and by a `battles` insert webhook for the second case is the natural fit, consistent with the pg_cron precedent set by the purge job (§10.5).

✅ **Resolved — built (see status above).** *Original open question:* this is meaningfully bigger than everything else in §17–§20 combined: the first server-side compute the project has needed, against every other feature being schema, RLS and client screens. **Scope it last, and scope the reminder case only at first** — that needs no inbound trigger, just a cron job reading `campaign_events`, whereas the battle-reported case needs a database webhook wired to the function: a second moving part, and a second thing to debug at a distance.

---

## 20. Utility ✅

### 20.1 Standalone dice roller ✅

No schema, no RLS, no persistence — a component, not a feature with state.

**Screen:** a small persistent control opening a picker: die type (D3 / D6 / D66 / 2D6 / D100), count, modifier. Shows the result large and keeps a short in-memory history for the session, cleared on navigation. Reuses `src/lib/dice.ts`, already built for spells, injuries, advances and exploration (§15.3) — a UI wrapper around an existing utility, not new roll logic.

**Reachable from anywhere.** Beyond the `/dice` route, a floating dice button (`src/components/DiceButton.tsx`) stacks directly under the nav tour's `?` in the top-right corner and opens the same `DiceRoller` in a dismissible overlay (backdrop / X / Escape) — so a house-rule roll never means leaving the screen you're on. Public, like the route it mirrors.

**Why it is separate** from the roll-or-pick pattern elsewhere: every other roller in the app is scoped to a table and writes its result into a model. This one writes nothing. It is for a house rule or a moment the app does not model, which is exactly why it needs no state.

✅ **Built** at `/dice`, reached from a card at the top of the Rules screen rather than a floating button — §4 already flags seven tabs as tight, and the roller is a reference companion, so it belongs with the reference. Public, since a roller behind a login is useless at a table. `lib/dice.ts` gained one primitive, `rollDie(sides)`; the die set is D3/D6/D66/2D6/D100 with a count control where the type leaves it open and a modifier on the total (both hidden for D66, which is a table index, not a sum). History id is derived from the list inside the state updater rather than a counter, so a double-tap can't collide on a React key — the bug the first cut shipped and browser testing caught.

### 20.2 Warband comparison tool ✅

Read-only and client-side: pick two warbands and render their `ProfileBlock`s (§5.3) side by side, with a rating / gold / composition summary above.

**Screen:** a new route, `/compare?a={id}&b={id}`, reachable from the warband list (shown once you own two). No new tables — each id resolves through `useSharedWarbandQuery`, the same RLS-gated path the read-only roster uses, so it works for your own warbands, a campaign-mate's and any public one, and a private warband you can't read shows the same "unavailable" message opening it directly would. ✅ **Built.** Each side reports its load and RLS outcome independently, so one unreadable warband doesn't blank the other; a summary row (rating, gold, model counts) sits above the two rosters, which stack on a phone and sit side by side from `sm` up.

### 20.3 "What can I afford" filter ✅

A client-side filter on data already loaded — no schema, no query change. A toggle on the trading post list, filtering the fetched catalogue against the warband's current gold. For rare items, which carry a price *range* rather than a fixed price (§4.4), the filter uses the range's minimum, since the actual price is not known until it is rolled. ✅ **Built** as a checkbox above the Common/Rare tabs in `EquipmentShop` (so it also covers the buy-from-detail-screen flow). An item whose price can't be computed — a null cost, or a "4× base weapon price" multiplier `parseBasePrice` reports as 0 — is never hidden, since hiding something you might afford is worse than showing one you can't. Verified against a warband drained to 42 gold: items over 42 dropped, the rest stayed.

### 20.4 Guided nav tour ("how-to") ✅

A **?** button in the app's top-right corner that, on tap, runs a click-through tour: it highlights each navigation control in turn and says in a sentence what that tab does — Home, Warbands, Battle, Trading, Campaign, Rules, Account — with a Next button to step along and a dismiss to leave. Onboarding for a first-time visitor who lands on a screen of unlabelled-ish tabs and doesn't yet know the app's shape.

- ✅ **No schema, no RLS, no persistence beyond a localStorage flag** (`mordheim.navTourSeen`) — a UI feature, the same class as §20.1–§20.3. Built as `components/NavTour.tsx`, mounted once in the app shell beside the report button.
- ✅ **Drives off `components/navItems.tsx`**, the single list both `BottomNav` and `SideNav` render from, so the tour can never describe a tab the nav doesn't have (or miss one it does). Each item carries a one-line `help` string beside its label/icon, and both navs tag their links with `data-nav-to` so the tour locates the live control.
- ✅ **Coachmark, not a dependency.** A full-screen overlay whose spotlight is a transparent box over the target with a `0 0 0 9999px` box-shadow — the highlighted control shows through the dimmed backdrop — and a card positioned from `getBoundingClientRect()`. No library.
- ✅ **Two navs, one tour.** Below `md` the card sits above the bottom bar; at `md`+ it sits beside the sidebar rail, keyed off the same breakpoint the navs swap at. It spotlights whichever copy of the nav is actually visible (the hidden one measures as zero).
- ✅ **Auto-offer once, re-openable forever.** It runs itself the first time a signed-in player reaches the app (the localStorage flag suppresses it after), and the **?** reopens it on demand.
- ✅ **Resolved: the ? floats fixed top-right**, mirroring the bottom-anchored report button, per the owner's "right top corner" request — not a header slot, which the `BackHeader` sub-screens lack.
- Verified in the browser both ways: on desktop it auto-ran and stepped through all seven tabs with the spotlight tracking the rail, Done set the flag and the **?** returned, and reopening worked; on a 375px phone the card sat above the bottom bar with the tab spotlit.

---

## 21. Bigger swings ✅

**All three shipped** — 21.1 per-model photos (migration 0015), 21.2 custom warband builder (clone-and-rename, 0021, made shareable in 0022), 21.3 scenario generator. Kept as the as-built record.

Kept separate because each was a different order of magnitude from §17–§20 and deserved its own scoping pass.

### 21.1 Per-model photos ✅ — built

Specced in §11 and **now built** (migration 0015): heroes, hired swords and henchmen groups each carry a portrait, cropped 1:1 against the group shot's 3:2, wired into the roster rows, the detail screens and the printed sheet (§4.1.1). Listed here only because it appeared on the original wish-list; §11.6 carries the remaining photo work, which is the iPhone/HEIC path and the storage quota check.

### 21.2 Custom / house-rule warband builder ✅ (clone-and-rename)

**Shipped in the narrow clone-and-rename scope below** (migration 0021). A custom type is a whole `WarbandDefinition` cloned from a built-in one with its name and limits reassigned — never new stat lines or prices — stored as jsonb in `custom_warband_types` (owner-scoped RLS) and resolved through a runtime `customById` map in `warbandRegistry`, so the factory, roster, health check and rules reader read it exactly like a bundled type. The New Warband picker lists a user's custom types under "Your custom types". Reads are open to everyone (migration 0022) — a custom type holds no personal data — so a campaign-mate or an anonymous public-page visitor can resolve a shared roster built on one; the foreign type is fetched by id and registered on demand where another player's warband is rendered (shared roster, battle opponent), and writes stay owner-only. Remaining gap is cosmetic: warband *lists* that show only a type name still show the raw id for a custom type not yet loaded. The from-scratch builder below remains out of scope.

The largest undertaking on any list so far, and **in tension with the project's core discipline**. §3.3's sourcing rule — "populate from the rulebook ... do not generate stat lines, prices, or table entries from memory" — exists precisely because the data is curated rather than user-authored. A builder inverts that: every custom warband is unverified by construction, and the racial-maximums, equipment-list and weapon-limit machinery (§9, §3.2) all assume a `WarbandDefinition` that came from `warbandRegistry.ts` rather than from a form.

If pursued, **scope narrowly first.** A "custom" type that clones an existing warband's slot, equipment and racial-maximum structure — clone-and-rename, not build-from-scratch — is a far smaller lift and sidesteps most of the sourcing-integrity problem, because the numbers are still ones the rulebook printed, merely reassigned. A true from-scratch builder with custom stat lines and costs is a different and much larger feature, and wants its own spec document rather than a subsection here.

### 21.3 Scenario generator ✅

Built — `src/data/scenarioWeights.json` and `src/lib/scenarioSuggest.ts`, wired into the pre-battle screen as a "Suggest a scenario" button. A weighted pick (a group plays some scenarios far more than others, so not a uniform roll), respecting a per-scenario `minCampaignBattles` gate so a story scenario can't be suggested before the campaign has earned it. It only ever fills the field the manual picker fills — the player keeps or changes it.

Smaller than it sounds, and fits the roll-or-pick pattern exactly (§1, §15.3): a picker feeding the existing pre-battle screen (§4.3), not a new subsystem.

```ts
type ScenarioWeight = {
  scenarioId: string;           // from scenarios.json (§3.3)
  weight: number;               // relative selection weight
  minCampaignBattles?: number;  // gates late-campaign scenarios (e.g. a finale)
};
```

**Where the weighting lives:** a new static `scenarioWeights.json` beside `scenarios.json`, not user-editable. Scenario weighting is inherently a design choice rather than something with a rulebook page to cite, so this file's `source` field says **"app design choice"** rather than a page reference — and says so honestly, which is the point of that field.

**Screen:** a "Suggest a scenario" button beside the existing picker, rolling a weighted pick and showing it with its page reference. It fills the same field the manual picker fills and is never auto-applied, matching §1: no outcome is applied without the player choosing it.

**Widened to the full catalogue (§24.1).** The picker (`components/ScenarioPicker.tsx`, shared by pre-battle, solo and `/map`; the post-battle Battle Info step and the Rules Reference's Scenarios chapter reuse its `ScenarioFilterFields`) lists all 101 catalogued scenarios grouped by source, with Setting and Source as dropdowns of tick boxes (`ui/CheckDropdown` — custom, since `<select multiple>` is Ctrl-click on desktop and inconsistent on phones; the button summarises All / None / the one / "3 of 5", closes on Escape or a tap outside; all ticked by default; stored as the ticked-*off* ones so a setting or source added to the catalogue later shows up ticked) and Players as a dropdown — laid out flat on `/map`, behind a disclosure in the pre-battle and solo forms; the current pick stays listed even when a filter would hide it. The suggester draws from exactly what the picker shows, minus what doesn't fit the game (`fitsGame`): a multiplayer-only scenario in a 1v1, or one written for a warband (the `Warband - …` tags, mapped to warband type ids; "Chaos" read as any Chaos-aligned type) that neither side is playing. Non-core scenarios draw at `otherWeight` (0.25) — about half of unfiltered suggestions stay core. When nothing fits, it says so rather than silently doing nothing. Where a game is being set up (pre-battle, solo), the filter also offers **"only scenarios that fit this game"**, so the player can see the exact list the suggester draws from. The filter is remembered per viewer (`hooks/useScenarioFilter.ts`, localStorage, guarded — a blocked store just starts from "any"; stale values reset to "any"), one filter shared by the pickers; `/map` and solo start on Skirmish unless that filter hides it (`defaultScenarioId`). The Rules Reference's Scenarios chapter reuses the filter fields (`ScenarioFilterFields`, its own remembered filter) and lists the 101 entries under a sub-heading per source. The battle log still stores scenarios by name; catalogue names are unique (repeated titles disambiguated by source, then author), and the core nine keep their plain names.

---

## 22. Suggested sequencing

Roughly by lift × risk, cheapest first.

| # | Item | Why here |
| --- | --- | --- |
| 1 | ✅ §20 Utility — dice roller, comparison, afford-filter | Built. No schema at all |
| 2 | ✅ §17.4 Awards, ⚠️ §17.2 Rivalries | Built. Awards full; rivalries grouped by opponent name (no persisted nemesis — opponents are text, not ids) |
| 3 | ✅ §18.1 Nicknames & epitaphs | Built (epitaph in the battle log, since dead heroes leave the roster) |
| 4 | ✅ §21.3 Scenario generator | Built (`scenarioWeights.json` + `scenarioSuggest.ts`; weighted "Suggest a scenario" in the pre-battle flow, gated on campaign progress) |
| 5 | ✅ §20.4 Guided nav tour ("how-to") | Built (`NavTour.tsx`; coachmark over the shared nav list, auto-once then ?-reopenable) |
| 6 | ✅ §17.3 Narrative log, ✅ §19.3 Announcements | Built (migrations 0017/0018; both on the campaign_events RLS shape) |
| 7 | ✅ §18.3 Rating history | Built (migration 0016; detail-screen chart, plus the standings-tab comparison chart) |
| 8 | ✅ §19.1 Event RSVPs | Built (migration 0019; Going/Maybe/Can't per game night, banner tally) |
| 9 | ✅ §18.2 Equipment history | Built (the three per-model gear write sites) |
| 10 | ✅ §17.1 Territory | Built (migration 0020; the write-contention question resolved as a shared members-writable board — see §17.1) |
| 11 | ✅ §19.2 Gallery comments | Built (migration 0029); moderation reuses the existing issue_reports inbox |
| 12 | ✅ §19.4 Push notifications | Built (migration 0028); the project's first server-side sending, two Edge Functions |
| 13 | ✅ §21.2 Custom warband builder | Built in the clone-and-rename scope (migration 0021; owner-scoped, resolved via a runtime registry map). From-scratch remains out of scope |

Done so far: per-model photos (§21.1, migration 0015), all of §20 Utility (dice roller, comparison, afford-filter — row 1), and the whole campaign-collaboration set that built on the §4.5 events UI — the scenario generator (§21.3), narrative log (§17.3, migration 0017), leader announcements (§19.3, 0018), event RSVPs (§19.1, 0019) and territory control (§17.1, 0020). Row 13 (§21.2 custom warband builder) is now done in its clone-and-rename scope (migration 0021); rows 11 (gallery comments, migration 0029) and 12 (push notifications, migration 0028 — the project's first server-side sending) are now done too. Also landed outside this table: the full magic expansion (§15 — 30 lists, all warband casters wired, spells browsable in the Rules Reference), the self-hosted fonts (§5.2 / §12.4), the shared design-system UI kit (§5), and a set of table/QoL tools — a campaign activity feed, head-to-head match logs, shareable warband cards, in-battle injury rolls, and a per-warband legality/health check.

---

## 23. Admin analytics & growth insight ✅ (DB-derived layer built; PostHog client and reverse proxy shipped)

_Renumbered from the drafted §17 because the feature-expansion block (§17–22) landed first; the one dangling "§17" reference in §16 (which meant §4.9's report button) has been fixed. This is a top-level section in the shape of §11/§13 — it carries a data model, migrations and a build order, not just a screen description. The screen work in §23.5 extends the existing admin back-end at §4.9._

**Status:** the DB-derived layer (§23.1–§23.6) is **built** — migration 0025 (acquisition capture, the extended `admin_stats`, the funnel/cohort/activity/acquisition RPCs, indexes) and the admin growth panels, now living on `/admin/overview` (§4.9 revised). §23.7 (PostHog) now has its **client-side integration built** — privacy-scoped, direct-to-host — and the Cloudflare reverse proxy built too (`/lantern/*`); §23.8's tagged-links step is external link hygiene. The rest is the as-built record.

The app crossed into organic growth — a Discord-driven influx (11 users in 6 days, all word-of-mouth). The admin screen (§4.9, `admin_stats()`) answers **how much exists**: players, warbands, campaigns, battles, a 30-day signup series, warband-type distribution. It cannot answer the two questions growth actually raises: **where do users come from, and where do new users stall or leave.**

Two layers, and the order matters:

- **§23.1–§23.6 — DB-derived insight.** Everything here is aggregate SQL over tables the app already owns, in the same `SECURITY DEFINER`, admin-gated family as `admin_stats()`. No third party, no bundle cost, no new privacy surface. **Build this now.**
- **§23.7 — Behavioural analytics (PostHog). Client and proxy built.** It answers only what SQL genuinely can't — session-level funnels, replay, retention curves without hand-maintained queries. Held until the DB layer was in; the client-side integration has since shipped, privacy-scoped, and routed through a first-party Cloudflare Worker proxy on the production domain.

**Principle** (an extension of §3.3's discipline to metrics): derive from owned data first; reach for a third-party processor only for questions the database cannot answer. A metric computed from your own rows is verifiable and free; one shipped to an external tool is neither.

### 23.1 What's missing today

`admin_stats()` and `admin_user_overview()` (§4.9) give counts, last activity, and a signup series. The gaps, each a question a growing app needs answered:

| Missing | Question it leaves unanswered |
| --- | --- |
| Activation funnel | Of everyone who signs up, how many create a warband? Enter a campaign? Run a battle? Where do they stall? |
| Retention cohorts | Of the users who joined this week, how many are still active next week? Are the 11 sticking or evaporating? |
| Activity time series | Signups are counted, but not warbands created or battles logged per day — arrival is not the same as use |
| Time-to-activation | How long from signup to first warband, to first battle? |
| Rolling growth | The 7-day number was counted by hand. It should be on the screen |
| Acquisition source | Is it actually Discord? Nothing captures where a signup came from (§23.4) |

### 23.2 Metrics to add

| Metric | Source (all owned tables) | Marker |
| --- | --- | --- |
| Activation funnel | `profiles`, `warbands`, `campaign_members`/`warbands.campaign_id`, `battles` | ✅ |
| Retention cohorts | `profiles.created_at` × activity signal (§23.3) | ✅ |
| Activity series (battles/day, warbands/day) | `battles.created_at`, `warbands.created_at` | ✅ |
| Time-to-activation (median) | `profiles.created_at` vs first `warbands`/`battles` row | ✅ (0050) |
| Rolling new users (7/30-day) | `profiles.created_at` — extend `admin_stats()` | ✅ |
| Acquisition channel | new capture, §23.4 | ✅ |

The **funnel definition** is the lever, so pin it explicitly. Proposed stages, each strictly narrowing:

1. **Registered** — a `profiles` row.
2. **Created a warband** — distinct `owner_id` in non-deleted warbands.
3. **Entered a campaign** — owns a warband with `campaign_id IS NOT NULL` (the stronger engagement signal — "linked a warband" over "joined by code and did nothing").
4. **Ran a battle** — distinct `reported_by` in `battles`.

The interesting number is the drop between 1→2 and 2→4. If Discord users register and never build a roster, the onboarding is the problem, not acquisition.

### 23.3 Data model & SQL

New RPCs, same pattern as §4.9: `SECURITY DEFINER`, first line asserts the caller is in `admins`, returns aggregates and counts only — never row data, email, jsonb, or objectives (§23.6). At current scale these run live; no materialised views needed until §23.8 says so.

**Extend `admin_stats()`** with rolling counts (cheap, additive):

```sql
-- inside admin_stats(), add to the returned json:
--   new_users_7d,  new_users_30d,  new_users_prev_7d  (for a delta arrow)
select
  count(*) filter (where created_at >= now() - interval '7 days')                    as new_users_7d,
  count(*) filter (where created_at >= now() - interval '30 days')                   as new_users_30d,
  count(*) filter (where created_at >= now() - interval '14 days'
                     and created_at <  now() - interval '7 days')                    as new_users_prev_7d
from profiles;
```

**Activation funnel** — one row per stage, ordered, with a count:

```sql
create or replace function admin_activation_funnel()
returns table (stage text, ordinal int, n bigint)
language sql security definer set search_path = public as $$
  -- assert admin first (see admin_stats); omitted here for brevity
  select 'registered', 1, count(*) from profiles
  union all
  select 'created_warband', 2, count(distinct owner_id)
    from warbands where deleted_at is null
  union all
  select 'entered_campaign', 3, count(distinct owner_id)
    from warbands where deleted_at is null and campaign_id is not null
  union all
  select 'ran_battle', 4, count(distinct reported_by) from battles;
$$;
```

**Retention cohorts** — signup week × weeks-since, % still active. "Active" needs a definition; the cleanest single signal is a logged battle, but that undercounts roster-only sessions, so union it with a warband edit:

```sql
-- activity = a battle reported OR a warband updated, in the window.
-- Reuse admin_user_overview's canonical last_activity if it has one rather than
-- redefining "active" twice; confirm warbands.updated_at moves on roster edits.
create or replace function admin_retention_cohorts(weeks int default 8)
returns table (cohort_week date, weeks_since int, cohort_size bigint, active bigint)
language sql security definer set search_path = public as $$
  with signup as (
    select id as user_id, date_trunc('week', created_at)::date as cohort_week
    from profiles
    where created_at >= now() - make_interval(weeks => weeks)
  ),
  activity as (
    select reported_by as user_id, date_trunc('week', created_at) as wk from battles
    union all
    select owner_id,    date_trunc('week', updated_at) from warbands where deleted_at is null
  )
  select s.cohort_week,
         (extract(week from a.wk) - extract(week from s.cohort_week))::int as weeks_since,
         count(distinct s.user_id) over (partition by s.cohort_week)       as cohort_size,
         count(distinct a.user_id)                                         as active
  from signup s
  join activity a on a.user_id = s.user_id and a.wk >= s.cohort_week
  group by s.cohort_week, weeks_since;
$$;
```

**Activity series** — extend the existing 30-day signup series into a small multi-metric daily series (signups, warbands created, battles logged) so one query feeds one chart:

```sql
create or replace function admin_activity_series(days int default 30)
returns table (day date, signups bigint, warbands bigint, battles bigint)
language sql security definer set search_path = public as $$
  with d as (
    select generate_series(current_date - (days-1), current_date, '1 day')::date as day
  )
  select d.day,
    (select count(*) from profiles p where p.created_at::date = d.day),
    (select count(*) from warbands w where w.created_at::date = d.day and w.deleted_at is null),
    (select count(*) from battles  b where b.created_at::date = d.day)
  from d order by d.day;
$$;
```

**Time-to-activation** — return medians (in hours) alongside the funnel or in `admin_stats()`:

```sql
percentile_cont(0.5) within group (order by extract(epoch from (first_wb - signup))/3600)
-- first_wb = min(warbands.created_at) per owner; signup = profiles.created_at
```

**Indexes.** These queries scan by timestamp and group by owner. Fold into the §8.2 pre-scale index set: `profiles (created_at)`, `warbands (owner_id, created_at)`, `battles (reported_by, created_at)`. Trivial at today's volume; add before the §13 scale test, not after.

### 23.4 Acquisition capture — the one new write path

✅ **Follow-up in §26.7 (built):** verify capture is actually firing, and add an optional self-reported source on the register form.

Referrer is the only thing SQL can't reconstruct after the fact, so it must be captured at signup and never after. Two hard truths shape the design:

- **Referrer headers are unreliable for exactly your channel.** Discord's client, mobile apps and many redirects send an empty or generic `Referer`. So `document.referrer` alone files most Discord arrivals as "direct/unknown" — the opposite of what you want to learn.
- **The reliable signal is a tagged link.** A `?ref=discord` (or UTM) on the links you actually post is unambiguous and survives app-to-app navigation. This makes it a first-class recommendation, not a nicety:
  - Tag the link on the mordheimer.net Tools page referral and anything posted in the Discord channel (`?ref=discord`, `?ref=mordheimer`).
  - Add a `ref` param to the invite share links (§8.5 already builds WhatsApp/Discord share cards — have them carry `?ref=share-whatsapp` / `?ref=share-discord`).
  - Once OG unfurling ships, the shared roster links are the main spread vector — tag those too.

**Capture, client-side at the register screen:** read `utm_*` and `ref` from the URL and `document.referrer`; classify into a small closed set (`discord`, `whatsapp`, `reddit`, `mordheimer`, `share`, `organic_search`, `direct`, `other`); persist once on profile creation. Store the **host and channel, not the full referrer URL** — a full URL can carry a path or query that leaks context, and the classified channel is all the screen needs.

**Migration `0025_acquisition.sql`** — nullable columns on `profiles`, written once and never updated:

```sql
alter table profiles
  add column acquisition_channel     text,            -- classified, closed set
  add column acquisition_ref         text,            -- the raw ?ref / utm_source, if any
  add column acquisition_host        text,            -- document.referrer host only
  add column acquisition_captured_at timestamptz;
-- No backfill: everyone before this ships is acquisition_channel = null ('unknown').
-- Say so on the screen rather than guessing.
```

**RLS.** No new read exposure. A user must not read anyone's acquisition fields — including their own — and the breakdown is admin-only: surface it through `admin_acquisition_breakdown()` (counts per channel, last N days), never by selecting the columns. The write happens in the same insert/RPC that creates the profile, so no client `UPDATE` path is opened.

### 23.5 Screen changes (extends §4.9)

New panels on **`/admin/overview`** (the admin screen was split into sub-screens — see the revised §4.9), all behind the same shared gate (§4.9.1), all reading the RPCs above:

- **Growth** — the rolling 7/30-day number with a delta against the previous period (the thing counted by hand), plus the retention cohort grid (weeks down, weeks-since across, cell = % active). This is the single most useful addition.
- **Funnel** — the four stages as a horizontal bar, each labelled with count and the drop-off % from the prior stage.
- **Acquisition** — channel breakdown for the last 30 days, with "unknown" shown honestly as its own bar (it will dominate until §23.4's tagged links have been live a while).
- **Activity** — the multi-metric daily series (signups / warbands / battles), replacing the single signup sparkline.

Reuse the existing chart path rather than adding a charting dependency — bundle discipline (§12.4, §16) applies to the admin screen too, even though it's behind a login.

### 23.6 What stays out (unchanged discipline)

The §4.9 exclusions hold without exception: no email addresses, no roster data jsonb, no BTB objectives, no per-user row access. Everything here is counts and aggregates. Acquisition channel is the one new per-user field and it is admin-aggregate-only, never surfaced to the user or to other members. Owner-only objectives are the whole reason that table is separate (§8.3); an analytics feature that reads them would undo it.

### 23.7 Behavioural analytics (PostHog) — client and reverse proxy shipped ✅

The client-side integration is built and privacy-scoped, and ingestion runs through a first-party Cloudflare Worker proxy (below). Configured by `VITE_POSTHOG_KEY` / `VITE_POSTHOG_HOST` and a no-op in every build when they're unset — a dev or self-host without a project just runs, nothing throws.

**Why it's a real tool and not a duplicate.** PostHog answers what the DB layer structurally can't: session-level funnels, where in a flow a user hesitates or rage-clicks, retention curves without hand-maintained SQL, and session replay to actually watch a confused new user. It is a different question from "how many rows exist".

**As built — one narrow, enforced surface.** `src/lib/posthog.ts` is the whole surface through which telemetry can leave the app, and it enforces the shape rather than trusting each call site — the reverse of the PostHog setup wizard's default of arbitrary `posthog.capture()` calls on a default export:

- **Off the first-paint bundle (§16).** `posthog-js` loads via a dynamic `import()` — its own chunk — triggered from a post-paint effect (the first SPA pageview via `usePageviews`), never during render.
- **Anonymous, event-names-only (§3.3 applied to telemetry).** `autocapture: false`, session replay off, manual pageviews carrying the **path only** (the query string is stripped so a `?join=…` can't ride along), `person_profiles: 'identified_only'`, `localStorage` persistence (no tracking cookie), `respect_dnt`, and a hard no-op under Do-Not-Track or demo mode. Identify is by the **opaque Supabase user id with zero properties** — never the email or display name the wizard's `personProperties` attached, which was the one genuine privacy defect it shipped and is now removed.
- **A closed event union.** Nine curated events (`warband_created`, `battle_committed`, `campaign_created`, `campaign_joined`, `campaign_selected`, `campaign_invite_shared`, `warband_campaign_assignment_changed`, `warband_visibility_changed`, `issue_report_submitted`) with scrubbed properties — enums, counts and booleans, never a name or free text. A typo or a casually-added event is a compile error, not silent drift.
- **A `before_send` backstop.** Runs on every outgoing event: strips query strings from the URL autoprops PostHog attaches to *everything*, and — because error tracking is enabled (`capture_exceptions`, console errors excluded) — redacts exception message text while keeping the error type and stack, which are code, not data.

This realises the original scope: pageviews + named product events mirroring the §23.2 funnel, reconcilable against the DB funnel, and no firehose of autocaptured clicks — event discipline is what keeps the free tier free. (Names landed as `campaign_joined`/`campaign_selected` rather than the drafted `campaign_entered`.)

**The reverse proxy ✅.** On `mordheimmanager.net`, both the app (`src/lib/posthog.ts`) and the landing page send analytics to **`/lantern/*`** on our own domain; `worker/index.js` forwards `/lantern/static/*` to `eu-assets.i.posthog.com` (the SDK's lazy scripts, edge-cached for an hour) and everything else to `eu.i.posthog.com`, and `wrangler.toml` routes `/lantern/*` through the Worker first. The path is deliberately unremarkable — blocklists catch `/ingest`, `/analytics`, `/track`, `/posthog`. Nothing sent changes (consent gating, the closed event union and `before_send` still run in the browser first); the proxy strips cookies and **forwards the visitor's IP** (`CF-Connecting-IP` → `X-Forwarded-For`, dropping any client-sent value) so PostHog can derive approximate location — the owner's call (2026-09-25), and already disclosed in the Privacy Policy for consenting visitors. Check PostHog's *Discard client IP data* project setting is off, or it drops the IP anyway. Dev and previews run no Worker, so they keep talking to the configured host directly. A same-origin `NetworkOnly` rule keeps the service worker off `/lantern/`. Residency is EU end to end. Still worth setting: per-product billing caps in PostHog as a backstop.

**Privacy surface / residency (open).** The gallery is anon-readable (§8.1) and the community is heavily European, so any client-side tracker touches GDPR. The current posture — anonymous, cookieless (`localStorage`, no cookie), DNT-respecting, PII-free — is the lightweight path that likely avoids a consent banner; the EU-vs-US host choice (residency) is settled by which `VITE_POSTHOG_HOST` is configured and rides on the reverse-proxy work above.

### 23.7.1 Consent gating ✅

The §23.7 "likely avoids a consent banner" posture was revised: analytics is non-essential under EU ePrivacy, so PostHog now loads **only after explicit opt-in**. One shared decision (`localStorage['mordheim.analyticsConsent']` = `granted` / `denied` / unset) is read by both the React app and the static landing page, so a choice on either surface settles it everywhere; Do-Not-Track and demo mode force "off, no banner".

- **The gate.** `initAnalytics()` returns null unless `analyticsAllowed()` (configured, not demo, DNT off, `granted`), so every `capture`/pageview/identify is blocked until consent — and because the guard returns before the init promise is cached, accepting later proceeds normally. A runtime `subscribeConsent` reactor starts analytics without a reload on accept (and fires the pending pageview), and opts PostHog out on revoke.
- **The surfaces.** `ConsentBanner` (equal-weight Accept/Decline, links to the Privacy Policy) mounts at the app root; an **Analytics** toggle on the Account screen changes the choice anytime (shown for signed-out users too, since analytics is anonymous). The landing page's previously-unconditional PostHog snippet is now gated on the same key, with a matching vanilla banner and a footer **Cookie settings** link. Files: `lib/analyticsConsent.ts`, `components/ConsentBanner.tsx`, the `AnalyticsSection` in `SettingsScreen.tsx`, and the inline gate in `public/landing.html`.

This is what makes the §23.9 database-side signup alert the right call rather than a client event: a declined banner means no analytics, but still a row.

### 23.8 Build order

1. ✅ **Tagged links first (§23.4)** — share cards are tagged; tagging posted links stays an operator habit (§26.8). — zero code in the app, pure link hygiene, and every day untagged is acquisition data lost forever. Tag the mordheimer.net referral, the Discord posts, and the §8.5 share cards.
2. ✅ **Migration 0025** — acquisition columns + the register-screen capture and classifier.
3. ✅ **The RPCs (§23.3)** — funnel, cohorts, activity series, rolling counts, acquisition breakdown. Add the §23.3 indexes in the same migration.
4. ✅ **Admin panels (§23.5)** — growth, funnel, acquisition, activity.
5. ◻️ **Fold into the §13 scale test** — the cohort and funnel queries are `group by` over the whole user table, exactly the kind of thing that's instant at 50 rows and slow at 5,000. Measure them on the seeded dataset (§13.2) before assuming they hold.
6. ✅ **PostHog client (§23.7)** — shipped after the above: privacy-scoped, direct-to-host, a closed nine-event union plus pageviews.
7. ✅ **PostHog reverse-proxy (§23.7)** — route ingestion through the Cloudflare Worker on a non-obvious path; settles the ad-blocker and residency questions.

### 23.9 Signup alerts (Slack) ✅ (migration 0031; Vault secret set)

A "someone registered" ping to a Slack Incoming Webhook — the ops counterpart to the §23.2 funnel, deliberately **server-side** rather than a PostHog event. Since §23.7 analytics is now consent-gated (§23.7.1), a client-side signup event would miss everyone who declines the banner, be lost if the tab closes before it flushes, and leak the webhook URL to the browser. A row is written on every signup regardless of consent, so the trigger fires from the SQL layer instead — the same layer that owns the §10.5 purge and §19.4 reminders.

**As built (migration 0031).** Two triggers around one shared, Vault-backed poster:

- **`on_signup_notify_slack`** — `AFTER INSERT ON profiles`. The profile row is created 1:1 with the user by `handle_new_user()` (0001), so this is exactly "a new account exists". Message: *🎲 Nieuwe registratie: {display_name}*.
- **`on_email_confirmed_notify_slack`** — `AFTER UPDATE OF email_confirmed_at ON auth.users`, guarded to the `NULL → set` transition so it alerts once, at confirmation only. Message: *✅ Registratie bevestigd: {display_name}* (name read from the profile row). With e-mail verification off, the first alert is the whole story; with it on, you see both the attempt and the confirmation.

**Three enforced properties.** (1) The webhook URL is a **secret in Supabase Vault** (`slack_signup_webhook`), read by name, never in the repo. (2) The message carries the **display_name, never the e-mail** — enough to know *that* someone joined without shipping e-mail addresses to Slack, which keeps the Privacy Policy honest. (3) `notify_slack_signup()` is **async (`pg_net`) and cannot raise** — the whole body is exception-swallowed and a missing secret/extension just no-ops, so a Slack outage can never fail or slow a registration. `pg_net`/`supabase_vault` are enabled defensively, mirroring 0014's pg_cron guard, so the migration applies even where they're absent.

**Operator setup (one-time, not in the migration):** `select vault.create_secret('https://hooks.slack.com/services/…', 'slack_signup_webhook');`. Test with `select public.notify_slack_signup('🎲 Test …');`. Alerts stay dormant until the secret exists.

**Alternative not taken.** A Database Webhook → Edge Function → Slack would allow richer messages (warband counts, buttons) with the URL as a Function env-var, at the cost of more moving parts. The pure-SQL trigger was chosen for the same reason the rest of this layer is SQL: fewer parts, and it's the layer already owned.

### 23.10 Weekly usage report (Slack) ✅ (migration 0055 applied; Vault secret set)

_Extends §23 and reuses the §23.9 poster. Same discipline: SQL-owned, `pg_cron`-scheduled, `pg_net`-async, counts only._

Every **Sunday 19:00 Europe/Amsterdam** one Dutch Slack message summarises the week that just ended, every number with a delta against the week before (`▲ n` / `▼ n` / `＝`). It answers "how did last week go?" without opening `/admin`, from owned tables only, never PostHog. Sections with nothing to say still render with zeroes: a quiet week is information, and a missing line looks like a bug.

```
📊 *Mordheim Manager — week 40* (zo 27 sep 19:00 – zo 4 okt 19:00)

*Groei*
• Nieuwe registraties: 8 (▲ 1)  ·  bevestigd: 8
• Totaal accounts: 58

*Activiteit*
• Actieve spelers: 20 (▲ 7)
• Warbands aangemaakt: 12 (▼ 10)  ·  waarvan eerste warband: 7
• Battles gelogd: 1 (▼ 1)
• Campagnes aangemaakt: 0 (▼ 1)  ·  campagne-joins: 2 (▲ 2)

*Activatie (cumulatief)*
Geregistreerd 68 → warband 55 (81%) → campagne 18 (33%) → battle 16 (89%)

*Herkomst nieuwe accounts*
organic_search 8

*Aandacht*
• Nieuwe issue reports: 1 (▲ 1)  ·  open totaal: 1
```

_(Real figures for week 40, computed read-only against production with the report's logic inlined. 0055 is applied; the database-side preview needs the SQL editor, since the functions are not executable by other roles.)_

**Definitions (pinned).**
- **Week** = Sunday 19:00 → Sunday 19:00 local, aligned to the send moment so consecutive reports tile exactly. Labelled and keyed by the ISO week (Monday) its closing Sunday belongs to. Activity after 19:00 on a Sunday, the usual game night, lands in next week's report: counted once, a week later.
- **Active player** = a distinct user with any dated activity in the window: a visit day (`user_visits`), a warband created, a roster edit (`warband_edits`), a battle reported, a campaign joined, an RSVP, a comment. These are the event sources of `_user_activity()` (0052) minus signup itself, in one helper, `_active_players(from, to)`. Not `user_last_seen()` (§26.1): that is a single latest timestamp, so it can't say who was active in the *previous* window, which the deltas need. Roster edits come from the edit log, never `warbands.updated_at` (overwritten per change).
- **First warband** = owners whose earliest warband, soft-deleted ones included as in 0050, was created in the window.
- **Campaign joins** = memberships whose `joined_at` falls in the window, excluding the creator's own row.
- **Funnel** = the four §23.2 stages, cumulative and all-time; each percentage is against the previous stage.
- **Acquisition** = the captured §23.4 channel of this week's signups; `unknown` renders as *onbekend*.

**As built (migration 0055).**
- `notify_slack(secret, text)` generalises 0031's poster: same body, secret name as a parameter, returns whether a request was queued. `notify_slack_signup()` is now a thin wrapper, so the signup triggers are unchanged.
- `_activation_funnel()` and `_acquisition_breakdown(from, to)` hold the counting bodies; `admin_activation_funnel()` and `admin_acquisition_breakdown()` keep their admin gate and output shape and call them. The report cannot call the `admin_*` RPCs: under `pg_cron` there is no `auth.uid()`, so `is_admin()` would raise.
- `weekly_usage_report_text(week_start date)` is a pure builder with no side effects, so it can be run by hand to preview.
- `send_weekly_usage_report(p_force boolean default false)` is what cron calls. Two UTC entries (`0 17 * * 0` = 19:00 CEST, `0 18 * * 0` = 19:00 CET) plus a local-hour guard let exactly one through. `usage_report_log` (one row per `week_start`, deny-all RLS) makes a double-fire or retry harmless, and a row is written only when the message was actually queued, so an unconfigured webhook doesn't use up the week. `p_force => true` resends on purpose.
- `pg_cron` is guarded as in 0014, so the migration applies where it's absent.

**Properties (enforced).** (1) **Counts only** (§23.6): no names, e-mail, warband or campaign titles, jsonb, or objectives — stricter than the signup alert, which names the player. (2) **Not client-reachable**: `EXECUTE` revoked from `public`/`anon`/`authenticated` on every function above, so nobody can read admin aggregates through `rpc()` or spam the channel. (3) **Never fails noisily**: the poster swallows errors and a missing secret is a no-op. (4) **Once per week**, via `usage_report_log`.

**Operator setup (one-time, not in the migration).**
```sql
select vault.create_secret('https://hooks.slack.com/services/…', 'slack_report_webhook');
-- preview (last full Sun→Sun window):
select public.weekly_usage_report_text((date_trunc('week', now() at time zone 'Europe/Amsterdam') - interval '7 days')::date);
-- send now:
select public.send_weekly_usage_report(p_force => true);
```
A separate secret by default, so the digest can live in its own channel; for the same channel, store the same URL under both names.

**Left out, on purpose.**
- **Top events.** The draft read them from `app_events`, but no such table exists: §26.4.3's events (`warband_created` with `is_first`, onboarding clicks) go to PostHog only (`src/lib/posthog.ts`), which is consent-gated and so not a complete count. Add the section if and when an owned event table is built.
- **Mord Hive split.** Once the shared project gains a `system` column, split each count by it and render two blocks. Single-system for now, marked `-- TODO system split` in the builder.

### 23.11 Slack delivery check ✅ (migration 0072)

_Closes the gap in §23.9/§23.10's "never fails noisily": it also never failed **visibly**._

`notify_slack()` returns true as soon as `pg_net` has *queued* the POST; Slack's answer lands later in `net._http_response` (kept ~6 h) and nothing read it. So a dead webhook looked sent: from 2026-10-11 the weekly report was logged in `usage_report_log` every Sunday while Slack answered `404 no_team` (the URL pointed at a workspace that no longer existed). Found and fixed 2026-11-09 by creating a new webhook for the report channel.

**As built (migration 0072).**
- `slack_deliveries` (deny-all RLS) — one row per POST: the `pg_net` request id, the secret name, an `is_alert` flag, and once checked the HTTP status, error and `failed`.
- `_slack_post(secret, text, is_alert)` is the poster; `notify_slack(secret, text)` keeps its signature and calls it with `is_alert = false`, so every caller (signup triggers 0031, issue trigger 0071, weekly report 0055) is covered without changes.
- `check_slack_deliveries()`, `pg_cron` every 15 minutes (`check-slack-deliveries`): copies Slack's answer onto each delivery; non-2xx, a `pg_net` error or timeout, or no answer after 2 hours counts as failed. Per failing secret it posts **one** alert — *⚠️ Slack-webhook `…` werkt niet: n bericht(en) niet afgeleverd (HTTP …)* — through the first *other* configured webhook (`slack_issues_webhook` → `slack_signup_webhook` → `slack_report_webhook`). Rows are kept 90 days.

**Properties.** (1) **No ping-pong**: alert deliveries are flagged and never trigger alerts, so two dead webhooks can't alert each other forever. (2) **Same safety as 0031**: the poster and the checker swallow errors; nothing blocks a signup or an issue report. (3) **Not client-reachable**: `EXECUTE` revoked from `public`/`anon`/`authenticated`.

**Not changed.** `usage_report_log` still records a week once it is *queued*, so a failed digest isn't resent automatically; the alert says which webhook broke, and after fixing it `select public.send_weekly_usage_report(p_force => true);` resends last week. With only one webhook configured there is nowhere to alert; the failure is still recorded in `slack_deliveries`.

---

## 24. Battlefield generator — the map ⚠️ Beta

_Part of the solo-play beta (the `/solo` collection, oracle and NPC roster are separate and not yet specced here). The generator itself is the one piece with a public front door and a design worth recording: `/map` — `MapGeneratorScreen.tsx`, `lib/solo/battlefield.ts`, `components/solo/BattlefieldMap.tsx`. It is **public** (no auth guard), works signed-out with generic terrain, and lays the board out from your owned pieces once you sign in._

A standalone board suggester: pick a scenario and a table size, get a suggested layout **drawn as an old cartographer's map**. It is the roll-or-pick discipline (§1, §15.3, §21.3) applied to terrain — a *suggested* board, never a prescribed one. Nothing is placed on the real table by the app; the note under every map reads "Move the pieces to fit the terrain you own." An app-original convenience, not a rulebook table transcribed.

### 24.1 The generator (`lib/solo/battlefield.ts`)

`generateBattlefield(seed, scenarioId, opts)` is **deterministic from a seed** — "Re-roll board" just draws a new seed, so a board is reproducible and the render never flickers between passes. A tiny mulberry32 PRNG (`rng`), no dependency.

- **Measured in inches, not cells.** The board is `widthIn × depthIn`, any of 2′/3′/4′ on each axis, and every downstream measurement — footprints, margins, the map's decoration — is in those inches. There is no grid; a real 4″ tower is 4″ on the board.
- **Density budget** — about one piece per square foot of table (`pieceBudgetFor`), the common wargaming guideline, so a 2′×2′ board isn't crowded and a 4′×4′ isn't bare. A placed river spends one of those slots.
- **Owned terrain at real footprint.** With a signed-in player's terrain library, pieces are placed at their stored `width×depth`, quantity-expanded (capped), shuffled, and rejection-sampled into non-overlapping spots (`place`/`overlaps`, 60 attempts, then skipped). Signed-out or with an empty library, it falls back to anonymous building blocks so the board is never empty.
- **One continuous river.** River-shaped water is merged into a single meandering feature rather than scattered puddles — a piece counts as river if it's *named* one (intent wins) or, failing that, is long-and-thin (`isRiver`). The river is only as long as the pieces owned: it spans the board when there's enough, else runs from one edge or floats mid-board, with `startAtEdge`/`endAtEdge` recording which ends meet the boundary. Ponds (non-river water) stay separate pieces.
- **Deployment zones from the actual scenario rules — for the core nine.** `deploymentZones` encodes the real Mordheim setups in inches — the 8″-of-opposite-edges default, Street Fight's 6″ short ends, Defend the Find / Surprise Attack's central defender box, Breakthrough's central defender + one attacking edge — not a generic split. Suggested placements, same caveat: move to fit.
- **Every other scenario gets a generic board from its tags.** The catalogue (`scenarioCatalog.json`, 101 scenarios imported from the mordheimer.net dataset by `scripts/import-scenario-catalog.mjs`; `lib/scenarioCatalog.ts`) carries tags but no deployment data, so `genericZones` reuses the core patterns by scenario type, first match wins: *Traverse the Board* → a crossing warband within 8″ of one end, the opposing one holding the middle third, an unfilled `exit` strip at the far end (along the long axis); *Attacker/Defender* → the Defend the Find box-and-frame; more than two warbands → a corner each (roles `a`–`d`, a quarter of the short side square, bottom-right filled last so the compass stays clear on three); otherwise opposite edges. `opts.players` (2–4) is offered only where the scenario plays multiplayer. The board records `scenarioId` and `players`, and `BattlefieldBoard` puts a note under a generic map: which layout, that it's generic, what the tags say is in play but undrawn (NPCs, hazards, turn limit, reserves, low visibility…), and a link to the full rules.
- **Markers derive from the scenario data, not a second list.** For the core nine, whether to drop wyrdstone shards or an objective/treasure marker is read out of `scenarios.json` text (`needsWyrdstone`/`needsObjective`) — the §3.3 single-source-of-truth discipline, so adding a scenario can't silently forget its counters. For the rest it's the tags: *Wyrdstone Tokens* → shards, *Treasure* / *Objective* / *Objective Building* → one central marker labelled Treasure or Objective.

```ts
type Battlefield = {
  width: number; depth: number;          // inches
  pieces: PlacedTerrain[];               // category + footprint + legend index
  rivers: RiverFeature[];                // one joined feature; edge/float flags
  markers: Marker[];                     // objective | wyrdstone, from scenario data
  zones: Zone[];                         // per-scenario deployment, in inches
  seed: number;
};
```

### 24.2 The design — an old cartographer's map (`BattlefieldMap.tsx`)

The board renders as a single inline SVG whose `viewBox` **is the board in inches**, so one component draws any table size and the decoration scales with it: a unit `u = min(W,D)/100` sizes every stroke and glyph, so a 2′ board and a 4′ board read the same, just larger. This is the same hand-drawn-icon ethos as the rest of the app (§4.8's lucide note is the *exception* that proves it) — every symbol is drawn geometry, no icon font, no images.

- **Parchment ground** — a radial vignette from `parchment` to `parchmentEdge`, a desaturated `feTurbulence` paper grain at low opacity, and a double ink border (heavy outer, hairline inner).
- **A hand-drawn ink wobble.** Terrain and rivers are pushed through a seeded `feTurbulence` + `feDisplacementMap` (`mm-wobble`, seeded off `field.seed`), so lines waver like pen on paper and every seed wobbles differently. Labels, legend badges and the compass sit *outside* the filter so text stays crisp.
- **Per-category map symbols**, each a little cartographer's glyph rather than a coloured box: buildings as hatched roof blocks, forests as clustered trees (trunk + canopy on a grid), water as a rounded pool with rippling wave lines, hills as nested contour arcs with hachure ticks, barricades/palisades as a fence line with cross-stakes (so a thin footprint still reads as a barricade, not a wall-shaped building). Unknown categories fall back to a faint block.
- **The river, drawn like a river.** A smoothed quadratic path with a darker bank stroke under a lighter water stroke and a dashed centre line. Ends that meet a board edge are **clipped flush** to the boundary (the ink layer is clipped to the play field, turning a butt-cap overshoot into a clean straight cut, as if the river flows off the table); ends that stop short get a **rounded tip** (a bank-coloured disc drawn *under* the body so only a clean cap shows — not a lollipop ring).
- **Shaded deployment zones** under the terrain — translucent fills in per-role colours (attacker/defender/A/B), dashed outlines, italic serif labels — and **numbered legend badges** keying each named piece and the river to the ordered list printed below the map. A **compass rose** anchors the corner.

### 24.3 The one deliberate departure from §5

The map keeps a **fixed parchment palette in both themes** — it does *not* re-theme for dark mode like everything else in §5.5. That is on purpose: a map is a physical object you'd unroll at the table, and a dark-mode map reads as a screenshot of an app, not a map. The palette lives as a local `C` constant in `BattlefieldMap.tsx` rather than as CSS tokens precisely so it can't be swept up by the theme system. This is the only screen that opts out of the two-theme rule, and the reason is the same one that makes the whole screen worth its own section: the artefact *is* the feature.

### 24.4 Status & remaining work

Shipped as **Beta** (badge on the header). The generator and its map are complete and public, for all 101 catalogued scenarios — exact for the core nine, generic (and labelled so) for the rest; a scenario's real deployment can be hand-coded into `deploymentZones` one at a time, from the source magazines, and it then stops being generic. `/map?scenario=<id>` preselects one (the Rules Reference links there). What's noted for later, in `battlefield.ts`'s own header: **fords, bends and bridges** where a river crosses a road or another piece — today the river is drawn as one clean meander and the player reconciles crossings by hand, consistent with the "move the pieces" contract. The rest of the solo-play beta (`/solo` setup, the NPC oracle, the model/terrain library editors) is real but out of scope for this section, which covers only the map.

---

## 25. Warband rules reference screen ✅

> **Provenance.** Built directly from an incoming design brief that called itself "§5.4 — Warband Rules Screen (reference view)," with a reference implementation at a shared artifact link and its own decision log (nine numbered items, five resolved, four left open with defaults). That number collides with this document's own, unrelated §5.4 ("Readability & responsive rules"), so the built record lives here instead, at the next free top-level number — the design brief's content is folded in below rather than kept as a separate file.

### 25.1 Purpose & scope ✅

A **read-only reference** view of one warband type — background, rules, roster shape, skills, equipment, every unit's full profile — answering "how does it work, what choices do I have, how does it play" without opening the roster builder. Keyed off the warband **definition**, not an owned roster, so it needs no account: reachable from a "browse warbands" picker and from deep links, and it works signed out like the rest of the Rules Reference (§4.8).

**Not the roster builder.** Every relevant section can end with a **Build this warband →** CTA into the existing creation flow with the type preselected.

**Route: `/rules/warbands/:warbandSlug`.** The design brief's own default (`/warbands/:slug`) was checked against this app's actual route table and rejected: `/warbands/:warbandId` is already the guarded roster screen (§4.1), so a second, public route at the same shape would collide. Nesting under `/rules` also puts it in the correct family — a public reference screen belongs beside the rules browser, not beside the accounts-only roster list.

### 25.2 Data source — real fields, not the brief's idealised ones ⚠️

The brief's JSON shape (`playstyleSummary`, `archetype`, a `choiceOfWarriors` object, a `skillAccess` matrix, structured `equipmentLists.categories`) does not match what `WarbandDefinition` (§3.1) actually stores. Per §3.3's sourcing discipline — render what the data provides, never fabricate — every section below is either **derived from a real field** or **omitted**, never invented to fill a gap the brief assumed would exist:

| Brief's field | What's actually rendered |
| --- | --- |
| `background` (separate prose field) | The `specialRules` blob's own lead-in, split out by `parseWarbandSpecialRules` (already used by the older per-warband rules page, §4.9's sibling) |
| `playstyleSummary` / `archetype` | **Derived, tier 2 of the brief's own fallback chain** (§5.4.5: "derive a structural blurb … else hide"). `deriveWarbandPlaystyle()` recombines only data already on the definition — hero/henchmen type counts, the first one or two named special rules quoted verbatim, whether a Hero casts, whether skill access runs uniformly wide or uniformly narrow — into one or two sentences, e.g. *"3 Hero types and 3 Henchmen types, shaped by Military discipline and Marksmanship."* Returns null (hidden, not a generic filler line) when a warband has neither heroes nor henchmen types to describe. No mechanic or number is stated that the data doesn't already carry. Tier 1 (an authored field) still doesn't exist — trivial to switch on later without schema churn, per the brief's own §5.4.15 item 7, since this tier only runs when tier 1 is absent |
| `choiceOfWarriors.units[]` | `heroSlots` + `henchmenTypes`, with each unit's `maxCount` rendered in the rulebook's own recruiting idiom ("Must include 1", "0–2", "Any number") |
| `skillAccess` matrix | `heroSlots[].skillLists`, checked against the five standard list keys |
| `equipmentLists[].categories` | `equipmentLists` resolved through the existing `resolveEquipmentItem` / `groupByCategory` helpers (§9.3) — the same resolver the treasury and shop already use, so a price shown here can't disagree with a price shown anywhere else |
| `statMaximums` | Resolved through `resolveStatMaximums`/racial-profile lookup (§3.1), not read raw — a unit with no racial profile and no per-unit override correctly renders `—`, never a fabricated zero |

### 25.3 Screen structure ✅ — matches the brief, built against real data

Single **long anchored scroll** with a **sticky, scroll-spy jump-nav** (`IntersectionObserver`-driven, a band near the top of the viewport decides the "current" section), in the brief's canonical order — Background → Special Rules → Choice of Warriors → Skill Access → Special Skills (conditional) → Equipment → Heroes → Henchmen → footer CTA — with sections that have nothing to show (no `background`, no warband-specific skill list) omitted outright rather than rendered empty, matching the brief's own §5.4.14.

- **Header band** — blackletter title, a provenance chip pair (source + grade, resolved through the existing `getWarbandProvenance`, §3.1) in the app's `verdigris` token rather than the brief's proposed gilt/gold (this app has no gold token — §5.1 deliberately spends its accent on one colour), a key-facts strip (starting gold, size range, hero cap), and the CTA.
- **Special Rules — boxed callout, keyword-triggered.** The brief's open item #8 ("keyword allowlist vs render-all-plain") is resolved here as allowlist: a rule whose name or text matches a small pattern (hatred, animosity, stupidity, fear, magic/spell/prayer, mount, "may never …") gets a left-bordered callout; everything else stays plain. Matches the brief's stated default.
- **Skill Access — chip cards only, no ruled matrix table, at every width.** The brief's own resolved decision (§5.4.15 item 2): a responsive grid of per-hero cards, each a filled chip per available list and a struck-through muted chip per unavailable one, is the **single rendering at all sizes** rather than a second visual dialect for a phone-width matrix. A `Special` chip links down to the Warband Skills section when a hero draws on one of the warband's own lists.
- **Statline — the existing §5.3 block, unmodified**, with the maximums row **always shown beneath it**, per the brief's resolved item #4: a number per cell, or `—` where the race has no ceiling — never a zero implying a cap that was never published.
- **Background — collapsed on phone, open on tablet+.** The brief's resolved item #3, built with the existing `<640px` / `≥768px` breakpoint convention rather than new ones.

### 25.4 Visual & token treatment ✅ — the brief's tokens, translated to this app's real names

The brief specified an abstract token set (`--raised`, `--accent`, `--on-accent`, `--border-strong`, `--verdigris`) assuming a CSS-variable design system with those exact names. This app's actual token layer (§5.1, `tailwind.config.js`) uses different but semantically identical names — `ink-900`/`bg-parchment-raised` for raised surfaces, `ember`/`blood` for the accent (resolved per theme, §5.5), `on-accent`, `verdigris`, `border-ink` for the statline's heavy rule. The screen was built entirely against **this app's real classes**, never the brief's literal variable names, which don't exist in this codebase. Grimdark is the default theme app-wide (§5.5), matching the brief's stated default; the screen sets no colour of its own.

### 25.5 What the brief's decision log resolved, and what changed on contact with real data

The brief's own §5.4.15 listed five resolved decisions and four open ones (route/section-number, `playstyleSummary`/`archetype`, the special-rules boxing trigger, and the relationship to warband-compare). All five resolved items were built as specified. Of the four open ones: route was decided for this app's actual constraints (§25.1), `playstyleSummary`/`archetype` now runs the brief's own tier-2 derive fallback (§25.2), the boxing trigger uses the stated default allowlist (§25.3), and the relationship to §20.2's warband-compare tool is **left separate**, matching the brief's own stated default — no CTA between the two was added.

### 25.6 Status ✅

Built and wired: the route, the New Warband screen's `?type=` preselect for the CTA, and the Warbands tab's Rules panel (a searchable "Choose a warband…" picker, replacing a plain `<select>`, since a picker at 49 warbands needs to be searchable the same way §4.1's own type picker already is).

✅ **The two pages are consolidated.** The older per-warband rules page — an inline render inside `RuleDetailScreen`, reachable at `/rules/warband-:id` — is retired. Its ids are still generated by §4.8's search index (so search and the chapter accordion still find every warband by name), but `RuleDetailScreen` now redirects a `warband-*` id straight to this screen (`/rules/warbands/:id`) instead of rendering a competing, thinner view. The old view's dedicated `WarbandRosterDetail` component, left with nothing left to render, was removed rather than kept dormant.

## 26. Growth follow-ups — admin accuracy, onboarding, acquisition ✅

_Drafted 2026-09-25 from a read of the live admin screens (Overview + Players) at 47 players / 85 warbands / 45 battles / 6 campaigns. Amends §4.9.2, §4.9.4 and §23.4 where noted (each carries a pointer back here); everything else is new._

**For Claude Code — read first.**
- Items marked **report-only** are audits: produce findings with file/line references, make no edits in the same pass.
- ❓ marks a genuine open decision or a fact this spec could not verify from the screenshots. Each carries a reasoned default; use the default unless Evin has overridden it.
- §4.9.7 governs every admin change here without exception: no email addresses, no roster jsonb, no battle/event content, no BTB objectives.
- Migration numbers: use the next free number after the latest in `supabase/migrations/`. Every new admin RPC is `SECURITY DEFINER`, asserts `admins` membership on its first line, and returns counts/metadata only.

### 26.1 Players — "Last seen" must not say "never" for active users ✅ _(amends §4.9.4)_

**Observed.** On `/admin/players`, 22 of 47 rows show Last seen = `never`, including users with recent edits — one row has 65 edits in 30 days and a last edit 9 days ago, but Last seen `never`. A user who edited a warband 9 days ago was plainly seen 9 days ago.

**Likely cause** ✅ (confirmed, §26.10): the Last seen value reads a column (e.g. `profiles.last_seen_at`) that was introduced after most users signed up and is only written going forward. Pre-existing users stay `null` until their next tracked visit. Claude Code: confirm the source of the column in `admin_user_overview()` and when it was introduced.

**Fix — derive at read time, don't rewrite history.** Compute last seen in the RPC as the latest of every signal we own. Postgres `greatest()` ignores nulls:

```sql
greatest(
  p.last_seen_at,                                   -- the tracked value, if any
  (select max(w.updated_at) from warbands w
     where w.owner_id = p.id),                      -- includes soft-deleted: an edit is still a visit
  (select max(b.created_at) from battles b
     where b.reported_by = p.id),
  p.created_at                                      -- signing up is being seen
) as last_seen
```

Because `created_at` is a floor, `never` can no longer occur. Remove the `never` rendering branch rather than keeping it as dead UI.

**One definition, used everywhere.** "Active · 7D" (22) and "Online today" (8) on Overview must use this same value, or the Players list and the Overview tiles will disagree. ✅ Answered in §26.10. Claude Code: report how `admin_stats()` currently computes both. Default: extract the expression into one SQL function `user_last_seen(uid uuid) returns timestamptz` (`stable`, `security definer`, not granted to `anon`/`authenticated`) and call it from `admin_user_overview()`, `admin_stats()` and the §23.3 retention query.

**Sorting.** Sort by Last seen uses the derived value. With the floor in place there are no nulls, so no `nulls last` special case.

**No backfill migration.** The read-time derivation makes one unnecessary, and it keeps `last_seen_at` meaning exactly "tracked visit" rather than a mix of real and reconstructed values.

### 26.2 Players — sticky player column on mobile ✅ _(amends §4.9.4)_

**Observed.** On a phone the Players table is wider than the screen. Scrolling right to read Battles / New 30d / Edits 30d / Last seen / Last edit scrolls the player name away, so no row can be attributed to a player.

**Fix.**
- The first column (player name + "joined …" line + ADMIN badge) is `position: sticky; left: 0` inside the table's horizontal scroll container, with an opaque background from the existing surface token (never transparent, or the scrolled cells show through) and a `z-index` above body cells.
- The header row is `position: sticky; top: 0` within the same container. The top-left header cell is sticky on both axes and sits above both.
- Separate the sticky column with a 1px right border using the existing rule/border token. **No gradient or shadow fade** — the same class of decoration was tried and removed in Mord Hive for mobile fragility (see ways-of-working).
- Cap the sticky column at ~40% of viewport width; long names (`Benjamin Allen (Firehon12)`) wrap to two lines rather than widening the column.
- Verify at 360px and 412px widths, in both themes, with the admin tab strip visible.

### 26.3 Auth health — diagnose accounts that sign up but never get in ✅

**Observed.** Two accounts with near-identical names (`G4bri3l`, joined 24d ago, 0 warbands; `G4br3l18`, joined 21d ago, 3 warbands, 1 campaign). The pattern — older account empty, newer account active — is what a failed confirmation, a lost password or a login error looks like from the outside. Several other zero-warband accounts may be the same failure, not disinterest.

**26.3.1 Admin diagnostic fields.** Extend `admin_user_overview()` (list + detail) with metadata read from `auth.users`:

| Field | Source | Why |
| --- | --- | --- |
| `email_confirmed` | `auth.users.email_confirmed_at is not null` (boolean only) | An unconfirmed account can't sign in; this separates "blocked" from "left". |
| `last_sign_in_at` | `auth.users.last_sign_in_at` | Distinguishes "signed in, did nothing" from "never got in". |

These are booleans/timestamps, not email addresses, so §4.9.7 holds. The email itself is never selected.

Surface them on the player detail screen, and as an **Overview attention badge**: "Unconfirmed accounts: N" (same pattern as open issues / purge queue in §4.9.1).

**26.3.2 Auth flow audit — report-only.** The app moved domains (subdomain → `mordheimmanager.net`), which is exactly when auth redirects break. Check and report:

1. Supabase **Site URL** and **Redirect URLs allow-list**: do confirmation and reset links point to the current production domain? Any leftover old-domain or preview entries?
2. **Confirmation email**: does the link land on a route that completes the session and shows success, or on a blank/404/generic page?
3. **Sign-in while unconfirmed**: what error does the user see? Is there a "resend confirmation email" action?
4. **Password reset**: does a reset route exist end-to-end (request → email → set new password → signed in)?
5. **Sign-up with an already-registered email**: what does the user see? (Supabase can return a success-shaped response here by design; the UI must still point them to sign-in/reset.)
6. **Rate limits / SMTP**: is the project on Supabase's built-in email sender (low hourly limit, easily hit during a signup spike) or custom SMTP?

After Evin reviews the report, fixes follow as a separate pass.

**No automated duplicate detection.** Matching accounts reliably needs email comparison, which is out of bounds for admin functions. Similar display names are a hint for Evin to follow up by hand, not something to compute.

### 26.4 Onboarding — get new players to their first warband ✅

**Observed.** About 8 of 47 accounts have 0 warbands. In §23.2's funnel that is the drop between stage 1 (registered) and stage 2 (created a warband). §26.3 may explain part of it; the rest is onboarding.

**26.4.1 First-run landing.** After a sign-in where the user owns zero non-deleted warbands, land them on warband creation rather than Home. ✅ Answered in §26.10. Claude Code: confirm the create-warband route and whether a post-auth redirect hook already exists.

- **Exception:** if the user arrived through a campaign join code or invite link, finish that flow first, then continue into warband creation with the campaign pre-selected. ✅ Answered in §26.10 (code-entry only). Report whether a join-by-link path exists or joining is code-entry only.
- This applies only while the user has zero warbands. Once they have one, sign-in lands on Home as usual.

**26.4.2 Empty-state Home.** With zero warbands, Home leads with one primary card: a short line on what the app does and a single "Create your first warband" button. Secondary content (Discord link §4.10, rules reference) stays below it. No carousel, no multi-step tour.

**26.4.3 Measure it.** Emit via the existing `track.ts` → `app_events` (not PostHog-only, per §23.7's split):
- `onboarding_first_warband_shown` / `onboarding_first_warband_clicked`
- `warband_created` already exists ✅ (it did; `is_first` added); if not, add it with `{ is_first: boolean }`.

Success means the §23.2 stage 1→2 ratio rises for cohorts that sign up after this ships. Read it on the Overview funnel; no new panel needed.

### 26.5 Sharing nudge — private by default, public on invitation ✅ _(lower priority)_

**Observed.** 8 of 85 warbands are public. The default stays private — this spec does not change that. The goal is to make "public" a choice people see, not one they have to discover.

- **Where:** an inline, dismissible card on the owner's warband screen. Owner-only, and only while the warband is private.
- **When** ✅ (built with the default): default **after the warband's first logged battle** (a roster with history is worth showing). Alternative: 7 days after creation. Recommendation: first battle, since it's a moment of pride rather than an interruption.
- **Copy** must state what the flag actually does (§ access model): campaign members already see the warband regardless; "public" only affects people outside the campaign.
- **Actions:** "Make public" (sets the flag, then shows the share link) and "Not now" (dismisses).
- **Dismissal** is per warband, in `localStorage`, wrapped in try/catch. It's a per-viewer convenience, so browser storage is the right home.
- Share links produced from this card carry `?ref=share-link` so §23.4 attributes signups they bring in.

### 26.6 Battles outside campaigns ✅ _(reported: they exist; discoverability is the open question, §26.8)_

> _Friendly games for any warband (no roster changes; leaders can forbid them for their campaign), per-game house rules for personal battles, and a permanent Your Battles home on the Battle tab: §34._

**Observed.** All 45 battles appear to come from one campaign group of about 8 players. Everyone else uses the app as a roster builder.

**Claude Code — report:**
1. Can a battle be logged for a warband that isn't in a campaign today? If so, where is the entry point, and is it reachable from the warband screen?
2. If battles require a campaign: which parts of the battle flow (§4.3, including the playtest revisions) actually depend on campaign data, and which would work for a lone warband?

**Decision for Evin** (after the report and after feedback from the active group — see §26.8): whether to add standalone battle logging (post-battle sequence, XP and injuries against a single warband, no standings). Default: don't build it yet. First learn whether non-campaign users don't play, or play and don't log.

### 26.7 Acquisition — verify §23.4, add self-report ✅ _(amends §23.4)_

**Observed.** Signups have picked up over the last two weeks, and Evin can't tell where they come from. §23.4 capture is recorded as built, so either the panel isn't visible, the capture isn't firing, or everything is landing in `unknown`.

**26.7.1 Verify — report-only.**
1. Does the Acquisition panel (§23.5) render on `/admin/overview`? The screenshot shows a single signup bar series where §23.5's multi-metric Activity series should be. ✅ Answered in §26.10 (shipped, below the fold). Is the §23.5 panel set fully shipped, or partly below the fold?
2. Run `admin_acquisition_breakdown()` for the last 30 days and report the counts per channel.
3. Is the first-touch value stashed to `localStorage` **on first page load** (landing page and app entry), before any redirect to register, and read back at profile creation? A capture that only reads the URL at the register screen loses the `?ref` after one navigation.
4. For accounts created in the last 14 days: how many have a non-null channel?

**26.7.2 Self-reported source.** Referrers miss most Discord traffic, so ask as well. On the register form, add one **optional** field below the main inputs:

> How did you find Mordheim Manager? _(optional)_
> Discord · Reddit · mordheimer.net · My gaming group / a friend · Search engine · Other

Choosing "Other" reveals a free-text input, max 80 characters.

- **Storage:** write-once, in the same store and on the same write path as the §23.4 acquisition fields as built. ✅ Answered: the `profiles` columns (0047). Confirm whether that is the `profiles` columns from migration 0025 or a dedicated deny-all table written by a `SECURITY DEFINER` trigger; ways-of-working records the latter as the correct pattern. New fields: `acquisition_self_report text` (closed set) and `acquisition_self_report_note text` (≤ 80 chars, `check` constraint).
- **RLS:** unchanged from §23.4. No user can read these fields, including their own. No client `UPDATE` path.
- **Admin read:** extend `admin_acquisition_breakdown()` with self-report counts per option (last 30 days), displayed as a second bar group in the Acquisition panel next to the captured channel. The "Other" notes are free text entered by a user, so show them as an **unattributed list** (the last 20 notes, text only, no user id, name or date). ✅ Built with the default (shown); drop the list if Evin prefers counts only.
- **Skipped field** records `null` and is shown as "not answered", never folded into "Other".

### 26.8 Operator actions — for Evin, not Claude Code

- **Talk to the active campaign group.** They're the only people using the battle flow. Ask what works, what's annoying, and what they'd skip. The answer decides §26.6.
- **Tag every link you post.** Use `?ref=discord`, `?ref=reddit`, `?ref=mordheimer` (§23.8). This works from today, with no code change.
- **Search for mentions** of the app in r/Mordheim and the larger Mordheim Discords to find the source of the current spike.
- **Follow up on `G4bri3l`** by hand if there's a channel for it, once §26.3.1 shows whether that account is unconfirmed.

### 26.9 Build order

| # | Item | Size | Why this position |
| --- | --- | --- | --- |
| 1 | §26.1 last seen + shared `user_last_seen()` | S | Fixes the numbers every later item is judged by |
| 2 | §26.2 sticky column | S | Makes the Players screen usable on the device Evin checks it on |
| 3 | §26.3.2 auth audit (report) → §26.3.1 fields | S + fixes | A broken confirm/reset flow silently costs signups |
| 4 | §26.7.1 acquisition verify (report) → §26.7.2 self-report | S–M | Answers "where do they come from" |
| 5 | §26.4 onboarding | M | Biggest funnel lever once 3 has ruled out auth failures |
| 6 | §26.5 sharing nudge | S | Nice-to-have; depends on nothing |
| 7 | §26.6 battles report | report | Decision waits on §26.8 feedback |

### 26.10 Status — built; migrations 0045–0049 applied ✅

Everything buildable in §26 is built and verified in demo mode. Migrations 0045–0047 are applied; 0048 (Google-signup acquisition) needs `npx supabase db push`.

- ✅ **§26.1** — cause confirmed: `last_seen_at` arrived in 0037 (2026-09-15) and is written only on app load, going forward. `user_last_seen(uid)` (0045) derives last seen at read time; `admin_user_overview()`, `admin_stats()`'s *Online today* / *Active · 7d* and `admin_retention_cohorts()` all call it. Not granted to `anon`/`authenticated` (it would leak presence for any uuid). Side effect on retention: signup is a floor, so week 0 now reads 100%.
- ✅ **§26.2** — sticky player column + sticky header in one scroll container (`max-h-[75vh]`), opaque `ink-900`, 1px rule, no fade; the table is `border-separate` because collapsed borders don't travel with a sticky cell. Name column capped at 40vw.
- ✅ **§26.3.1** — `email_confirmed` + `last_sign_in_at` on the Players list (an *unconfirmed* chip) and player detail; `unconfirmed_users` on `admin_stats()` feeds an Overview attention badge (0046). The address is never selected.
- ✅ **§26.3.2 audit (report):**
  1. *Site URL / redirect allow-list* — not verifiable from the repo (no `config.toml`; dashboard-only). The code sends Google to `/app`, resets to `/app/reset-password`, and passes **no `emailRedirectTo` on signup**, so confirmation links go to whatever the Site URL is.
  2. *Confirmation link* — lands on the Site URL. If that's the root, it's the static `landing.html`, which has no supabase-js: the account *is* confirmed server-side, but the user isn't signed in and sees no success message.
  3. *Sign-in while unconfirmed* — shows Supabase's raw "Email not confirmed"; there is **no resend-confirmation action** anywhere.
  4. *Password reset* — works end to end (request → email → `/reset-password` → signed in).
  5. *Sign-up, and sign-up with a registered email* — **the most likely cause of zero-warband accounts:** after *any* successful `signUp` the register screen navigates to Home, and with confirmation on there's no session, so the user lands on the signed-out Home with **no "check your email" message**. A duplicate email gets Supabase's success-shaped response and the identical silent landing.
  6. *SMTP / rate limits* — not verifiable from the repo.
  ✅ **Fixed after review (§26.11).**
- ✅ **§26.4** — no `track.ts` or `app_events` exists (the spec's premise was wrong); the two onboarding events joined the consent-gated PostHog union instead, and `warband_created` gained `is_first`. The success measure — the funnel's stage 1→2 — is DB-derived regardless. First-run landing: a `sessionStorage` flag set at password/Google/sessioned sign-up, consumed once by Home (redirects to `/warbands/new` when the user has zero warbands; a sign-in returning to a specific page clears it). Joining a campaign is code-entry only (no join-by-link path), so the invite exception has nothing to hook; the empty-state Home links to `/campaigns` for a join code instead. Empty-state Home: the Get Started card leads, then rules/join-code/Discord. The existing §20.4 nav tour no longer auto-offers before the first warband.
- ✅ **§26.5** — `ShareNudgeCard` on the owner's warband screen: private + has a logged battle (campaign or personal log) + not dismissed; "Make public" hands over a `?ref=share-link` URL. **Found and fixed on the way:** the visibility switch lived inside `WarbandSharingCard`'s "in a campaign" branch, so an owner outside any campaign had no way to make a warband public at all. Also corrected the public option's copy (it's anon-readable, not "anyone signed in").
- ✅ **§26.6 report:** (1) yes — the warband screen's *Start battle* works without a campaign, and results go to a personal battle log (`campaign_id` null) listed on the Campaign tab; (2) only pre-battle opponent picking and scenario progress gating read campaign data. **Bug found, fixed in §26.12:** `useLogBattleMutation` filed every battle under the user's *active* campaign, not the warband's own — a campaign-less warband owned by someone who is in a campaign has its battles logged into that campaign.
- ✅ **§26.7.1 report** (leaks fixed in §26.11): (1) the §23.5 panel set is fully shipped — the single-series signup bars are the older Overview sparkline; the multi-metric Activity series and Acquisition panel sit below it in *Growth*. (2)/(4) live counts not run — no database access from this session. (3) **Capture has three leaks:** the stash is `sessionStorage`, not `localStorage` (lost when the tab closes); the static landing page doesn't capture at all, so `mordheimmanager.net/?ref=discord` → *Create an account* drops the tag and then the landing page itself becomes the referrer, classified **`other`**; and Google sign-ups carry no acquisition metadata (0032, accepted at the time).
- ✅ **§26.7.2** — optional self-report on the register form (closed set + ≤80-char "Other" note), written once by `handle_new_user` (0047). Read by a new `admin_acquisition_self_report()` rather than reshaping `admin_acquisition_breakdown()`, whose bare-array result the live screen reads. **Also closed two §23.4 holes:** 0038's column grant had re-exposed every `acquisition_*` column to `anon`/`authenticated`, and the default table-wide UPDATE grant let users rewrite their own acquisition/presence columns — now SELECT on public columns only, UPDATE on `display_name` only. Google sign-ups skip the form and so never self-report.

### 26.11 Auth and acquisition fixes ✅

The §26.3.2 and §26.7.1 findings, fixed after review.

**Auth.**
- **Sign-up says what happens next.** A signup that returns no session (confirmation on — and, indistinguishably by design, an address that already has an account) now shows *Check your email* with the address, a spam hint, a **resend** button, and a neutral line: already registered? then no email is coming — sign in or reset. The old path dropped everyone on the signed-out Home in silence.
- **Confirmation links come back into the app, signed in.** `signUp` and `resend` pass `emailRedirectTo: <origin>/app` (the URL the Google flow already has on the allow-list), so supabase-js completes the session from the hash. The arrival (`type=signup` in the hash, read before the client wipes it) counts as a first sign-in, so §26.4.1's first-run landing applies.
- **Links that land on the landing page are forwarded.** Emails already sent point at the bare Site URL — the static landing page, which ignored the token. An inline script at the top of `landing.html` forwards any `#access_token` / `#error…` / `?code=` to `/app` intact.
- **Failed links explain themselves.** An expired or already-used link lands on signed-out Home with a one-line notice pointing to sign-in and resend.
- **Sign-in while unconfirmed** shows a plain explanation and a resend button instead of Supabase's raw "Email not confirmed".
- Still dashboard-only, unverifiable from the repo: the Site URL / allow-list entries and the email sender. With custom SMTP absent, Supabase's built-in sender's low hourly cap also limits resends.

**Acquisition.**
- The first-touch stash is **localStorage with a 30-day expiry** (was sessionStorage — lost when the tab closed), and cleared once an account records it, so a second account on the device doesn't inherit it.
- **The landing page captures** a tagged or externally-referred visit into a raw key the app classifies on first load.
- **Our own hosts never count as a referrer**, so arriving through the landing page no longer files a signup under `other`. An untagged arrival with an external referrer is stashed too.
- **Google sign-ups record their source** via `record_signup_acquisition()` (0048): own row only, write-once, only within 30 minutes of the profile's creation, closed channel set, capped strings, returns nothing — a fenced one-shot, not a general client write path. Google sign-ups still don't self-report (they skip the register form).

### 26.12 Remaining follow-ups ✅

- ✅ **Battles file under the warband's own campaign.** `useLogBattleMutation` now looks up the logged warband's `campaignId` and inserts under that — or as a personal battle (`campaign_id` null) when the warband isn't entered anywhere, or its campaign is one the player no longer belongs to (the insert policy requires membership, and a stale link mustn't lose the battle). Battles already misfiled under the old rule are left where they are: a warband that was later *removed* from a campaign looks the same in the data, so there's no safe automatic correction.
- ✅ **Google sign-ups get the source question.** A one-time inline card on Home and the New Warband screen (where first-run lands) asks a Google account under a day old the same question as the register form (shared `SelfReportFields`). Save or *No thanks* retires it on the device. Written by `record_signup_self_report()` (0049): own row, write-once, within 24 hours of creation, closed set, note only for "Other", capped at 80 — returns nothing.
- ✅ **Supabase dashboard — checked and fixed 2026-09-25** (via `supabase config pull` into a scratch folder, plus a probe of `/auth/v1/verify` with a deliberately invalid token, which redirects to whatever URL the server resolves):
  1. **Site URL is `mordheimmanager.net` — no scheme. This is the confirmation bug.** A link without an explicit `redirect_to` falls back to the Site URL, which the server treats as a relative path and sends to `https://gkrekytyfvqyqubrsnov.supabase.co/mordheimmanager.net` — a Supabase 404. Sign-up sent no `emailRedirectTo` until §26.11, so **every confirmation email before that landed on a dead page**. The token was still consumed and the account confirmed; the user just saw an error and was never signed in. The landing-page forwarder can't help, since those links never reach our domain. ✅ **Fixed:** Site URL set to `https://mordheimmanager.net`; re-probed — a link with no or a non-allow-listed `redirect_to` now lands on `https://mordheimmanager.net/` (the landing page forwards it into the app).
  2. **Redirect URLs:** the explicit list came back empty, but `https://mordheimmanager.net/app` and `…/app/reset-password` are accepted (probe-verified), so §26.11's confirmation, resend, reset and Google redirects all work today. ✅ The dashboard's allow-list is `https://mordheimmanager.net/**`, `…/app`, `…/app/reset-password` and `http://localhost:5173/app` (dev); the CLI simply doesn't return it.
  3. **Email sender is fine:** custom SMTP via Resend (`smtp.resend.com`, `noreply@send.mordheimmanager.net`, "Mordheim Manager"), 25 auth emails/hour. Resends are not at risk from the built-in sender's cap.
  4. ✅ **Templates match the repo.** The live Confirm signup and Reset password bodies are identical to `public/mailTemplates/confirm-signup.html` / `reset-password.html`; every link uses `{{ .ConfirmationURL }}` (so the app's redirect is honoured) and the reset email's "good for one hour" matches `otp_expiry = 3600`. Subjects: *Confirm your Mordheim Manager account* / *Reset your Mordheim Manager password*. (No Send Email hook — Resend only delivers what Supabase renders.)

## 27. Open-ends pass — decisions and builds (2026-09-25) ✅

The owner went through every open marker in this spec. What was decided, and what was built:

| # | Open end | Outcome |
| --- | --- | --- |
| 1 | Default theme (conflict 1) | ✅ **Grimdark stays the default.** No code change. |
| 2 | Audit-log retention button (§10.4) | ✅ *Audit-log cleanup* section on **Admin → Maintenance**, type-to-confirm, calling `admin_purge_old_audit_logs()` (0043). |
| 3 | Leaderless campaigns (§10.3.1) | ✅ Built — see below. Migration **0051** + Edge Function `notify-leaderless-campaigns`. |
| 4 | Analytics location | ✅ The `/lantern` proxy now **forwards the visitor's IP** (`CF-Connecting-IP` → `X-Forwarded-For`) so PostHog can derive approximate location; cookies are still stripped. The Privacy Policy already disclosed IP-derived location for consenting visitors. §23.7. |
| 5 | Standalone battles (§26.6) | ✅ Discoverable: a *Just want to play a game?* card on the Campaign tab for players without a campaign, and a "no campaign needed" link on Home's campaign step. |
| 6 | Two-account test (§14.4) | ✅ Tested and confirmed by the owner. |
| 7 | Scale test (§13.2) | ✅ `npm run seed:scale` / `seed:teardown` (scripts/). Sized ~20× the live project: **1,000 players, 2,000 warbands, 100 campaigns, ~1,150 memberships, ~3,300 battles, 500 game nights**, from the same deterministic generator as demo mode (now scale-parameterised). Refuses the live project ref; reads `.env.seed.local`. Running it needs a throwaway project. |
| 8 | Query caching (§12.1) | ✅ **Keep the global 30 s**; the tiered table is more machinery than it's worth at this size. One tier applied: the public gallery is fresh for 5 min and doesn't refetch on focus. |
| 9 | `fetchWarbands` (§12.2) | ✅ Not optimal — `select('*')` pulled `previous_data`, a full pre-battle copy of every fought warband, to compute one boolean. Now explicit columns; `hasSnapshot` reads `previous_data_at`. |
| 10 | Photos on iPhone | ⚠️ Owner will test on an iPhone. Crop UI and the storage/egress quota warning remain open. |
| 11 | Gallery card photos (§4.7) | ✅ Group-shot thumbnails on gallery cards for signed-in viewers; signed-out visitors are told pictures need an account (§11.5). |
| 12 | Strict-validation toggle (§4.6) | ✅ **Decided against** — contradicts warn-don't-block; the Warband check covers it. |
| 13 | Time-to-activation (§23.2) | ✅ Migration **0050** `admin_time_to_activation(days)`: median hours to first warband and first battle for recent signups, as two tiles in *Growth*. |
| 14 | Static-data versioning | ✅ **Advised, not built:** `schemaVersion` tracks format, not content, so versioning it adds nothing; the useful tool is a `data-diff <git ref>` script listing changed prices/rules/stats since a release, to paste into the hand-written changelog. Low priority. |
| 15 | Game-data gaps | ✅ / ⚠️ — see below. |
| 16 | Nemesis (§17.2) | ✅ Battle records now keep the picked opponent's warband id (`opponentWarbandIds`, name → id); rivalries group by id and fold older name-only history in; **Mark as nemesis** on a rival with 2+ battles (stored as `Warband.nemesisWarbandId`); a Nemesis badge on the rivalry and the Standings row. |
| 17 | Map generator / solo (§24) | External specs the owner will look up. |

### 27.1 Claiming leadership of a leaderless campaign (item 3)

- **When:** every leader of a campaign unseen for **30 days** (by `user_last_seen()`), campaign not concluded. `campaign_leaders_absent()` holds the definition.
- **Pop-up:** `LeaderClaimPrompt` in the app shell asks each non-leader member (`claimable_campaigns()`). *Not now* hides it for the browser session only.
- **Claim:** makes the member a **co-leader**; the absent leader keeps their role. `claim_campaign_leadership()` locks the campaign row so simultaneous claims serialise — the first wins, the rest are told a leader exists again.
- **Email:** the `notify-leaderless-campaigns` Edge Function (daily, pg_cron) emails each member once per leaderless spell via Resend's API, one message per recipient; the link opens the pop-up (`/app/campaign?claim=<id>`) even if dismissed. `campaign_leaderless_notices` records the spell and is cleared when leadership returns or is claimed.
- **Deploy steps (owner):** `supabase functions deploy notify-leaderless-campaigns`, `supabase secrets set RESEND_API_KEY=…`, and the pg_cron schedule in the function's header.

### 27.2 Game-data gaps (item 15)

- ✅ **Exploration results are applied.** `exploration.json` entries, variants, sub-table rows and checklist items now carry structured `grants` / `choices`; the wizard shows a *What it adds to your warband* panel (counts rolled and editable, Heroes chosen, choices picked) and commits them: items into the treasury, Experience (leader or shared), skill-list access, skills, Hero notes, free Zombies or a wardog, a recruited prisoner, a magical artefact. Anything with no mechanical home (a free Hired Sword for the next game, the catacombs set-up) stays in the notes.
- ✅ **Jewelsmith & Merchant's House.** Jewelsmith rows are a sell-or-keep choice (keep = a Hero's +1 to rare-item rolls); Merchant's House rolls 2D6 — ×5 gc, or on a double the Freetraders' symbol (Haggle for a chosen Hero).
- ◻️ **Exact scenario pages — needs the rulebook.** The local mordheimer.net dataset lists every scenario's source but no page numbers, so they can't be sourced without the physical book.
- ⚠️ **Machine-readable special rules — the actionable part.** Rules now carry optional `effects`. `noExperience` is on the 35 unit rules (and the shared Animal / Dumb Monster rules) that say a model never gains Experience — which fixed a real bug: Raging Peasants, Plague Bearers, Nurglings and the Plague Cart weren't flagged and were being awarded XP. `promotionSkillLists` encodes the six units whose "Lad's Got Talent" promotion has fixed, narrowed or extra skill lists, and the wizard now asks for the promoted Hero's lists instead of leaving them empty. The rest of the 467 rules have no effect the app consults, so they stay prose.

### 27.3 Deploy checklist

Migrations **0050** and **0051** (`npx supabase db push`); the Edge Function and its `RESEND_API_KEY` secret and schedule (27.1). No new client environment variables.

---

## 28. Warband sub-factions — one list, a choice at creation ✅

_Decided 2026-10-09 by the owner, after the app-audit found the Tileans (Town Cryer #14) with no Champion or Youngblood skills._

Some published lists are one warband with a required choice: the Tileans pick a city-state (Miragleans, Remasens or Trantios), and that choice changes which skill lists the Champions and Youngbloods use and adds the city's own rules. The Mercenaries were already modelled the other way — three separate data files (Reiklanders, Middenheimers, Marienburgers) — and stay that way; this section is for lists the source prints as **one warband with a choice**.

### 28.1 Data

- `WarbandDefinition.subfactions?: WarbandSubfaction[]` and `subfactionLabel?: string` (what the choice is called, e.g. "City-state"; default "Sub-faction").
- `WarbandSubfaction = { id, name, specialRules, heroSkillLists? }`. `specialRules` uses the same `Name: text. | Name: text.` format as the warband's own blob (§25.2), so the rules screen's parser reads both. `heroSkillLists` is keyed by `unitType` and **replaces** that Hero's lists for this choice; a unit not listed keeps its slot's `skillLists`.
- `Warband.subfaction?: string` — the chosen id, inside the stored blob, so no migration.

### 28.2 Behaviour

- **Creation:** picking a list with sub-factions shows a required choice below the type picker, each option with its rules and the Heroes' lists it gives. *Create* without a pick asks for one, like a missing name.
- **Skill lists:** `heroSkillLists()` and the Lad's-Got-Talent pool resolve through the chosen sub-faction, so Heroes already on a roster follow the choice without rewriting stored data.
- **Existing warbands** of such a type with no choice yet (every Tilean roster made before this) show a *Choose a city-state* card on the roster. It is set once; the rulebook makes it a founding choice, so there is no change control afterwards — a wrong pick is corrected by editing the warband's data export, not in the app.
- **Display:** the roster subtitle reads "Tileans · Remasens"; the warband rules screen lists each option with its rules and the Heroes' lists per option.
- **Not automated (§1 non-goal):** the rules' effects (Remasens +1 Ld, Trantios +100 gc in a one-off, the Miragleans' hatred of Skaven, the Hired Sword bans) are shown as text, not applied.

### 28.3 Skill-access corrections in the same pass

Checked against the mordheimer.net data: Reikland Champion (Combat, Shooting, Strength — had Speed for Strength), Skaven Assassin Adept (+ Academic), Skaven Night Runners (Combat, Shooting, Skaven — had Speed for the warband list), Undead Dregs (Combat, Strength — had Speed), Witch Hunters (Combat, Shooting, Academic, Speed — had Strength for Speed), Tilean Captain (all five; had none).
- **Rule text is the source's own (owner, 2026-10-10):** rules taken from the Mordheimer data are copied 1:1 — only markup is removed and paragraph breaks become ` | `. Option names are the source's headings (Miragleans, Remasens, Trantios).

### 28.4 Marauders of Chaos tribes

The second list with a founding choice: the Norse, the Kurgan or the Hung (`subfactionLabel: "Tribe"`). The tribes change no skill lists, so the options carry rules only. Their effects (Norse +1 rarity and 13+ Eye of the Gods, Kurgan unlimited Warhounds and bone bows, Hung 12-model limit and Ride Warhorse) are shown, not applied.

## 29. Data and form fixes from the 2026-10-09 audit ✅

- **Units (mordheimer.net data, rule text 1:1 from the source):** Nurglings carry their seven rules (were only Swarm); the Plague Cart's notes give its four profiles (Cart T8 W4, Wheel T6 W1, Horse M8 S3 T3 W1 I3, Guardian WS3 S3 T3 I3 A1) and its three rules — the app still stores one stat line per unit, so its statLine stays empty; Sabretusks are confirmed animals (source: "Animals … do not gain experience").
- **Lists:** Esaul and Youths (Kislevites) use `kislevWarriorWeaponsOnlyList` — the warrior list minus armour, shields and helmets ("Weapons Only"); Wolfcloak on the Middenheim mercenary list; Gromril Weapon on the Dwarf warrior list (the source prices it at 3× the base weapon for this warband; the shared rare entry still says 4×); Axe ("Cleaver") on both Maneater lists.
- **Developer notes out of player-facing text:** unit notes no longer carry "TODO", "isAnimal" or "statMaximums null" remarks, and the "To do" badge on *Notes from the source* is gone.
- **Provenance:** a citation's own "(Grade 1b)" is stripped, since the grade shows from its own field; the new-warband screen no longer repeats the provenance line under the picker.
- **Labels (§5.4):** `Field` now links its label to the control inside it (a generated id through context) — 23 Fields had a label pointing at nothing. Search boxes, comment boxes and the campaign log fields that have no visible label carry an `aria-label`; the warband sharing card uses the kit `Field`/`Select`.

## 30. Warband-wide rules for 22 warbands ✅

The audit found 22 warbands (counted as 21 plus the Tileans at the time) whose `specialRules` was empty although the mordheimer.net data prints warband-wide rules for them. They now carry those rules in the standard `Name: text. | Name: text.` format, 77 in all: Arabian Tomb Raiders, Black Dwarfs, Bretonnian Chapel Guard, Court of the Profane Pleasures, the Cursed Cavalcade, Dark Elves, Dwarf Rangers, Forest Goblins, Hochland Bandits, Horned Hunters, Imperial Outriders, Lustrian Reavers, Marauders of Chaos, Merchant Caravans, Night Goblins, Norse Explorers, Outlaws of Stirwood Forest, Pirates, Pit Fighters, Shadow Warriors, Tomb Guardians and the Sons of Hashut. The Tileans are §28.

- Rule text is the source's own, 1:1 (owner, 2026-10-10); only markup is removed. Tables in the source (Forest Goblin Animosity, Merchant Trade) are written row by row as "1: …; 2-5: …; 6: …", cell text unchanged.
- A run-in "Note:" or "Pick one:" inside a rule stays part of that rule (`parseWarbandSpecialRules` folds such labels into the rule before them) rather than the text being reworded to dodge the split.
- `parseWarbandSpecialRules` now accepts ‘, ! and & in a rule heading ("Don't Trust 'Em", "Powder's Expensive!", "Weapons & Armour").
- Not added: *Ostermark* on the Reikland file — it is a fourth Mercenary city in the source and belongs in its own file if wanted.
- Fixed alongside: 14 equipment lists named `clubMaceHammer` twice (the source lists mace and hammer separately), which React warned about on the rules screen.

## 31. Dramatis Personae, equipment and skills from the mordheimer.net data ✅

The audit's "23 + 21 + 9" import, as built:

- **Dramatis Personae:** `dramatisPersonae.json` grows from the rulebook four to 27; the three Border Town Burning characters stay in `btb/dramatisPersonae.json`. The rulebook four were in the data but on no screen, so a **Dramatis Personae** chapter (after Hired Swords, Trading tab) now lists all 27. They are reference entries — the app does not hire them. New optional fields mirror the Hired Swords: `hireFeeText`/`upkeepText` for prices that aren't plain gold, `skillsText`, `notes` (extra profiles, guises, spells), `grade`, `url`. Imported characters store skill names, the rulebook four keep skill ids.
- **Equipment:** 19 rare items — nine animals as Miscellaneous with their profile in the notes (Chaos Steed, Cold One, Elven Steed, Giant Spider, Giant Wolf, Mule, Rhinox, Temple Dog, War Boar), Chaos and Lamellar Armour, Pavise, Brass Knuckles, Brazier Iron, Horseman's Hammer, Sons of Hashut Obsidian Weapon, Sword Breaker, Trident and Cathayan Candles. Warband-locked items carry `warbandIds`. Left out: Masterwork Heavy Armour, Bec de Corbin and Miraglian Firepots, which the source gives no price or availability for; Club, Mace and Fist (already covered) and the Riding Horse (already "Horse").
- **Skills:** six Academic (Animal Handling, Tomb Raider, Trap Expert, Driver, Strategist, Scholar) and two Strength (Handyman, Beastmaster), each citing its source. The ninth, *Ride*, is the generic form of the Cavalry list's Ride Horse/Warhorse/Nightmare and isn't added separately. The remaining 53 unmatched skills belong to warbands the app doesn't have.

## 32. Grade 2a warbands ✅

Decided 2026-10-10 by the owner: add all 18 grade 2a warbands the mordheimer.net index lists and the app lacked (Dwarf Slayer Cult was already in). The local dataset only indexes them, so each was converted from its mordheimer.net page: Dreamwalkers (Cult of Morr), Druchii, Grave Robbers, Halflings, Masters of Horror, Mazzalupo, Necrarchs the Soul Stealers, Nipponese Expedition, Ogre Hunting Party, Order of the Mare, Outlaws of Stirwood Forest (Redux), Protectorate of Sigmar, Skaven of Clan Moulder, Snotlings, Sorcerous Society, Survivors of Strigos, Vampire Hunters of Sylvania, Wood Elves of Athel Loren.

- **Data:** one file per warband in `src/data/warbands/`, registered in `warbandRegistry.ts`; 15 warband skill lists in `skills.json` (`warbandSpecific`); 13 spell and prayer lists in `spells.json`, including source variants kept separate from the app list they resemble (`druchiiDarkMagic` vs `darkElfMagic`, `striganyCharmsAndHexes` vs `charmsAndHexes`, `funeraryRitesSylvania` vs `funeraryRites`).
- **Rule text** ✅ _(redone 2026-10-12 to §33's rule)_ is the pages' own, 1:1: every warband's `specialRules` and new `background` (its Lore), every unit's special rules and `notes` (the page's "Weapons/Armour" lines), the 15 skill lists, the 13 spell lists (including each list's `notes`, now the section's own intro) and the exclusive items' `rulesText` (profile first, then the rules, as §33). Only markup is removed; tables are written as rows, characteristic tables as "M 5 WS 2 …". Typos stay as printed ("Estalian Tecnique"). The first pass had been written in our own words; it was replaced, not edited. Unknown values remain `null` (Scythe price, Wheelo's Move).
- **Not modelled, shown as text (§1):** warband-specific prices that differ from the shared catalogue (cheaper Elven gear for the Wood Elves, Lance 20 gc for Mazzalupo and the Order of the Mare, Barding 30 gc, Druchii founding prices); "X only" item restrictions on shared lists; the Sorcerous Society's one-lore-per-wizard rule (Magus and Mages are offered Lesser Magic and all four elemental lores).
- **Judgement calls worth a check against the source:**
  - ✅ Dreamwalkers: the Dreamer is the Leader; the Priest of Morr leads until he is hired. *Checked 2026-10-12: the page's Choosen of Morr rule says exactly this.*
  - ❓ Grave Robbers: the Graver is taken as the Leader; the page doesn't say so. *Checked 2026-10-12: the page only says "must have one Graver: no more, no less!" and gives him no Leader rule, so after §32.1 his entry shows none. Default: keep `isLeader`.*
  - ❓ Necrarchs: the Necrarch uses the printed *Dreaded Scrolls of Nagash*, not Necromancy as the Wizard rule says. *Checked 2026-10-12: the contradiction is in the source itself (Wizard rule: "randomly generated from the Necromancy spell list"; the page then prints the Dreaded Scrolls). Default: the printed list.*
  - ✅ Halflings: the Village Ogre keeps the Long Bow despite "Too Big". *Checked 2026-10-12: Too Big reads "Halflings may never use Long bows…"; the Ogre is no Halfling and his own list prints the Long Bow. No conflict.*
  - ✅ Snotlings: the page header says grade 2b. *Decided 2026-10-12 by the owner: grade 2b, as the page itself states (the site files it under Grade 2A). The other 17 stay 2a.*
  - ✅ Mazzalupo: the Wandering Knight's Commands are a `magic` list, so the app labels them "Spells". *Checked 2026-10-12: the page has Commands learned "the same way new spells are learned". The label is presentation only.*

#### 32.1 The 1:1 pass — how and what it left ✅

The 18 pages were saved from mordheimer.net on 2026-10-12 (article HTML, one file) and converted by a throwaway extractor, then checked by an independent pass: every written piece of text is found verbatim on its own page, apart from tables rewritten as rows (862 pieces checked).

- **Unit rules are exactly the page's.** Rules the first pass had added from elsewhere on the page (e.g. Greenskin, Goaded Beast, the Snotling bundle, Wheelo movement) are dropped from the units: their text is in the warband's own rules, verbatim. Rules that appear nowhere on the page (Priest Leader, Weapons of Morr, Houndmaster, Curse of the Wolf, Worthless Kill, Servant of Morr) are gone. Shared rulebook refs (`leader`, `fear`, `hatred`, …) and their app-written `note`s are replaced by the page's own wording of the rule.
- **Behaviour kept.** `noExperience` is the only rule effect the app reads; every unit that gained no Experience before still doesn't, the effect now sitting on the page's own rule ("Animals", "Experience", "Horse"). Rating reads `isLargeCreature`, unchanged.
- **Items the page only prices.** Rapier and Main Gauche (Dreamwalkers), Fighting Claws and Blow Pipe (Nipponese), Ogre Club and Harpoon Crossbow (Ogre Hunting Party), Sigmarite Warhammer (Protectorate), Warplock Pistol (Clan Moulder) and Blessed Bolts (Vampire Hunters) take the 1:1 text of the same item from the warband that describes it (Hochland Bandits, Skaven, Maneaters, Sisters of Sigmar, Protectorate). ◻️ **Katana and Nagamaki** are described nowhere in the source: their rules text is empty rather than invented.
- **Not changed:** skill `prerequisite`s (eligibility metadata, as for every other list since §33); names of units, skills and spells; all numbers.
- ◻️ **Snotlings** have no Lore on the page, so no Background.

## 33. Rule text 1:1 from the Mordheimer data ✅

Decided 2026-10-10 by the owner: **rules taken from the Mordheimer data are copied word for word, never reworded or summarised.** Only markup is removed (tooltips, bold, `<br>`; paragraph breaks become ` | ` where a field is paragraphs, a space inside one rule), and source tables are written row by row ("1: …; 2-5: …"). Typos and quote marks stay as printed.

Applied across the existing data (counts at the time):
- **Unit special rules:** 98 rewritten to the source text, 290 were already exact; matched by rule name on the unit, else on the warband's own rules (Lizardmen's Scaly Skin, Battle Monks' Strictures). Not in the source as rules: the Reikland Marksmen's city note and the Saurus "No missile weapons".
- **Warband rules:** every warband's `specialRules` is rebuilt from the source's warband rules; its lore moves to a new `background` field, copied 1:1 and shown as the warband's Background. Unnamed source rules (Bretonnians, Mootlanders, Outlaws) show under Special rules. The three Mercenary files each take their own city rule.
- **Skills:** 145 effects replaced with the source text (page citations like "(RB 122)" dropped with the old wording); 25 have no Mordheimer entry and are unchanged.
- **Spells and prayers:** 56 effects replaced; difficulties already matched.
- **Equipment:** notes for the catalogue items are the source's rules, prefixed with its range, Strength, save and profile; warband-exclusive items' `rulesText` likewise (131), including mutations, blessings and Sacred Markings from the warband files.
- **Hired Swords:** the seven rulebook entries now take their hire permission, equipment and rules from the source like the other 63 (`import-hired-swords.mjs` keeps only their ids, numbers and skill lists).
- **Not covered:** `rules.json` (the core rules, sourced from the rulebook PDF rather than the Mordheimer data).
- **2026-11-25 amendment (§45.1 item 7):** the owner decided that the core-rule entries the battle flow leans on — `rout-tests`, `recovery-phase` and `wounds-injuries-in-game` — move to the **mordheimer.net** rules pages, copied 1:1 like everything above. ◻️ Not done yet: the texts could not be fetched by the tooling, so the three entries still carry the rulebook-PDF paraphrase until they are pasted by hand.

## 34. Battles outside the campaign — friendly games and one home for your history ✅

_Amends §4.3, §26.6 and the campaign settings. Raised by the owner 2026-10-11: "battles only seem to be playable in a campaign." Decisions taken the same day are folded in (34.2)._

### 34.1 Why it feels campaign-only

Standalone battles exist (§26.6, §26.12), but two gaps make the battle flow read as campaign-only:

1. **No game can stay off the roster.** `useLogBattleMutation` files every battle under the warband's own campaign whenever the player is still a member (§26.12), and the post-battle wizard always commits Experience, injuries and gold. A game at the club against a non-member, or a test of a new tactic, counts in full — for a campaign warband and for a lone one alike.
2. **Personal battles are only visible to players with no campaign.** "Your Battles" and the *Just want to play a game?* card live in `CampaignEntry`, the Campaign tab's empty state. Once a player joins or starts any campaign, that screen is gone and so is every battle they logged without one. The rows still exist (`campaign_id` null); nothing shows them.

Found on the way, fixed in this section as well:

3. **Pre-battle reads the *active* campaign, not the warband's.** `PreBattleScreen` uses `useMyCampaignQuery()` for campaign opponents and for the scenario progress gate (`battleCount`). §26.12 moved filing to the warband's own campaign; pre-battle still uses the old rule. A player in two campaigns sees the wrong opponents and the wrong gate, and a campaign-less warband gets campaign opponents and gating from whichever campaign is active.

### 34.2 Friendly games — decided

✅ **Decided 2026-10-11 by the owner:**
- **A friendly doesn't count — including Experience.** Nothing from the game reaches the roster: no Experience, injuries, deaths, advances, income, upkeep or exploration. The warband leaves the table exactly as it arrived.
- **Any warband can play a friendly.** For a warband in no campaign, the player chooses per game whether it progresses the roster or not.
- **A campaign leader can forbid friendlies** for their campaign's warbands.
- **House rules for a friendly are the players' own choice.** A friendly doesn't inherit the campaign's house rules; the players tick the ones they're using for that game.
- **Moving a battle between campaign and personal after it's committed** is deferred (34.8).

So a friendly is a **personal battle record and nothing else**:

| | Campaign battle | Personal battle (no campaign) | Friendly (any warband) |
| --- | --- | --- | --- |
| Roster changes (XP, injuries, gold, advances…) | ✅ | ✅ | — |
| Filed under a campaign | ✅ | — | — |
| Campaign log, feed, standings, rivalries, awards, scenario gate | ✅ | — | — |
| Listed under Your Battles (34.3) | — | ✅ | ✅, *Friendly* chip |
| House rules | the campaign's | picked per game | picked per game |
| `previous_data` snapshot / *undo last battle* | written | written | untouched |

Because a friendly writes nothing to the warband, *undo last battle* still undoes the last real battle.

❓ **"No XP" or "no progress at all"?** The owner's words were "no XP". Default: **the whole post-battle sequence is skipped** (injuries, deaths, gold too). Skipping only Experience while still rolling injuries and income would let a friendly kill a Hero or earn gold for a campaign warband through a game the campaign never sees. If a campaign-less player wants injuries but no XP, that's a later option.

#### 34.2.1 Leader setting — "Allow friendly games"

A campaign **setting**, not a house rule: house rules describe how a game is played, this decides whether a game counts.

- **Storage:** a reserved key in the existing `campaigns.house_rules` jsonb, `_friendlyGames: boolean`, absent = **allowed**. No migration; writing rides `campaigns_update_leader` (0023). The leading underscore keeps it out of `HOUSE_RULES` and out of the House Rules panel; `isHouseRuleOn` never sees it. ❓ A separate `campaigns.allow_friendlies boolean default true` column (one-line migration) is cleaner if the owner prefers not to overload the house-rules map.
- **UI:** a switch in the leader's campaign settings (next to concluding the campaign / announcement), *Allow friendly games*, with the hint *Players can play this campaign's warbands in games that don't count. Nothing from a friendly reaches their roster.*
- **Enforcement** is client-side, like the rest of the battle flow (every result is self-reported). Forbidding it later doesn't touch friendlies already logged.

#### 34.2.2 Where the choice appears

**Pre-battle**, directly under the opponent picker. The switch is shown for every warband, except a campaign warband whose campaign forbids friendlies.

- Campaign warband:
  > **Friendly game** — off
  > _Doesn't count for {campaign name}: no Experience, injuries or gold, and it isn't filed in the campaign._
- Warband in no campaign:
  > **Counts for your roster** — on
  > _Off: a friendly. Nothing from the game reaches your roster._

Same field underneath (`friendly`), phrased from each side so the default reads as "on = normal game". Default: a normal game.

**House rules for this game** — shown when the battle is personal (a friendly, or any warband in no campaign): a compact checklist of `HOUSE_RULES`, pre-ticked with each rule's `defaultOn` (the rulebook state). The players tick what they've agreed. For a campaign battle (not a friendly) the list isn't shown; the campaign's house rules apply as today. ❓ Pre-tick from the warband's last personal battle instead of the rulebook defaults, if repeated games with one group turn out to be the norm.

**During-battle:** unchanged and fully usable. A small *Friendly* chip next to the turn counter so the player knows nothing will be committed.

**Post-battle wizard:** with `friendly` on, the wizard runs a **short path** — *Battle Info* → *Confirm* — and skips Injuries, Experience, Advances, Dead Models, Income and Upkeep. The switch (and, for a personal battle, the house-rules checklist) also sits on *Battle Info*, seeded from the session, so the "log it afterwards" path (`/warbands/:id/post-battle` with no session) and a change of mind both work; flipping it switches between the short and full path.

**Confirm (friendly):** result, opponent, scenario, house rules used and notes, plus one line: *Friendly game — nothing on your roster changes.* The commit button reads *Save friendly game*.

### 34.3 One home for "Your Battles"

- **The Battle tab** (`/post-battle`) becomes the home. Today the route renders the generic warband picker; it becomes a small `BattleHubScreen`: the existing picker on top (*Which warband is about to fight?*), then **Your Battles** below it, listing every personal battle (`usePersonalBattlesQuery`, newest first, the existing `BattleRow`). Friendlies carry a *Friendly* chip. Shown for every player, in a campaign or not. Hidden when the list is empty.
- **The Campaign tab's empty state** keeps the *Just want to play a game?* card but drops its own Your Battles list. Its body copy changes from "It's kept below under Your Battles" to "It's kept on the Battle tab under Your Battles."

❓ **Per-warband history.** Default: **not in this pass.** A *Battles* section on the roster screen (campaign and personal games for that warband) is the natural next step, but it reads from two queries and is its own small feature. Flag only.

### 34.4 Pre-battle reads the warband's campaign (fixes 34.1 #3)

- Resolve the warband's campaign the same way `useLogBattleMutation` does: the warband record's `campaignId`, kept only if the player is still a member. Extract that resolution into one shared helper (e.g. `resolveWarbandCampaign(records, campaigns, warbandId)` in `src/lib/activeCampaign.ts`) and use it in both places, so the two can't drift again.
- Campaign opponents and their optgroup come from **that** campaign. A campaign-less warband gets no campaign optgroup and no *noCampaignOpponents* hint. With the friendly switch on, campaign opponents stay pickable.
- The scenario progress gate (`battleCount`) uses **that** campaign's battle count. With `friendly` on, or without a campaign, every scenario is eligible, as for any one-off game today.
- The leader setting (34.2.1) is read from that same campaign.

### 34.5 Data and code

No migration (unless the ❓ in 34.2.1 picks the column). Friendlies and campaign-less battles are inserted as personal battles (`campaign_id` null, reporter only — the existing insert and select policies already cover it); the new fields live in the `data` blob.

- **`BattleRecord`** (`src/types.ts`) gains:
  - `friendly?: boolean` — absent = a normal battle. For a friendly, `goldChange`, `wyrdstoneFound` and `modelsLost` are `0` and `casualtiesSummary` is empty; `enemiesTakenOut` may still be recorded (informational).
  - `houseRules?: Record<string, boolean>` — the house rules picked for a personal battle, full map (every `HOUSE_RULES` id), so the record still reads correctly if a rule's default changes later. Absent on campaign battles.
- **`BattleSession`** (`src/store/useAppStore.ts`) gains `friendly?: boolean` and `houseRules?: Record<string, boolean>`, persisted with the rest of the session by §4.3.2. Old sessions read as `false` / rulebook defaults.
- **`PostBattleDraft`** gains the same two fields, seeded from the session (or `false` / rulebook defaults with no session).
- **Wizard steps:** `WIZARD_STEPS` stays the full list; add `FRIENDLY_STEPS = ['Battle Info', 'Confirm']` and pick by `draft.friendly`. When the switch flips on a later step, clamp `stepIndex` to the new list. The progress bar and `stepOf` read the active list.
- **Commit (`PostBattleWizard`):**
  - friendly → **skip `commitBattleWarband`** entirely; build the record with the friendly fields; `logBattle(record, { personal: true })`.
  - otherwise → unchanged (a campaign-less warband's normal battle already files as personal through the existing resolution).
  - Re-check at commit time: if the warband is now in a campaign that forbids friendlies (the leader changed it mid-game, or the warband joined one), **stop on Confirm** with a one-line notice — *Friendly games are off in {campaign name}* — and switch the draft to the full path. Never silently commit a full battle the player meant as a friendly.
- **`useLogBattleMutation`** takes `{ personal?: boolean }`; `personal: true` skips the campaign lookup and inserts with `campaignId = null`. Invalidation is already keyed on the resulting `campaignId`.
- **`HouseRulesChecklist`:** extract the toggle list from `HouseRulesPanel` into a presentational component (`value`, `onChange`), used by the panel (leader, campaign) and by pre-battle/Battle Info (players, one game).
- **Analytics:** `battle_committed` gains `filed: 'campaign' | 'personal' | 'friendly'`. This also answers §26.8's question — do non-campaign players play — without a new event.
- **Demo mode:** seed one friendly for a campaign warband and one personal battle with house rules in `demoData.ts`.

**Strings** (`src/strings.ts`):
- `battle.preBattle.friendly: 'Friendly game'`
- `battle.preBattle.friendlyHint: (name: string) => \`Doesn't count for ${name}: no Experience, injuries or gold, and it isn't filed in the campaign.\``
- `battle.preBattle.countsForRoster: 'Counts for your roster'`
- `battle.preBattle.countsForRosterHint: 'Off: a friendly. Nothing from the game reaches your roster.'`
- `battle.preBattle.houseRulesTitle: 'House rules for this game'`
- `battle.friendlyChip: 'Friendly'`
- `postBattle.confirm.friendlyNoChanges: 'Friendly game — nothing on your roster changes.'`
- `postBattle.confirm.saveFriendly: 'Save friendly game'`
- `postBattle.confirm.friendliesOff: (name: string) => \`Friendly games are off in ${name}.\``
- `campaign.settings.allowFriendlies: 'Allow friendly games'`
- `campaign.settings.allowFriendliesHint: "Players can play this campaign's warbands in games that don't count. Nothing from a friendly reaches their roster."`
- Battle tab: reuse `campaign.personalBattlesSection` / `personalBattlesHint`; move them to a `battle.history` group if the Campaign tab no longer uses them.

### 34.6 Acceptance

1. A friendly is saved (campaign warband or not): the warband's data, rating and `previous_data` are byte-for-byte unchanged; the battle appears under Your Battles with a *Friendly* chip; it appears nowhere in any campaign.
2. *Undo last battle* after a friendly undoes the last real battle.
3. A warband in no campaign: *Counts for your roster* on → full wizard, roster updates; off → friendly. Both show the house-rules checklist, and the record keeps the picked rules.
4. A campaign warband, normal battle: no house-rules checklist; behaviour identical to today.
5. A leader turns *Allow friendly games* off: the switch disappears for that campaign's warbands. A friendly already in progress is stopped on Confirm with the notice and switched to the full path.
6. The wizard with `friendly` on shows two steps; flipping it off on *Battle Info* restores all eight.
7. A player in two campaigns, warband entered in the non-active one: pre-battle shows that campaign's opponents, gate and setting, and a normal battle files there.
8. Reloading mid-battle keeps the switch and the picked house rules (§4.3.2).
9. A player in a campaign with a second, campaign-less warband: that warband's battles are listed under Your Battles on the Battle tab.
10. A player with no campaign still sees the *Just want to play a game?* card on the Campaign tab.

### 34.7 Build order

| # | Item | Size |
| --- | --- | --- |
| 1 | Shared `resolveWarbandCampaign` helper; pre-battle uses it (34.4) | S |
| 2 | `BattleHubScreen` with Your Battles; trim the Campaign tab's list and copy (34.3) | S |
| 3 | *Allow friendly games* leader setting (34.2.1) | XS |
| 4 | `friendly` on session, draft and record; switch on pre-battle and Battle Info; chip during battle (34.2.2) | S |
| 5 | Short wizard path, commit without roster write, commit-time re-check; `logBattle({ personal })` (34.5) | M |
| 6 | `HouseRulesChecklist` extraction; per-game house rules on personal battles | S |
| 7 | `battle_committed.filed`, demo seed | XS |

Items 1–2 fix what the owner reported and stand on their own; 3–7 are the friendly feature.

### 34.8 Later — moving a battle after it's committed ◻️

_Deferred by the owner 2026-10-11. Not for Claude Code in this pass._

Questions to settle when it's picked up: whether a player may turn a committed campaign battle into a friendly (and back) or only the leader may; whether a personal battle can be moved into a campaign the warband has since joined; and what happens to the roster — a campaign battle changed the warband and a friendly didn't, so moving one means applying or reversing those changes, which today is only possible as *undo last battle*. Today's path stays: delete the record and log it again.

### 34.9 Status — built ✅

Built 2026-10-11 to the defaults above (every ❓ except 34.8 taken at its default). No migration.

- **34.4** — `resolveWarbandCampaign()` in `lib/activeCampaign.ts`, used by `useLogBattleMutation` and a new `useWarbandCampaign(warbandId)` hook. Pre-battle, during-battle, Battle Info and Confirm all read the warband's own campaign.
- **34.3** — the Battle tab renders `WarbandPickerScreen` with `PersonalBattles` below it; `BattleRow` moved to `components/BattleRow.tsx` (shared with the campaign log). Your Battles rows can be deleted (type-to-confirm), which they couldn't before — the "delete and log again" path in 34.8 needs it. The Campaign tab's empty state lost its list and points to the Battle tab.
- **34.2.1** — `FRIENDLY_GAMES_KEY` (`_friendlyGames`) and `friendliesAllowed()` / `isFriendlyGame()` in `data/houseRules.ts`; the switch sits in the House Rules panel's card on Campaign → Settings, read-only for members. `HouseRulesChecklist` extracted from the panel.
- **34.2.2** — `FriendlyGameControls` (switch + per-game house rules) on pre-battle and Battle Info; *Friendly* chip by the turn counter. A friendly hides the underdog bonus on Battle Info (it's Experience).
- **34.5** — `FRIENDLY_STEP_INDICES` short path; the wizard's step state is a position in the active list, so a friendly turned off mid-wizard lands on Injuries with the notice. `buildFriendlyRecord()` builds the record; the commit skips `commitBattleWarband`. `battle_committed` carries `filed`.
- **Demo:** one friendly for the viewer's campaign warband and house rules on a standalone battle; fixed values, no extra rng draws.

## 35. Flow follow-ups (2026-10-12 night) 

_From the flow review of 2026-10-12 (the sitemap/flowchart pass). Each item is a separate PR; client-only items merged when build and checks passed, items needing a migration left as PRs for the owner to apply (`npx supabase db push`) and merge._

### 35.1 Warband pickers — last used first, skip when there's one ✅

The Battle and Trading tabs open on a warband picker (§4.3, §4.4).

- **Last used first.** Picking a warband stores its id in `localStorage` (`mordheim.lastWarbandId`, `lib/lastWarband.ts`, guarded); both pickers list it first with a small *last used* tag (only when there is more than one).
- **Skip on Trading.** With exactly one warband, `/trading` replaces itself with that warband's Trading Post — there is nothing to pick, and Back skips the picker. Not on the Battle tab: its page is also the home of Your Battles (§34.3).
- **No false empty state.** While the warband list loads, the picker shows *Loading…* instead of flashing "Create a warband first."

### 35.2 The post-battle wizard survives a refresh ✅

_Amends §4.3.2's as-built note ("wizard step-progress is not persisted")._ A refresh mid-wizard used to restart it from the during-battle session, so the Injuries and Experience a player had already entered were lost.

- The battle draft (`BattleSession`, persisted per §4.3.2) gains `wizard: { step, draft, warbandUpdatedAt }`, written on every change of step or draft. The wizard restores both on entry.
- **Stale guard:** `warbandUpdatedAt` is the warband's `updated_at` when the draft was built. If the warband has been saved since (an edit on another device, a roster save), the staged draft may name models that no longer exist, so it is dropped and the wizard starts from the session as before.
- **Resume lands in the wizard.** A session with a wizard in progress counts as a battle in progress on pre-battle, and *Resume* goes straight to the wizard on its step.
- **Never written back after a commit.** A ref set at commit stops the write, so a committed battle can't leave a draft behind (the phantom-*Resume* class of bug fixed in §4.3.3).

Verified in demo mode: step 4 survives a reload; *Resume* reopens step 4; commit leaves `mordheim.battleDraft` empty; the §4.3.3 navigation and §34 friendly checks still pass.

### 35.3 Removing a model can be undone ✅

*Remove from warband* (hero, hired sword, henchmen group) saves at once, and the model lives inside the warband's jsonb, so there is no server-side soft delete to fall back on (unlike warbands, §10.5). It was the one destructive action that was both easy to hit by mistake and permanent.

- **Kept on the removing device for 24 hours** (`lib/removedModels.ts`, `localStorage`, guarded): the model as it was, its list and its position. Up to five per warband.
- **Undo on the roster.** The roster shows "*X* was removed from the warband." with **Undo** and **Dismiss**. Undo puts the model back at its old position, equipment, Experience and advances included, and saves at once.
- **Cleared by the next battle.** Committing a post-battle sequence for the warband drops its undo list: a model that missed a battle must not come back as if it had fought it.
- The type-to-confirm stays (§10.1); its text no longer says "cannot be undone" and names the 24-hour, this-device window instead.
- Per device by design: the removal is one device's action and so is its undo. A cross-device version would need a server-side trash and is not specced.

Verified in demo mode: remove a hero, the banner appears, Undo restores it in place and the banner goes.

### 35.4 Restore a deleted warband from Admin ✅

_Live since 2026-11-04 (migration 0065)._ The warband delete copy promised that a deletion "can be reversed on request", and Admin › Deleted warbands (migration 0054) listed what was deleted — but reversing one still meant a hand-written `update warbands set deleted_at = null`.

- **`admin_restore_warband(p_warband_id)`** (migration 0065), SECURITY DEFINER. Asserts `is_admin()` first, then clears `deleted_at` on a row that is still soft-deleted. A row the nightly purge (0014) already removed raises an error instead of silently doing nothing.
- **Restore** on each row of Admin › Deleted warbands, behind the lighter confirm tier (§4.2.1 `ConfirmAction`): restoring is not destructive. The confirm says what comes back: same owner and roster, and the campaign it was in.
- The warband returns exactly as it was deleted. The delete changed nothing but `deleted_at`, so standings and history pick it up again.
- The delete copy now names the window: "kept, hidden, for 30 days, so within that time this can be reversed on request."
- No admin audit row is written; there is no admin audit table yet (the only audit tables are per-warband, §10.4).

Verified in demo mode (Restore → confirm → the row leaves the list, a status line confirms) and with `npm run db:test -- restore` (non-admins refused, a live warband is an error, owner unchanged).

### 35.5 Delete your own account (AVG/GDPR) ✅

_Live since 2026-11-04 (migration 0066)._ The privacy policy promised account deletion "at any time", but there was no way to do it in the app, and the dashboard route failed too: five author columns referenced the user with no `ON DELETE` action, so deleting the auth user was refused for anyone who had ever created a campaign or reported a battle.

- **Where:** Account › Your data › *Delete account*, at the bottom of the screen. Afterwards the sign-in screen confirms the deletion (Your data requires sign-in, so it can't show it itself). A danger button opens the unrecoverable confirm tier (§10.1 `ConfirmByTyping`). The impact is stated in full: what is gone, what is kept, and what happens to leadership. The phrase to type is "delete my account". *Keep my account* closes it.
- **`delete_my_account()`** (migration 0066), SECURITY DEFINER, for the caller only. Everything runs in one transaction, so a failure leaves the account untouched.
- **Gone:**
  - the auth user and profile;
  - warbands, with their objectives, photos, rating history and edits;
  - custom warband types, the collection, push subscriptions and visits;
  - comments and RSVPs;
  - friendly battles (no campaign, §34);
  - campaign log entries they wrote;
  - campaigns in which they are the only member.
- **Kept, anonymised:**
  - battles they reported in a campaign;
  - events they organised;
  - awards they granted;
  - campaigns they created that others are still in.

  The author column becomes null. Other players' standings and records don't change because someone left. Issue reports were already `on delete set null`.
- **Leadership:** a campaign they lead alone, with other members, passes to the member who joined first. This is the move a leadership transfer (0010) makes, and the 0010 trigger would otherwise refuse the cascade.
- **Photos:** file paths are queued in `storage_purge_queue` for Admin › Maintenance, like the 30-day warband purge.
- **This device:** signs out locally (the server session died with the user). It clears the battle draft and the per-account conveniences: undo list, last-used warband, active campaign, dismissed nudges. Theme, analytics consent and the tour flag stay.
- The privacy policy (§7, §8) now describes this, dated 4 November 2026 (the day it shipped), with a changelog entry.

✅ **Confirmed by the owner (2026-11-04):** the keep/remove split above, and the first-joined member as new leader. (The alternative considered was to refuse until the player transfers leadership, the way leaving a campaign does.)

Verified with `npm run db:test -- delete-account` (`supabase/db-tests/delete-account.sql`, 17 checks, anonymous callers refused). In demo mode the confirm flow works and the local keys are cleared.

### 35.7 The RLS matrix as an automated test ✅

§14.4's matrix is now a SQL test in the database harness (`npm run db:test`, PR #24): `supabase/db-tests/rls-matrix.sql`. Run it after any schema change. It needs no Supabase project and no second account. See §14.4 for what it covers.

The §49 cases in the same matrix cover `warband_ledger` visibility for the owner, a co-member of a private warband, and an unrelated user of a private campaign. They check toggling the ledger off and back on, soft deletion, source classification, coalescing, and the malformed-gold save. The SQL file also documents the manual `"gold": "abc"` check.

### 35.6 The remaining pre-scale indexes ✅

_Live since 2026-11-04 (migration 0067)._ §8.2 and §23.3 listed indexes to add before the scale test. Most were already in place:
- `warbands (owner_id)`, `(campaign_id)` and `(owner_id, created_at)`;
- `battles (reported_by, created_at)`;
- `profiles (created_at)`.

`campaign_members (campaign_id)` is the leading column of the primary key. Migration 0067 adds what was still missing:

- **`campaign_members (user_id)`**: "which campaigns am I in", behind the campaign list, the leaderless checks and the RLS membership subqueries.
- **`warbands (rating desc, id) where visibility = 'public' and deleted_at is null`**: the public gallery's filter and page order. `visibility` alone is not worth an index with two values.
- Foreign keys without an index, which makes deleting the parent scan the child (relevant to account deletion, §35.5):
  - `campaign_events (created_by)`
  - `campaign_log_entries (author_id)` and `(battle_id)`
  - `issue_reports (reporter_id)`
  - `admin_roster_views (admin_id)`, `admin_campaign_views (admin_id)` and `issue_replies (author_id)`, from tables added while this was waiting

`supabase/db-tests/indexes.sql` checks that all of them exist, that the planner uses the two query indexes, and that **no foreign key in `public` is left without a covering index**, so a future table that forgets one fails the test.

## 36. "Install the app" — making the PWA findable ✅

**Why.** Players ask for "an Android version". The app *is* installable already. Chrome's ⋮ menu → *Install app* gives it an icon, standalone window and app-drawer entry, but nobody finds that menu item. This section adds an in-app path to the same install, so the app offers itself instead of waiting to be found. No store build and no wrapper; the Play Store (TWA) route was considered and **deferred** (IP visibility of a store listing; see §36.8).

**Scope.** Client-only. No migration, no Edge Function, no new env variable. Three surfaces (Account card, Home nudge, push-hint link) driven by one module.

### 36.1 Installability baseline — verify, then two manifest tweaks

The manifest (`vite.config.ts` → `VitePWA.manifest`) already meets Chrome's install criteria: `name`/`short_name`, 192 + 512 + maskable icons, `display: standalone`, `start_url`/`scope` `/app`, and a service worker with a fetch handler (runtime caching, §2). Claude Code: **confirm in Chrome DevTools → Application → Manifest** on the production build that there are no installability errors before building any UI. A button that can never fire is worse than no button.

Two additions:
- **`id: '/app'`.** Without one, Chrome derives the app identity from `start_url`, which is `/app` today, so setting it explicitly **changes nothing for already-installed users**. It pins the identity, so a future `start_url` change (e.g. `/app?source=pwa`) can't orphan existing installs.
- **`screenshots` (optional, operator asset).** With at least one `form_factor: 'narrow'` screenshot plus the existing `description`, Chrome on Android shows the *richer install sheet* (app description + screenshots) instead of a one-line dialog. That noticeably improves the "is this a real app?" moment. Two or three 1080×1920 PNGs (roster, campaign, post-battle) under `public/screenshots/`. ❓ **Default: add when the owner supplies the images; the feature ships without them.**

The landing page (`/`, outside `scope`) is **not** an install surface. It doesn't link the manifest and shouldn't. Install starts once you're inside `/app`.

### 36.2 Capturing the prompt — `src/lib/install.ts`

Chromium (Chrome, Edge, Samsung Internet; Android and desktop) fires `beforeinstallprompt` when the page is installable and not yet installed. **It can fire before React mounts**, so the listener cannot live in a component:

- `src/lib/install.ts`, imported for its side effect at the **top of `main.tsx`**, before `root.render`. At module level it registers `beforeinstallprompt` (stash the event) and `appinstalled` (clear the event, set `installedThisSession = true`).
- Exposes a tiny external store, `getInstallState()` + `subscribeInstall(cb)`, and `promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'>`. React reads it via `useInstall()` (`useSyncExternalStore`), the same no-extra-dependency pattern as `analyticsConsent.ts`.
- `promptInstall()` calls `event.prompt()`, awaits `event.userChoice`, and **drops the stashed event either way**, because a prompt event is single-use. If Chrome later re-fires `beforeinstallprompt`, the listener picks the new one up.
- ❓ **`preventDefault()` on the event? Default: no.** Not calling it leaves Chrome's own mini-infobar / address-bar install icon in place as a second route. The stashed event's `prompt()` still works without it. Flip it only if the infobar and our Home card visibly double up in testing.

### 36.3 Platform classification

`getInstallState()` returns one of:

| State | Detected by | Shown |
| --- | --- | --- |
| `installed` | `matchMedia('(display-mode: standalone)').matches` **or** `navigator.standalone === true` (iOS) | Nothing: the user is already in the app. |
| `just-installed` | `appinstalled` fired this session | "Installed: open *Mordheim* from your home screen." No button. |
| `promptable` | a stashed `beforeinstallprompt` event | Primary button **Install app** → `promptInstall()`. |
| `ios` | iPhone/iPod UA, **or** `/Macintosh/` UA with `navigator.maxTouchPoints > 1` (iPadOS reports as a Mac; the same trap as the §19.4 push bug) | Manual steps for Share → *Add to Home Screen* (§36.5). |
| `android-manual` | Android UA, not standalone, no prompt event | Manual steps for ⋮ → *Install app* / *Add to Home screen*, plus the in-app-browser hint (§36.5). |
| `unsupported` | everything else (desktop Firefox/Safari) | Nothing. Desktop isn't the target, and there is no reliable install path to describe. |

Notes:
- **Why `android-manual` is common.** It's the state for Firefox Android, for Chrome after a dismissed prompt, for an Android user who already installed it but opened the link in the browser, and, importantly, for **in-app browsers**. Invites travel via WhatsApp and Discord (§8.5, §4.10), and links opened there land in a WebView that **cannot install anything**. The copy must say "open this page in Chrome first" rather than show steps that won't work there.
- Do **not** try to detect specific WebViews by UA. The heuristics are brittle and the same hint covers all of them.
- Desktop Chromium that fires the event lands in `promptable` and gets the button. It works and costs nothing, but it isn't a goal.

### 36.4 Surfaces

1. **Account → "Install the app" card** (`InstallSection` in `SettingsScreen.tsx`). The permanent home, and the one the owner asked for. Placed **directly after Appearance**: like the theme, it works signed in or out and is device-level, not account-level. Renders nothing in `installed` and `unsupported`.
2. **Home nudge** (`InstallNudgeCard`). Discoverability is the point, and Account is the screen people open least. ❓ **Default: yes, with limits.** Shown only to **signed-in users with ≥ 1 warband** (§26.4's empty-state Home must stay a single card), only in `promptable` / `ios` / `android-manual`, below the main content, never above the warband list. **Dismissible with ×**, stored per device in `localStorage` (`mordheim.installNudgeDismissed`, try/catch, convenience state per §2). Dismissing hides the nudge only, never the Account card. Same copy and actions as the Account card, in compact form.
3. **Push hint (§19.4).** `NotificationsSection`'s `unsupportedHint` on iOS currently says push needs a Home-Screen install. Add a link to the Account card's anchor (`#install`) so the explanation leads somewhere actionable.

### 36.5 Copy (English, into `strings.install`)

- Section heading: **Install the app**
- Intro: *Put Mordheim on your home screen. It opens full-screen like any other app, without the browser bar, and game-night reminders work on iPhone only once it's installed.*
- `promptable` button: **Install app** · after `dismissed`: fall back to `android-manual` copy (the event is spent).
- `just-installed`: *Installed. Open **Mordheim** from your home screen or app drawer.*
- `android-manual`:
  1. *In Chrome, tap the **⋮** menu (top right).*
  2. *Tap **Install app** (or **Add to Home screen**).*
  - Hint below: *Opened this from WhatsApp or Discord? Those can't install apps. Use ⋮ → **Open in Chrome** first.*
  - Footnote: *Already installed? Open it from your home screen instead of the browser.*
- `ios`:
  1. *Tap the **Share** button (the square with an arrow, at the bottom in Safari).*
  2. *Scroll down and tap **Add to Home Screen**.*
  3. *Tap **Add**.*
  - Hint: *Opened this from WhatsApp or Discord? Open the page in Safari first.*
- Home nudge title: **Play from your home screen** · dismiss `aria-label`: *Hide this tip*

Icons: Lucide `share` (iOS step 1) and `more-vertical` (Android step 1) from the existing SVG sprite. Add them to the sprite if missing. Steps are a numbered list inside the shared `Card`; the button is the shared `Button` (primary, `md`, §5.6). No new tokens.

### 36.6 Measurement

Through the existing closed PostHog event union in `src/lib/posthog.ts` (consent-gated, names only, §23.7). Add:

- `install_cta_shown` `{ surface: 'account' | 'home', state }`, once per surface per session
- `install_clicked` `{ surface }`, `promptable` only
- `install_prompt_result` `{ outcome: 'accepted' | 'dismissed' }`
- `app_installed`, from the `appinstalled` listener
- `install_nudge_dismissed`

❓ **Also record whether a session runs installed?** Default: **yes**, as a `display_mode: 'standalone' | 'browser'` property on the existing manual pageview. It isn't personal data, and it's the only way to see if installs actually *get used*. Without it the feature's success can't be read.

### 36.7 Acceptance tests

- Android Chrome, not installed: Account card shows **Install app**. Tap → native sheet → accept → card switches to *Installed…*, and the app appears in the drawer and opens standalone at `/app`.
- Same, dismiss the sheet → card falls back to the manual ⋮ steps without a dead button.
- Open the installed app → Account shows no install card; Home shows no nudge.
- Open the site link from WhatsApp on Android → manual steps + *Open in Chrome* hint (no button).
- iPhone Safari and iPad Safari (iPadOS Mac UA) → iOS steps. The iOS push hint links to the card.
- Home nudge: absent with 0 warbands; present with ≥1; × hides it for good on that device; the Account card is still there.
- Existing installs: after the `id: '/app'` change, an already-installed app is **not** duplicated or orphaned (Chrome treats it as the same app).
- No regression to the service worker (§2): no manifest or SW caching change beyond `id`/`screenshots`.

### 36.8 Out of scope / later

- **Play Store (Trusted Web Activity via Bubblewrap/PWABuilder).** Reconsider only if players specifically need the store. Prerequisites: `/.well-known/assetlinks.json` served by the Worker, a Play developer account, Google's closed-testing period for new personal accounts, and **a deliberate decision on the listing name and imagery**, because a store listing is far more visible to an IP takedown than an auth-gated web app (§3.3 discipline). Nothing in this section blocks it. The TWA would wrap the same `/app`.
- **iOS App Store.** Not viable for a thin web wrapper; not planned.
- `getInstalledRelatedApps()` to detect "installed but opened in browser". Chrome-only, needs `related_applications` self-reference. The manual footnote covers it for now.

### 36.9 Status — built ✅

Built as specified: `src/lib/install.ts` (side-effect import at the top of `main.tsx`), `useInstall`, `InstallSection` + `InstallNudgeCard` in `components/InstallCard.tsx`, manifest `id: '/app'`, the push-hint link, the five events and `display_mode` on the pageview. Decisions taken at their defaults: no `preventDefault()`; Home nudge on (≥1 warband, below Quick Actions); `display_mode` recorded.

- Step 1 of each manual list carries the icon (Lucide `EllipsisVertical` / `Share` from `lucide-react`, which the app already uses — there is no SVG sprite), so the copy says "tap the menu (top right)" rather than repeating the ⋮ glyph next to it.
- After a dismissed native sheet the card falls back to the manual steps on Android; on desktop Chromium it disappears (that state is `unsupported`), which is fine — desktop isn't the target.
- ◻️ **Operator:** confirm DevTools → Application → Manifest shows no installability errors on the production build (dev runs without the service worker, so it can't be checked there). `screenshots` still waits on images.

---

## 37. Share a warband to WhatsApp / Discord — one button, one flow ✅ _(reworks the "Share card" of the roster screen)_

**Why.** The share card already exists (`ShareableWarbandCard.tsx`, renderer `lib/warbandCard.ts`), but players don't use it. It is the last card at the bottom of the roster, below sharing settings, and it takes two taps before anything shareable appears ("Generate" → then "Share"). Players asked for a button that sends the card to WhatsApp or Discord. This section moves sharing up to a single, visible entry point and gives each platform the best path it actually supports.

**What the platforms allow — the constraint the design follows.**
- **Neither WhatsApp nor Discord accepts an image through a link.** `wa.me/?text=` carries text only. Discord has no prefill URL at all (same finding as §8.5 / `InviteShareButtons`).
- The **only way to put an image into the WhatsApp or Discord app** is the OS share sheet (Web Share API with `files`). The app cannot pick the target app itself. The player taps WhatsApp or Discord in the sheet.
- On **desktop** (Discord desktop, WhatsApp Web), file sharing via Web Share is patchy. The reliable path is **copy image to clipboard → paste**, via `navigator.clipboard.write([new ClipboardItem({'image/png': blob})])`.
- A **link** to a public roster (`/app/rosters/:id`) does work in both: the Worker already injects OG tags for bots (§4.7, `worker/index.js`), so the chat shows a preview. Today that preview image is the generic `og-card.png`, not the warband (see §37.6).

So the flow offers **image first, link second**, with the buttons each device can actually do.

### 37.1 Entry point

- A **Share** button with the Lucide `share-2` icon in the **roster screen header**, next to the warband name. It is visible without scrolling, on the owner's own warband.
- ❓ **Also on each warband row in the warband list? Default: no.** The roster is where a player looks at the warband they're proud of. A share icon on every list row adds clutter for a rare action.
- ❓ **Also on the public/shared roster view (`SharedWarbandScreen`) for non-owners? Default: no** for the image. A non-owner gets only the *copy link* action, since the warband is already public if they can see it. The owner decides when a card of their warband circulates.

### 37.2 The share panel

Tapping **Share** opens an inline panel at the top of the roster: expand-in-place, no modal, consistent with §10.1's no-pop-up rule. The panel **starts rendering the card immediately**, without a separate "Generate" step. The existing render takes well under a second, and a spinner in the preview box covers it.

The panel contains, top to bottom:

1. **Preview** of the PNG (existing renderer, unchanged; uses the unsaved `draft` as today).
2. **Image actions**, chosen by capability, checked once the blob exists:
   - `navigator.canShare({ files: [file] })` true (Android, iOS, some desktops) → primary button **Share image** with the WhatsApp + Discord logos side by side (reuse the SVGs from `InviteShareButtons`; extract them to `components/BrandIcons.tsx`). Small caption below: *Pick WhatsApp or Discord in the menu that opens.* Calls `navigator.share({ files: [file], text })`. `text` is described in §37.3.
   - `ClipboardItem` available → **Copy image**, shown as secondary on mobile and **primary on desktop**. Confirmation text *Copied. Paste it into Discord or WhatsApp.* (1.5 s, as in the invite buttons).
   - Always: **Download**, as a ghost button, the existing behaviour.
3. **Link actions**, only when the warband is **public**:
   - **WhatsApp**: `wa.me/?text=` link with `strings.roster.card.shareMessage(name, rating, link('share-whatsapp'))`.
   - **Discord**: copies a Discord-formatted message (name in bold, link on its own line so Discord unfurls it). This mirrors `InviteShareButtons` exactly, and the shared button styles should come from one place.
   - When the warband is **private**, this row is replaced by one line: *Want to send a link instead? Make the warband public in Sharing below.* It anchors to `WarbandSharingCard`. No inline visibility toggle here; §26.5's nudge already owns that choice.
4. A **Close** link.

The old `ShareableWarbandCard` section at the bottom of the roster is **removed**. One share surface, not two.

### 37.3 What travels with the image

- Public warband: `text` = *`{name}` · Rating `{rating}`* plus a newline and `…/app/rosters/{id}?ref=share-card`.
- Private warband: `text` = *Made with Mordheim Manager* plus a newline and `…/app?ref=share-card`. The private roster link would only show a "not visible" page to recipients.
- `?ref=share-card` is new, so add it to the §23.4 channel classification next to `share-whatsapp` / `share-discord`.
- ⚠️ **Test item:** some targets drop `text` when `files` are present, or send it as a second message (WhatsApp on iOS is known to vary). That is acceptable either way; the image is the point. Do **not** bake the URL into the PNG to compensate. The footer already shows `mordheimmanager.net`.

### 37.4 Card renderer — small fixes while we're here

- The card uses hard-coded **Grimdark** colours (`lib/warbandCard.ts`). Keep it that way; a share image should look the same regardless of the sharer's theme. No change.
- Chat apps recompress images. At 2× scale (2400 px wide) a long roster can produce a large PNG that WhatsApp downsizes heavily. ❓ **Default: keep 2×, but export as `image/jpeg` at quality 0.9 when the PNG exceeds 1.5 MB.** The dark flat colours compress well, and the file stays under WhatsApp's "send as photo" comfort zone. Measure on the largest warband in demo data before deciding.

### 37.5 Measurement

Extend the closed PostHog union (§23.7) with one event:
`warband_card_shared` `{ method: 'share_sheet' | 'copy_image' | 'download' | 'whatsapp_link' | 'discord_link', visibility: 'public' | 'private' }`. Fire `share_sheet` only when `navigator.share` resolves (a dismissed sheet throws), not on tap.
Plus `warband_share_opened`, so the funnel opened → shared can be read.

### 37.6 Later — the card *as* the link preview ❓

The nicest end state: a shared roster **link** unfurls in Discord/WhatsApp with **that warband's card** as the preview image, instead of the generic `og-card.png`. Two ways to do it:
- **(a) Client upload.** When the owner shares a *public* warband, upload the rendered PNG to Storage (`warband-cards/{id}.png`, public-read, overwritten on each share). The Worker's OG injection points `og:image` at it when present, falling back to `og-card.png`. Cheap, no server rendering; the preview is as fresh as the last share.
- **(b) Server rendering in the Worker** (e.g. satori + resvg-wasm). Always fresh, but it adds a heavy WASM bundle to the Worker, CPU time per crawler hit, and a second copy of the card layout to keep in sync.

**Default: (a), as a follow-up after §37.1–29.5 ship**, and only if link sharing turns out to be used (`whatsapp_link` / `discord_link` counts). It touches Storage policy (§11.2) and egress (§12.3), so it gets its own small migration and review then.

### 37.7 Acceptance tests

- Android Chrome: header **Share** → panel opens and preview appears without another tap. **Share image** → system sheet lists WhatsApp and Discord. Sending to each delivers the image (and the text, or not; see §37.3).
- iPhone Safari: same, via the iOS share sheet.
- Desktop Chrome: **Copy image** is primary; pasting into Discord desktop and WhatsApp Web posts the image.
- Public warband: WhatsApp link opens WhatsApp with message + link, and the recipient sees a preview. Discord copy → paste → link unfurls.
- Private warband: no link buttons; the hint jumps to the Sharing card. The share-sheet text contains no roster link.
- A dismissed share sheet logs nothing and shows no error.
- The old bottom-of-roster share card is gone; download still works.
- Unsaved edits (`draft`) appear on the card, as before.

### 37.8 Status — built ✅

`components/ShareWarbandPanel.tsx` replaces `ShareableWarbandCard.tsx` (removed); `BackHeader` gained an `action` slot for the header **Share** button, and reserves a right gutter when it has one so the floating help/dice buttons don't cover it. Brand marks moved to `components/BrandIcons.tsx`, shared with `InviteShareButtons`. Defaults taken: no share icon on list rows; the public/shared roster offers non-owners **Copy link** only, and only when the warband is actually `public` (a campaign-mate can see a private warband, but its link wouldn't open for anyone they sent it to — read via a small `fetchWarbandVisibility`). That copy fires `warband_card_shared` with `method: 'copy_link'`.

- `?ref=share-card` needed no change to §23.4: `classify()` already files every `share*` ref under `share`.
- **Copy image** is offered only for a PNG card (Chromium's clipboard takes PNG only). The JPEG fallback (§37.4, > 1.5 MB) is in place; the largest demo warband renders to ~220 kB, so it should rarely trigger.
- Not verifiable in the browser pane: the OS share sheet and pasting into WhatsApp/Discord — these stay on the §37.7 device checklist.

---

## 38. Player profiles & player directory ✅ (database live 2026-11-01, app merged 2026-11-02)

_Drafted 2026-10-31, revised the same day: profiles gained a **country** and an uploaded **profile photo**, and the section now includes a searchable **player directory** with **direct campaign invites**. New top-level section. Amends §4.5 (campaign screens), §4.6 (Account), §4.7 (Gallery), §8.1–§8.3 (profiles schema/RLS), §8.5 (invites — join codes stay, direct invites are added), §11 (photos) and §19.2 (comments) where noted; each amended section should carry a one-line pointer back here when this lands. If §38 is already taken in the repo, use the next free number and update the cross-references._

**Decisions (Evin, 2026-10-31):** country only, never region or city · profile photos visible to every signed-in player · directory sorted newest first · Mord Hive is separate — this directory is Mordheim Manager's own · "request to join" stays open (§38.11).

**As built (part A, migration 0059):** photos live in the existing private `images` bucket under an `avatars/{user_id}/` prefix rather than a new bucket, so 0013's private-bucket guard covers them too · `country` is `text` with a check, not `char(2)` (a `char(2)` truncation error fires before the check and gives the user a worse message) · display name stays 1–40 characters to match `MAX_DISPLAY_NAME` · list avatars come from `get_avatar_paths(uuid[])` because `avatar_path` can't be column-granted to `authenticated` without the gallery's anon read breaking · §38.0 audit: the 0038/0047 column grants already hide `last_seen_at` and every acquisition column and allow client UPDATE of `display_name` only — no defect · gallery rows are whole-row links, so the owner name there stays plain text (a nested link is invalid HTML); names link from Members, Standings and comments.

**As built (part B, migration 0060):** directory switches are their own RPC (`set_my_directory`) so the profile save and the switches can't overwrite each other · `get_player_profile` gains `discoverable` / `looking_for_campaign` · the invitee's card reads `my_campaign_invites()` (name, visibility, member count, inviter) and the profile's invite sheet reads `invite_options(uuid)`, so neither needs a new campaign RLS path · leaders see pending invites on the Players tab, with "Invite a player" linking to `/players` · admin "Remove from directory" on the player screen · db test `player-directory.sql` (23 checks).

**As built (follow-ups):** invite push is `supabase/functions/notify-campaign-invite` (deployed with verify_jwt off), called by the `campaign_invites_notify` trigger (migration 0062) through pg_net with only the invite id. No dashboard webhook — that stores the service-role key in the trigger — and no shared secret: the function only acts on a pending invite under 10 minutes old that it can claim atomically through `notified_at`, so an outside caller can at most trigger early the one push that was coming anyway. The invite message is left out of the push so another player's free text never lands on a lock screen first · the Campaigns nav icon carries a dot (not a count — unreadable at 56px) when invites are open, with the count for screen readers · §38.12's admin numbers are their own `admin_directory_stats()` (migration 0061) rather than two more keys on `admin_stats()`, whose whole body is copied by every migration that touches it; Overview shows "In directory" and "Invites accepted · 30d" · the JSON export carries your own profile fields (export-only; import ignores them) · privacy policy gains profile and directory paragraphs and two consent rows.

**Live (2026-11-01):** migrations 0059–0062 applied and recorded under those numbers; function deployed. Verified live: none of the new columns is client-selectable, anon can execute none of the 17 new functions, RLS on `campaign_invites`.

⚠️ **Found while deploying — affects all push, not only invites:** the Edge Functions have no `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` secrets (a test call returns `missing_env`), so no server push is sent today — game-night reminders included. And there is no webhook or trigger on `battles`, so `notify-battle-logged` is never called. ✅ Resolved 2026-11-02: both VAPID secrets are set in Edge Functions → Secrets, `VITE_VAPID_PUBLIC_KEY` is a Cloudflare **build** variable on the Worker, and the battles hook moved to the trigger pattern (0063, applied).

**For Claude Code — read first.**
- §38.0 is **report-only**: findings with file/line references, no edits in that pass. Several defaults below depend on its answers.
- ❓ marks a genuine open decision with a reasoned default; use the default unless Evin has overridden it.
- Migration numbers: the next free numbers after the latest in `supabase/migrations/` (0052 was the last known when drafted). Split into two migrations as in §38.10 so the directory/invite half can ship separately from the profile half.
- Every new RPC is `SECURITY DEFINER`, `set search_path = public`, revoked from `public`/`anon`, granted to `authenticated` only.

### Why

Today a player can only be found through a join code that someone sends them over WhatsApp. That works for an existing group and does nothing for someone who wants a campaign but doesn't have a group yet. Players are also a first-class object everywhere in the app (gallery, Members, Standings, comments, RSVPs), yet there's nowhere to tap a name and see who that is.

This section adds:
1. A **profile** per player: photo, name, country, bio, favourite warband, stats.
2. A **directory** to search players who have opted in, by country and other filters.
3. **Direct invites**: a campaign leader invites a player found in the directory, and that player accepts or declines.

**Principles**
- **Being findable is opt-in.** Nobody appears in the directory or can receive a direct invite until they switch it on. Every existing account, and the 100 seeded test users, start switched off.
- **A profile gathers what the viewer can already see.** It never becomes a new way to read a private warband, a campaign the viewer isn't in, or a BTB objective. The only new data it shows is counts (stats), in the §4.9.7 content-blind spirit.
- **Coarse location only.** Country, never a city, a region or coordinates.

### 38.0 Verify — report-only

1. Which RLS policies exist on `profiles` today (SELECT and UPDATE), and for which roles?
2. How are `acquisition_*`, `acquisition_self_report*` and `last_seen_at` kept from being read by clients: column-level grants, or only by never selecting them? §23.4 says no user may read them, including their own. If a plain `select *` on `profiles` returns them to `authenticated`, **report that as a defect before anything here ships**, because this section adds more profile reads.
3. Is there a client `UPDATE` path on `profiles` (e.g. for `display_name`)? Can it also write the acquisition columns?
4. Where is `display_name` edited in the UI today, if anywhere?
5. What type is `avatar_seed`, and which component renders it?
6. §11 photos: which storage bucket and path scheme, how images are downscaled client-side, and how URLs are produced (signed? batch `createSignedUrls`? cache lifetime?). The profile photo reuses that pipeline.
7. Push (migration 0028): which function sends a push, and is there a per-user opt-in table the invite push can respect?
8. Does an account-deletion path exist? If so, what does it remove?

### 38.1 Data model

**Migration A — `00NN_player_profiles.sql`:**

```sql
alter table profiles
  add column bio text
    check (bio is null or char_length(bio) <= 280),
  add column favourite_warband_type text
    check (favourite_warband_type is null or char_length(favourite_warband_type) <= 64),
  add column country char(2)
    check (country is null or country ~ '^[A-Z]{2}$'),       -- ISO 3166-1 alpha-2
  add column avatar_path text,                               -- storage path, never a URL (§3.1 ModelPhoto rule)
  add column discoverable boolean not null default false,    -- in the directory + can receive direct invites
  add column looking_for_campaign boolean not null default false;

-- No backfill. Everyone, seeded test users included, starts undiscoverable.
create index profiles_directory_idx
  on profiles (country, created_at desc)
  where discoverable;
```

- `country`: an ISO code, so the stored value is language-neutral. The client shows it with `Intl.DisplayNames(['nl'|'en'], {type: 'region'})`, with no dependency. The code list lives in `src/lib/countries.ts` as a plain array of codes, because `Intl` can name regions but can't list them. **No flag emoji**: Windows renders them as two letters, and the Sociaal-AI-Lab-style shared Windows PCs are a real audience.
- `bio`: plain text, ≤ 280 characters, no markdown and no rendered links. It is free text written by one user and read by others, so it can be reported (§38.8).
- `favourite_warband_type`: a warband type id from the bundled data. It isn't checked in SQL because the list lives in JSON (§3.3). The client validates with the §25.6 picker, and an unknown id renders as nothing.
- `discoverable` / `looking_for_campaign`: see §38.4. `looking_for_campaign` only has an effect when `discoverable` is true.

**TypeScript (§3.1 read models):**

```ts
type PlayerProfile = {
  id: string;
  displayName: string;
  avatarSeed: string;
  avatarPath: string | null;     // resolved to a signed URL by the client, see 27.3
  country: string | null;        // ISO alpha-2
  bio: string | null;
  favouriteWarbandType: string | null;
  discoverable: boolean;
  lookingForCampaign: boolean;   // false whenever discoverable is false
  joinedAt: string;
  stats: {
    battles: number; wins: number; losses: number; draws: number;
    warbands: number; campaigns: number;   // counts only, all visibilities
  };
};

type DirectoryRow = {
  id: string; displayName: string; avatarSeed: string; avatarPath: string | null;
  country: string | null; favouriteWarbandType: string | null;
  lookingForCampaign: boolean; joinedAt: string;
  publicWarbandCount: number;
};

type ProfileWarbandRow = {
  id: string; name: string; warbandType: string; rating: number;
  visibility: 'public' | 'private';
  campaignName: string | null;   // set when seen through a shared campaign
};

type SharedCampaignRow = { id: string; name: string; role: CampaignRole };

type CampaignInvite = {
  id: string; campaignId: string; campaignName: string;
  invitedUserId: string; invitedBy: string; invitedByName: string;
  status: 'pending' | 'accepted' | 'declined' | 'revoked';
  message: string | null; createdAt: string; respondedAt: string | null;
};
```

### 38.2 Profile read & write

**Header and stats: one RPC.** The stats need rows the viewer can't read directly (a stranger's standalone battles), and a definer function that returns only numbers is the safe way to expose them.

```sql
create or replace function get_player_profile(p_uid uuid)
returns table (
  id uuid, display_name text, avatar_seed text,    -- match real column types (§38.0 q5)
  avatar_path text, country char(2), bio text, favourite_warband_type text,
  discoverable boolean, looking_for_campaign boolean, joined_at timestamptz,
  battles int, wins int, losses int, draws int, warbands int, campaigns int
)
language sql stable security definer set search_path = public as $$
  select p.id, p.display_name, p.avatar_seed,
         p.avatar_path, p.country, p.bio, p.favourite_warband_type,
         p.discoverable, (p.discoverable and p.looking_for_campaign), p.created_at,
         coalesce(b.battles,0), coalesce(b.wins,0), coalesce(b.losses,0), coalesce(b.draws,0),
         (select count(*)::int from warbands w where w.owner_id = p.id and w.deleted_at is null),
         (select count(*)::int from campaign_members m where m.user_id = p.id)
  from profiles p
  left join lateral (
    select count(*)::int as battles,
           count(*) filter (where bt.data->>'result' = 'win')::int  as wins,
           count(*) filter (where bt.data->>'result' = 'loss')::int as losses,
           count(*) filter (where bt.data->>'result' = 'draw')::int as draws
    from battles bt where bt.reported_by = p.id
  ) b on true
  where p.id = p_uid and auth.uid() is not null;
$$;
revoke all on function get_player_profile(uuid) from public, anon;
grant execute on function get_player_profile(uuid) to authenticated;
```

The return list is the boundary. It never includes `last_seen_at`, an `acquisition_*` column or an email address, and adding a column to it is a privacy decision, not a refactor.

❓ **Stats over all battles, or only over what the viewer can see?** **Default: totals over all, counts only.** Opponents, scenarios, dates and campaign names are never included. For the directory this is what makes a stranger's profile useful ("has played 30 games"). If you want the stricter line, drop the battle columns and compute them client-side from what RLS returns.

**Warbands, campaigns together and honours: plain client queries under existing RLS**, with no new policy, exactly as in the principle above:
- **Warbands:** `owner_id = :id and deleted_at is null`, selecting only the `ProfileWarbandRow` columns, sorted by rating. A private warband that's visible only through a shared campaign gets a "Campaign only · {campaign}" label.
- **Campaigns together:** the player's `campaign_members` rows, which RLS limits to campaigns the viewer is in.
- **Honours:** `campaign_awards` on those warbands (§17.4 manual honours).

**Write: one RPC, never a client `UPDATE`**, so the acquisition columns can't be reached whatever §38.0 finds:

```sql
create or replace function update_my_profile(
  p_display_name text, p_bio text, p_favourite_warband_type text,
  p_country text, p_discoverable boolean, p_looking_for_campaign boolean
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if char_length(trim(p_display_name)) not between 2 and 32 then
    raise exception 'display name must be 2–32 characters';
  end if;
  update profiles set
    display_name           = trim(p_display_name),
    bio                    = nullif(trim(p_bio), ''),
    favourite_warband_type = nullif(trim(p_favourite_warband_type), ''),
    country                = nullif(upper(trim(p_country)), ''),
    discoverable           = coalesce(p_discoverable, false),
    looking_for_campaign   = coalesce(p_discoverable, false) and coalesce(p_looking_for_campaign, false)
  where id = auth.uid();
end $$;
revoke all on function update_my_profile(text,text,text,text,boolean,boolean) from public, anon;
grant execute on function update_my_profile(text,text,text,text,boolean,boolean) to authenticated;
```

If §38.0 finds an existing client UPDATE policy on `profiles` that's only used for `display_name`, move that caller to this RPC and drop the policy in the same migration.

❓ **Unique display names?** **Default: no.** The directory shows country and "Joined {month year}" next to the name, which is enough to tell two Robs apart.

### 38.3 Profile photo

Reuses the §11 photo pipeline (§38.0 q6). The things that differ:

- **Bucket** `avatars`, **private** (not a public bucket). Path `{user_id}/{uuid}.webp`, with a new uuid on every upload so a cached old URL never shows the new face, or the other way round.
- **Client-side processing before upload:** centre-crop to a square, downscale to **256×256**, encode WebP at about q0.8, which aims for ≤ 30 kB. Strip all metadata; re-encoding through a canvas drops EXIF, and with it any GPS location embedded in a phone photo. That matters more for a face than for a model photo. Reject non-image files and anything over 10 MB before processing.
- **Storage RLS (`storage.objects`, bucket `avatars`):**
  - INSERT / DELETE: only within your own folder (`(storage.foldername(name))[1] = auth.uid()::text`).
  - SELECT: `authenticated` only, with no `anon` policy, matching §11.5 and §19.2.
- **Setting it:** upload, then `set_my_avatar(p_path text)`. That RPC checks the path starts with `auth.uid()/`, writes `avatar_path`, and deletes the previous object. `clear_my_avatar()` removes the photo and falls back to the generated avatar from `avatar_seed`. `reroll_my_avatar()` gives a new seed for that generated avatar.
- **Display:** `<PlayerAvatar>` takes `avatarPath` + `avatarSeed`. With a path it shows the photo, otherwise the generated avatar. Signed URLs are fetched in **one batch per list** (`createSignedUrls`), never one request per row, with a lifetime of 1 hour and cached in TanStack Query under `['avatarUrls', paths]` for 50 minutes. Lists show 40px, the profile header shows 128px, and both use the same 256px file.
- **Egress:** 256px at ~30 kB × a directory page of 25 rows ≈ 750 kB worst case, uncached. That's acceptable at current scale (§ bundle/egress discipline). If it starts to show in the Supabase bill, add a 64px thumbnail variant for lists.
- **Moderation:** see §38.8. An admin can remove a photo.
- ✅ **Decided: photos visible to every signed-in player.** A photo that only some viewers see makes lists inconsistent, and anyone with an account could open the directory anyway. The real choice the user makes is whether to upload one at all, so the upload card says plainly: "Every signed-in player can see this photo."

### 38.4 Directory

**Opting in.** The Account Profile card (§38.7) has two switches:
- **"Show me in the player directory"** (`discoverable`). Off by default. When on, you can be found and you can receive direct campaign invites.
- **"I'm looking for a campaign"** (`looking_for_campaign`). Only enabled while the first switch is on.

Directly under the switches the card shows what becomes visible: photo, name, country, favourite warband, number of public warbands, and "looking for a campaign".

**Search RPC:**

```sql
create or replace function search_players(
  p_country char(2) default null,
  p_warband_type text default null,
  p_looking_only boolean default false,
  p_query text default null,              -- name contains, case-insensitive
  p_before timestamptz default null,      -- keyset cursor on created_at
  p_limit int default 25
) returns table (
  id uuid, display_name text, avatar_seed text, avatar_path text,
  country char(2), favourite_warband_type text, looking_for_campaign boolean,
  joined_at timestamptz, public_warband_count int
)
language sql stable security definer set search_path = public as $$
  select p.id, p.display_name, p.avatar_seed, p.avatar_path,
         p.country, p.favourite_warband_type, p.looking_for_campaign, p.created_at,
         (select count(*)::int from warbands w
            where w.owner_id = p.id and w.visibility = 'public' and w.deleted_at is null)
  from profiles p
  where auth.uid() is not null
    and p.discoverable
    and p.id <> auth.uid()
    and (p_country is null or p.country = p_country)
    and (p_warband_type is null or p.favourite_warband_type = p_warband_type
         or exists (select 1 from warbands w where w.owner_id = p.id and w.visibility = 'public'
                      and w.deleted_at is null and w.warband_type = p_warband_type))
    and (not p_looking_only or p.looking_for_campaign)
    and (p_query is null or p.display_name ilike '%' || replace(replace(p_query, '%', ''), '_', '') || '%')
    and (p_before is null or p.created_at < p_before)
  order by p.created_at desc
  limit least(greatest(p_limit, 1), 50);
$$;
revoke all on function search_players(char,text,boolean,text,timestamptz,int) from public, anon;
grant execute on function search_players(char,text,boolean,text,timestamptz,int) to authenticated;
```

- The warband-type filter matches the player's favourite **or** any of their public warbands. "Who plays Skaven near me" is the real question, and a private warband is never used, not even to filter (that would leak that it exists).
- `p_query` is stripped of `%` and `_` so a search can't turn into a pattern that matches everyone.
- No trigram index yet; `ilike` over a few hundred discoverable rows is trivial. Add `pg_trgm` when the directory passes ~5,000 discoverable players.
- ✅ **Sort order — decided: newest first** (stable for the keyset cursor). Recent activity would be more useful ("players who are actually around"), but it would expose a coarse version of `last_seen_at`, which stays admin-only (§38.11). Revisit only together with that decision.
- ✅ **Region below country — decided: no, country only.** In a small country "Utrecht" plus a name and a photo is close to identifying a person. Players can still write "Rotterdam area" in their bio if they want to.

**Screen: `/players`, "Find players".** Reached from the Campaigns tab ("Find players" next to "Join with code") and from a campaign's Players tab for leaders ("Invite a player").
- Filter bar: country (searchable picker, **defaulting to the viewer's own country** if set), warband type (§25.6 picker), a "Looking for a campaign" toggle, and a name search with a 300ms debounce.
- Results: `useInfiniteQuery` with Load more (same pattern as §4.7). Each row shows avatar, name, country name, favourite warband, public warband count, and a "Looking for a campaign" badge. Tapping opens the profile.
- If the viewer isn't discoverable themselves, a quiet banner at the top says: "You're not in the directory. Others can't find you." with a link to the Account card. It's not a gate; looking without being listed is allowed.
- Empty state for a country with no results: "No players found in {country} yet." plus a "Search all countries" button that clears the country filter.

### 38.5 Direct campaign invites

Join codes (§8.5) stay as they are, and they remain the way to bring in someone you already know. Direct invites are for players found in the directory.

**Migration B — `00NN_campaign_invites.sql`:**

```sql
create table campaign_invites (
  id              uuid primary key default gen_random_uuid(),
  campaign_id     uuid not null references campaigns(id) on delete cascade,
  invited_user_id uuid not null references profiles(id) on delete cascade,
  invited_by      uuid not null references profiles(id) on delete cascade,
  status          text not null default 'pending'
                    check (status in ('pending','accepted','declined','revoked')),
  message         text check (message is null or char_length(message) <= 200),
  created_at      timestamptz not null default now(),
  responded_at    timestamptz
);

-- One open invite per player per campaign.
create unique index campaign_invites_one_pending
  on campaign_invites (campaign_id, invited_user_id) where status = 'pending';
create index campaign_invites_invitee on campaign_invites (invited_user_id, status);

alter table campaign_invites enable row level security;

-- Read: the invitee, and the leaders of that campaign.
create policy campaign_invites_select on campaign_invites for select to authenticated
  using (invited_user_id = auth.uid() or is_campaign_leader(campaign_id));

-- No INSERT/UPDATE/DELETE policies: every write goes through the RPCs below.
```

**RPCs:**

- **`invite_to_campaign(p_campaign uuid, p_user uuid, p_message text)`**, which checks in order:
  1. the caller `is_campaign_leader(p_campaign)`;
  2. the campaign is not soft-deleted;
  3. the invitee is `discoverable` (**this is the only way to receive a direct invite**: an undiscoverable player can't be invited even if the leader knows their id);
  4. the invitee is not already a member;
  5. the invitee hasn't **declined an invite to this campaign in the last 30 days** (a "no" holds, and a leader can't keep pressing);
  6. the campaign has **fewer than 20 pending invites** and the caller has sent **fewer than 30 invites in the last 24 hours** across all campaigns (spam ceiling).

  Then it inserts with `invited_by = auth.uid()`. Each failure raises a distinct, user-readable message ("Already a member", "This player declined recently", …).
- **`respond_to_campaign_invite(p_invite uuid, p_accept boolean)`**: the caller must be the invitee and the invite must be `pending`. On accept it inserts a `campaign_members` row with role `player` (through the same path joining by code uses, so every existing membership trigger fires), and both steps happen in one transaction. It then sets the status and `responded_at`.
- **`revoke_campaign_invite(p_invite uuid)`**: any leader of that campaign, pending invites only.

**Notification.**
- **In-app:** a "Campaign invites" card at the top of the Campaigns tab whenever the user has pending invites, plus a count dot on the Campaigns tab icon. Each invite shows the campaign name, who invited you, the message, member count, public/private, and Accept / Decline buttons. Decline doesn't ask for a reason.
- **Push:** if the invitee has push enabled (§38.0 q7), send "{leader} invited you to {campaign}". This uses the existing sending path and adds no new opt-in. ❓ **Default: yes**, an invite is exactly the kind of thing push is for. If the existing push opt-in is per category, add an "Invites" category that's on by default.
- **Leader side:** the campaign's Players tab gets a "Pending invites" list for leaders (name, sent date, Revoke). The activity feed records "{player} joined (invited by {leader})" on accept, and nothing on decline, because a declined invite is nobody else's business.

**Private campaigns:** a leader can invite to a private campaign. The invitee sees the campaign's name and member count on the invite card, through the invite row and not through campaign RLS. That's the minimum they need to decide, and the leader chose to share it by inviting. They see nothing else until they accept.

### 38.6 Profile page — `/players/:id`

Top to bottom:
1. **Header:** photo or generated avatar (128px), display name in the heading serif, country name, "Joined {month year}", "Favours: {warband type}" if set, and a "Looking for a campaign" badge when that's on.
2. **Invite to campaign**: shown when the viewer leads at least one campaign the player isn't in **and** the player is discoverable. It opens a sheet: pick one of your campaigns (campaigns where they're already a member or already have a pending invite are listed but disabled, with the reason), an optional message (≤ 200, with a counter), then Send.
3. **Bio**, if set, with line breaks preserved and nothing else.
4. **Stat row:** Battles · W/L/D · Warbands · Campaigns, in tabular-lining numerals (§5.2). Zero is shown as 0.
5. **Warbands** (§38.2), which open the read-only roster.
6. **Campaigns together**, only when there is at least one.
7. **Honours**, only when there is at least one.
8. **Report**: a footer link (§38.8), not shown on your own profile.

**Your own profile** is the same page with an **Edit profile** button and one line of text: "Others see your public warbands, plus any in campaigns you share with them." Your private warbands carry a "Private" label. If you're not discoverable, a second line says so, with a link.

**A non-discoverable player's profile** can still be opened by tapping their name somewhere you've come across them (Members, comments, gallery). It simply has no Invite button and doesn't appear in `/players`.

### 38.7 Account — Profile card (amends §4.6)

Fields, in order:
- **Photo**: preview with "Upload photo" / "Remove photo" buttons, and "New avatar" when there's no photo. Under it: "Every signed-in player can see this photo."
- **Display name**
- **Country**: searchable picker, with an empty option ("Not shown").
- **Favourite warband**: §25.6 picker.
- **Bio**: with an x/280 counter.
- **Directory**: the two switches from §38.4, with the "what becomes visible" line.
- **View my profile** link.

Save calls `update_my_profile`; the photo saves straight away through its own upload flow. The `/profile` → `/account` redirect stays; the new pages live under `/players`, so they don't collide with that old path.

**`<PlayerLink userId displayName />`**: a link to `/players/:id` when signed in, plain text when signed out. It replaces bare display names in the gallery rows and shared roster header (§4.7), the Members panel and Standings (§4.5), comments (§19.2), RSVP lists (§19.1), and the activity feed and log author lines (§17.3). Admin screens keep linking to `/admin/players/:id`. **`<PlayerAvatar>`** (40px) appears in front of the name in Members, comments and directory rows. It doesn't appear in Standings, where space is tight on a phone.

### 38.8 Moderation

A photo and a bio are user content that other users see, and the directory puts them in front of strangers. That's a larger moderation surface than comments (§19.2), so:

- **Report** on the profile page files into `issue_reports` with context `{kind: 'profile', userId, hasPhoto, hasBio}`, so the existing admin inbox (§4.9.3) handles it without a second inbox.
- **Admin actions** on `/admin/players/:id`: "Remove photo" and "Clear bio". These are new definer RPCs `admin_clear_avatar(uid)` and `admin_clear_bio(uid)`; each asserts `is_admin()` on its first line and deletes the storage object along with the column value. "Remove from directory" (`admin_set_discoverable(uid, false)`) is a third action for directory spam.
- **Admin photo access:** the admin sees the photo the same way any signed-in user does. §4.9.7's "no content" rule is about warband/battle/objective data, and an avatar is already public to every signed-in user, so this isn't an exception to it.
- ❓ **Automated image checking?** **Default: no**, which keeps cost and dependencies down. The report path and admin removal are the safety net. Revisit if a report ever arrives.

### 38.9 Privacy, export, deletion

- **Privacy page copy** gains: what the profile shows, that the directory is opt-in, that country is the only location stored, that photos are visible to every signed-in player, and that photo location data is stripped before upload.
- **JSON export (§4.6)** includes your own profile fields (name, country, bio, favourite warband, the two switches) and, if present, the photo's storage path. It doesn't include the image itself; the user already has it.
- **Account deletion** (§38.0 q8): if it exists, it must also delete the `avatars/{uid}/` folder. Rows in `campaign_invites` go via `on delete cascade`. If it doesn't exist, record that as a gap; it is not in scope here.
- **Mord Hive** is separate (decided): this directory, country and photo are Mordheim Manager's.

### 38.10 Build order

**Part A: profiles**
1. §38.0 report. Stop if q2 or q3 finds a defect, and fix that first.
2. Migration A: profile columns, `get_player_profile`, `update_my_profile`, avatar RPCs, the `avatars` bucket and its storage policies.
3. `src/api/profiles.ts`, `src/hooks/usePlayerProfile.ts`, `src/lib/countries.ts`, `<PlayerAvatar>` with batched signed URLs, and demo-mode data.
4. `/players/:id` (without the Invite button), the Account Profile card, and `<PlayerLink>` rolled out.
5. Report path, plus the admin remove-photo / clear-bio actions.

**Part B: directory and invites**
6. Migration B: `search_players`, `campaign_invites`, and the three invite RPCs.
7. `/players` directory screen.
8. Invite sheet on the profile, "Pending invites" for leaders, the invite card and badge on the Campaigns tab, and push.
9. Admin "Remove from directory".
10. Analytics (§38.12), privacy copy, export, changelog.

### 38.11 Non-goals

- **Following, friends, DMs or chat.** The invite message (≤ 200 characters, one per invite) is as close as it gets. Conversations happen in WhatsApp or Discord, which the group already uses.
- **City, region, postcode or distance search** (§38.4).
- **Showing last-seen or online status.** `last_seen_at` stays admin-only (§4.9.4, §23.2), in the directory too.
- **"Request to join" from the player side.** Invites go from leader to player. A player who's looking for a campaign sets the badge and waits, or browses public campaigns. ❓ This is a natural follow-up if the directory gets used; it would be its own section.

### 38.12 Analytics

Owned events via `track.ts` (§23), never with a target user id or any field values:
- `profile_viewed {own: boolean}`
- `profile_edited {fields: string[]}`: field names only
- `directory_searched {country: boolean, warbandType: boolean, lookingOnly: boolean, query: boolean}`: which filters were used, not what they were
- `invite_sent`, `invite_responded {accepted: boolean}`, `invite_revoked`
- `directory_optin {on: boolean}`

Admin Overview (§4.9.2): add **discoverable players** and **invites sent / accepted (30d)** to `admin_stats()`. These are the numbers that show whether the directory is used at all.

### 38.13 Acceptance checks

- [ ] A newly registered account and every existing or seeded account start with `discoverable = false` and don't appear in `/players`.
- [ ] `search_players` never returns an undiscoverable player, never the caller themselves, and fails as `anon`. Check the raw response: no `last_seen_at`, acquisition field, email or bio in directory rows.
- [ ] Searching "%" or "_" doesn't return everyone.
- [ ] The warband-type filter never matches through a **private** warband.
- [ ] `invite_to_campaign`: rejected for a non-leader, for an undiscoverable invitee, for an existing member, for a second pending invite, within 30 days of a decline, and above the 20-pending / 30-per-day ceilings.
- [ ] Accepting creates exactly one `campaign_members` row (role `player`), and the existing membership triggers fire. A failed member insert leaves the invite `pending`.
- [ ] A declined invite doesn't appear in the activity feed.
- [ ] Profile: B's private warband that isn't in a shared campaign is absent; one in a shared campaign is present with "Campaign only".
- [ ] A photo upload from a phone with GPS EXIF: download the stored file and confirm it has no EXIF, is 256×256 and is under ~40 kB.
- [ ] Storage: A can't upload into or delete from `avatars/B/`. A signed-out request for an avatar object fails.
- [ ] Replacing a photo deletes the old object, and so does admin removal.
- [ ] Bio over 280, message over 200, or a malformed country code is rejected by the database, not only by the form.
- [ ] Signed out: names are plain text, and `/players` and `/players/:id` show a sign-in prompt.
- [ ] At 375px: directory rows, profile header and invite sheet fit without horizontal scroll, and numbers are ≥ 14px (§5.4).
- [ ] Both themes: badges and buttons use tokens (`var(--on-accent)` for button text), with no hard-coded colours.

## 39. Profiles: where they live, and how the page should look ✅ _(built 2026-11-02; see 39.9)_

**Why.** §38 built the profile and the directory, but placed them where there was room rather than where players will look. Nobody has used them yet (2026-11-02: 0 discoverable players, 0 photos, 0 countries, 0 invites), so this is the cheap moment to move them. This section records what was measured in the app (demo mode, 375×812), what comparable apps do, and a proposal with defaults.

### 39.1 What the app does today (measured)

- **Your own profile is three steps and a scroll away.** Account tab → the Profile card, the fifth card, starting at y≈1030 (below the first screen) → "View profile". The card is ~1,050px tall, so the edit form is now the bulk of the Account screen.
- **The directory has two doors, both in Campaigns.** A button on My Campaigns and the leader's Pending invites. Nothing on Home, in the nav or on Account leads there, so a player who *wants* a campaign — the person the "Looking for a campaign" badge is for — has no obvious path to it.
- **On `/players` and `/players/:id` no tab is lit.** All seven nav items are inactive, so the player loses their place.
- **The header says "Player"** and the name is repeated below it in the hero.
- **The page is a plain card stack.** Only the avatar uses the app's plate style (2px `ink` border). The record is a generic four-number strip with `2/3/0` packed into one cell. Your own view opens with an explanatory card ("Others see your public warbands…") above your bio, which pushes the content down.
- **The directory's filter card** fills most of the first screen before the first result.

### 39.2 What comparable apps do

- **Tab count.** Material 3 puts 3–5 destinations in a navigation bar; Apple's HIG shows five tabs on iPhone and folds the rest into "More". This app already has seven (§5.6, conflict 7), so **a Players or Profile tab is out**. Profiles have to live inside existing tabs.
- **"You" tab** (Strava, Discord, Duolingo): the account tab *opens on your own identity* — avatar, name, a "view profile" link — with settings below or behind a gear. Instagram and X go further and make the profile the tab, with settings behind a gear on it.
- **Closest analogue: chess.com / lichess**, hobby games with player records. A profile is an identity header (avatar, name, country, member since), a record by mode, recent games and clubs. Your own profile and the public one are **the same page**; yours adds "Edit". Finding players sits under the *social* section (Community → Players, Social → Clubs), not under settings.
- **Mapped onto this app:** the social unit is the campaign, so the directory belongs with Campaigns. Identity belongs at the top of Account.

### 39.3 Placement — proposal

1. **Account opens on you.** A compact identity header at the top of the Account screen: small avatar, name, country, a directory status chip ("Listed" / "Not listed"), and **View profile ›**. The edit form moves off the screen to its own route, `/account/profile` (Back returns to Account), so Account goes back to being short. Existing `/account#profile` links redirect there.
   - ❓ **Rename the tab "You"? Default: no.** It has been renamed twice already (§4.6), and "Account" is accurate. The header does the work.
2. **Players belong to Campaigns.** The Campaigns tab claims `/players` and other players' `/players/:id` (`activeFor`). Your own profile lights **Account**.
3. **Directory doors, in addition to the existing two:**
   - **My Campaigns, for everyone,** not only leaders: a "Find players" row under the campaign list.
   - **The no-campaign empty state** (My Campaigns and Home's campaign card): "Looking for a group? Find players near you", plus a one-tap **I'm looking for a campaign** switch that turns on `discoverable` + `looking_for_campaign` together, with the §38 privacy line shown right there.
   - **The Account identity header's status chip** links to the directory switches.
   - ❓ **A Home card advertising the directory to everyone? Default: no.** §26.4 keeps Home to one card for new players, and existing campaign players don't need it.
4. **Names keep linking** from Members, Standings, comments and RSVPs (§38). The gallery stays plain text (a nested link is invalid HTML).

### 39.4 The profile page — proposal

Order, top to bottom:

1. **Header** — `BackHeader` title is the **player's name** (blackletter, truncating), so history and Back read correctly. On your own profile, **Edit** sits in the header's `action` slot instead of a card.
2. **Hero plate** — the avatar plate (unchanged, `lg`), then the meta in one line, *Netherlands · since January 2026*, the favourite warband as a small chip, and the **Looking for a campaign** badge. The name isn't repeated here.
3. **Actions** — directly under the hero: **Invite to campaign** (leaders, discoverable players). On your own profile, a one-line visibility strip replaces the explanatory card: *Visible to signed-in players · Not in the directory — Change*.
4. **Bio.**
5. **Record as a profile block.** Render the stats with the §5.3 `ProfileBlock` look: a small-caps header row `BATTLES W L D WARBANDS CAMPAIGNS`, values beneath, heavy 2px `ink` frame. W, L and D get their own columns instead of `2/3/0`. A player's record reads as *their statline*. That is the app's signature element, and it ties the page to the rulebook look instead of a generic dashboard. At 375px, six columns fit at the 14px floor by dropping cell padding (as §5.3 already does for nine).
6. **Warbands** — unchanged rows, plus the warband photo thumbnail where one exists, since that is the most personal thing a player has made.
7. **Honours** — moved **above** campaigns; they are the bragging rights.
8. **Campaigns together.**
9. **Report** — small link at the foot (unchanged).

- **Empty own profile.** Most accounts will have nothing filled in. On your *own* profile only, show missing pieces as tappable chips under the hero: *Add a photo · Add your country · Write a bio*. No completeness percentage. Other people's empty profiles just render less, with no nagging.
- **Tablet/desktop (md+).** Two columns: hero, actions, bio and record on the left; warbands, honours and campaigns on the right. Today it's a single 2xl column.

### 39.5 Directory screen

- Filters collapse to one row: the **country chip** (defaulting to your own country, as now) plus a **Filters** disclosure holding warband, name and "looking only". The first results then start above the fold at 375px.
- ❓ **Remember the filters per device? Default: yes**, in `localStorage` (try/catch, convenience state per §2).

### 39.6 Build order (each step shippable on its own)

1. Nav active states (`activeFor` on Campaigns; own profile → Account). Tiny, and fixes the lost-place bug.
2. Account identity header + `/account/profile` edit route + redirect.
3. Profile page: header/title, action placement, record as a profile block, honours order, own-profile chips.
4. Directory doors: My Campaigns row for everyone, the no-campaign empty state with the one-tap switch.
5. Directory filter row.

### 39.7 Measurement

`profile_viewed { own }` and `directory_searched` already exist. Add one event, `directory_opened { surface }`, with the closed set `my_campaigns | empty_state | invites | direct` (see 39.9), to see which door gets used. Names only, consent-gated, §23.7.

### 39.8 Acceptance

- [ ] On `/players` and on another player's profile, Campaigns is lit; on your own profile, Account is.
- [ ] Account's first screen at 375×812 shows the identity header and Appearance; the edit form is on `/account/profile`, and old `#profile` links land there.
- [ ] A player with no campaign reaches the directory from My Campaigns and from Home's empty state in one tap, and can turn on "looking" from there.
- [ ] The profile header title is the player's name; the record renders as a framed table with W, L and D in separate columns, and numbers ≥ 14px at 375px.
- [ ] Own empty profile shows the add-chips; someone else's empty profile shows none.
- [ ] Both themes: no hard-coded colours (§5.5).

### 39.9 Status — built ✅

Built as proposed, every ❓ at its default: the tab stays "Account", no Home card for everyone, filters remembered per device. Checked in demo mode at 375×812 and 1100×900: tabs light correctly, the old `/account#profile` link lands on `/account/profile`, `#directory` scrolls to the switches, a remembered "looking only" filter reopens as "Filters (1)", and the directory's first result moved from about y≈700 to y≈313.

Deviations, each for a reason found while building:
- **The record has four columns, `BATTLES W L D`**, not six. Six full small-caps heads need ~350px at the 14px floor and a phone card has 339px, and shortened heads ("Bands", "Camps") read worse than a caption. Warbands and campaigns totals sit in a caption line under the block (*2 warbands · 6 campaigns*), and four columns is how the book prints a short profile anyway.
- **`directory_opened` surfaces are `my_campaigns | empty_state | invites | direct`.** The Account chip leads to the directory *switches*, not the directory, so `account` had nothing to count; `direct` covers a reload or a pasted link (router state doesn't survive those, so the first door isn't counted twice).
- **On an empty My Campaigns, the lower "Find players" button is hidden**, since the Looking-for-a-group card directly above it offers the same link.
- **The one-tap switch, turned off, clears "looking" but keeps the listing.** Leaving the directory is the bigger decision and stays in the profile form.

---

## 40. Navigation and structure — five tabs, Account behind the avatar ✅ _(built 2026-11-02)_

**Why.** By §39 the app had 64 routes behind seven tabs, icon-only on phones (eight signed out). Eight destinations — dice, map, solo, gallery, shared rosters, compare, custom warbands, admin — lit no tab at all. Account was ten cards of equal weight (~2,700px at 375px) mixing identity, device settings, data, sign-out, activity, admin and game data. A campaign had no address of its own: `/campaign` meant "the active one on this device". The structure audit and recommendations that led here are in the project docs (`app-structuur-overzicht.md`, `app-structuur-aanbevelingen.md`).

Decisions (Evin, 2026-11-02): Trading leaves the nav; the Battle tab is labelled **Play**; everything else at the recommendation's defaults — Account as the header avatar, campaign tabs as URL segments, theme in Settings rather than on Account.

### 40.1 One table decides the lit tab
`navTargetForPath(pathname, userId)` → `home | warbands | play | campaigns | rules | account | null`. First match wins; your own `/players/:id` lights the avatar, others' light Campaigns. Replaces `activeFor` / `alsoActiveFor` / `notActiveFor`. `npm run build` runs `check-nav-coverage.mjs` (bundles `navTabs.ts` with esbuild, reads routes from `App.tsx`, skips redirect-only routes and the sign-in flow). `npm run nav-coverage` lists the routes.

### 40.2 Tabs, header and the avatar
- **Five tabs** with labels (12px, §5.4 floor) on phones; the rail is unchanged in shape.
- **`TabHeader`** (title · optional action · `AccountButton`) on tab roots; detail screens keep `BackHeader`. Signed out, the avatar slot is a **Sign in** link. The rail's foot shows your avatar and name (→ Account) or Sign in; `AuthNavButton` is gone — signing out is on Account.
- **No floating controls.** The `?` tour button and the dice button no longer float over headers (and the `pr-14` header padding they forced is gone). Dice sits in every header's corner (see *One header corner*, below). The tour still runs once for a new player, now ends on the avatar (6 stops), and is replayed from Help & about (it opens Home first so the avatar is on screen).

### 40.3 Sections
- **Home:** resume card (games in progress) · last-opened campaign with its next game night and *Open campaign ›* · your three last-used warbands (*All N warbands ›*) · *Start a battle*. Quick Actions and About left the signed-in Home; the signed-out Home keeps About.
- **Warbands:** sub-tabs *Mine · Gallery · Rules* (Public renamed). A *Tools* list: Compare (2+ warbands), Custom warband types. `/gallery`, `/rosters/:id`, `/compare`, `/custom-warbands`, `/trading` and the Trading Post light Warbands. The roster's battle button reads *Continue battle* when this warband has a game in progress.
- **Play (`/play`):** resume card · *Start a battle* (warband list, last used first) · *At the table*: Dice roller, Battlefield generator (beta), Solo battle (beta) · Your Battles. `/post-battle` redirects here. The battle flow keeps its `/warbands/:id/…` URLs and lights Play.
- **Campaigns:** header links *Campaigns · Players* (the directory, `/players`). Each card is a link to the campaign; *Switch to this campaign* and the join code on the card are gone (the code is on the campaign's Players tab). Create and join open the new campaign. The empty state also carries the §26.6 friendly-game card (moved from the deleted `/campaign` first-run screen).
- **A campaign's own address:** `/campaigns/:id` and `/campaigns/:id/{standings|players|territory|settings}`, `/events`, `/events/:eventId`, `/calendar`. Tab switches replace history, so Back leaves the campaign. Opening one stores it as *last opened*, which only Home reads. `/campaign` and everything under it redirect to the last-opened campaign, keeping the query string (`?claim=`).
- **Narrative log keeps its name** (*Campaign Log*, §17.3): a rename to *Chronicle* was built and reverted on 2026-11-03 at Evin's request.
- **Warband screens read their own campaign** (`useWarbandCampaign`, §34.4) for battle history — Trading Post, model and henchmen detail used the active campaign before.

- **One sub-tab look (2026-11-03):** `SubTabs` is the only sub-tab row — Warbands (*Mine · Gallery · Rules*), Campaigns (*Campaigns · Players*), a campaign's five tabs and the Trading Post (*Shop · Trading Rules*). Always inside the header under the title (`TabHeader` / `BackHeader` children), 40px, `text-xs sm:text-sm`. Route tabs replace history. The Campaigns section keeps one title (*Campaigns*) on both its screens, as Warbands does.

- **One header, one footer (2026-11-03).** Every in-shell screen uses `TabHeader` (tab roots — Home's banner variant has the same padding, rule and avatar slot) or `BackHeader` (everything else). Rules, Gallery, the Trading picker, Battlefield generator, the three Solo screens, a warband's rules page and Admin dropped their own headers; Beta is a `badge` on `BackHeader`, intro text sits at the top of the page body, and a screen's own controls (sub-tabs, Rules search, the wizard's progress bar, Admin's scrolling tabs) go in the header's children slot. Only the sign-in screens (outside the shell) keep their centred header. Footer: `ActionBar` is the one sticky bar above the tab bar — the save bar and the pre-battle / during-battle / post-battle "next stage" buttons use it — and every bottom offset includes `env(safe-area-inset-bottom)`, as the tab bar does.

- **One header corner (2026-11-04).** Every in-shell header — `TabHeader`, `BackHeader` and Home's banner header — ends in `HeaderTools`: **dice · avatar**, in that order, so a roll is one tap from any screen. This reverses "detail screens have no avatar": the avatar is now on every screen, and on Account's own screens it carries the ember ring (so Account now lights on phones, superseding the §40.6 note). The Rules screen's inline dice row is gone (the header has it); its title is the tab name, *Rules*. Shared classes live in `components/headerStyles.ts` (`HEADER_SHELL`, `HEADER_ROW` — 44px whatever it holds, `HEADER_TITLE`, `HEADER_CONTROL`). Every header action is a `HeaderAction`: 40px, ink outline, ember icon, label from `sm`, icon-only on phones — *New Warband* (was a filled primary button), roster *Share* and *Copy link* (were bare text links), profile *Edit* (was a 44px outlined button). The *Create a warband* button in the empty state stays primary.

- **Play is public (2026-11-03)**, like the dice roller and map it lists: signed out, *Start a battle* is a sign-in card and the resume card and Your Battles are hidden; Solo still asks you to sign in. Account screens still light no tab on phones (§40.6), by decision.
- **`nav_tab_tapped { tab, surface }`** (`tab`: `home|warbands|play|campaigns|rules|account`; `surface`: `bar|rail|header`) — the §40.5 measurement, consent-gated like every §23.7 event.

### 40.4 Account
`/account`: identity (§39.3) · rows *Settings* (status: theme · notifications) · *Your data* · *Help & about* · *Admin* (admins only) · signed in as · **Sign out** — all within 812px. Sub-screens:
- `/account/settings` — Appearance, Install (§36), Notifications (§19.4), Analytics (§23.7).
- `/account/data` — Export / import (§4.6, §10.1), Your activity; demo-data toggle in dev builds.
- `/account/about` — replay the tour, What's New, Discord (§4.10), Game data and data-error form (§4.6), Privacy Policy, version.
`#profile` → `/account/profile`, `#install` → `/account/settings#install`. New kit components `ListRow` / `ListGroup` (§5.6).

### 40.5 Operator actions
- ◻️ **Redeploy two edge functions:** `send-event-reminders` (links to `/app/campaigns/:id/events/:eventId`) and `notify-leaderless-campaigns` (links to `/app/campaigns/:id?claim=…`). Until then the old links still work through the redirect, but an event reminder for a campaign other than the last-opened one opens that campaign's events list instead of the event.
- ◻️ **Check after 3–4 weeks** (PostHog `$pageview`): visits to `/dice`, `/map`, `/solo`, `/players` should rise; `/warbands/:id/trading` should not fall now the tab is gone.

### 40.6 Not done in this pass
- ✅ `CampaignScreen.tsx` split (2026-11-03): the screen keeps loading, shared queries and the tab switch (~360 lines); its parts live in `screens/campaign/` (members, standings/awards/rivalries, territory, campaign log, announcement, join code, objectives, delete).
- ✅ Naming (2026-11-03): `strings.settings` → `strings.account`, `nav.postBattle` → `nav.play`; strings orphaned by §40 removed; `AdminUserScreen` moved into `screens/admin/`.
- ~~On phones, Account screens light no tab (the avatar isn't on a `BackHeader`). Decided 2026-11-03: keep it so.~~ Superseded 2026-11-04: the avatar is on every header and lights on Account (§40.2, *One header corner*).


---

## 41. Replying to issue reports ✅ _(built 2026-11-04; migration 0064 + Edge Function `notify-issue-reply` to deploy)_

Until now a report only went one way. It landed in the §4.9.3 inbox, and the player who filed it never heard back. The first case was issue `2711d406` (same spell twice, §15.3.1): it was fixed, but there was no way to tell the reporter. This section adds the way back.

### 41.1 Who can be answered

**Only attributed reports.** The report form's opt-in "Include my username" (§4.9) already decides this. An anonymous report has nobody to answer, so the inbox says *"Filed anonymously — there is nobody to reply to"* instead of showing a reply box. The database refuses such a reply as well. The opt-in's hint now says what it buys: *"This allows us to reply to you — the answer appears under Account → Your reports."* After an attributed report is sent, the thanks message points to the same place.

Reports filed from flows that are never attributed (profile reports, §38) stay unanswerable by design.

### 41.2 Data — migration 0064

- **`issue_replies`** (`issue_id` → `issue_reports` on delete cascade, `author_id`, `body` 1–4000 chars, `created_at`, `read_at`, `notified_at`). One row per reply, so a report can be answered more than once ("fixed in the next build", then "now live"). There is no update or delete policy: a correction is a second reply.
- **RLS:** admins can select all replies, and can insert one as themselves, only on a report with a `reporter_id`. Reporters get **no** table access.
- **Reporter reads go through `SECURITY DEFINER` functions** rather than a select policy on `issue_reports`. RLS is row-level, and a policy letting reporters read their own rows would also hand them `admin_notes`. The functions:
  - `my_issue_reports()` returns your attributed reports (message, path, status, date), newest first and capped at 50, each with its replies.
  - `my_unread_issue_reply_count()` returns the number of unread replies.
  - `mark_my_issue_replies_read(issue_id)` marks a report's replies read. A report id that isn't yours matches nothing.

### 41.3 Admin side (§4.9.3)

The expanded report row gets a **Replies** block: replies so far, oldest first, each marked *Read [date]* or *Not read yet*, then a textarea and **Send reply**. A collapsed row shows "↩ n" under its status pill, so answered reports stand out without being opened. Replying does **not** change the status — triage stays a separate, deliberate tap.

### 41.4 Reporter side

- **Account → Your reports** (`/account/reports`). Each report shows its message, status and date, then the replies. Status labels are player-facing: *Open*, *Seen* (for `triaged`), *Closed*. Opening the screen marks every reply shown as read. Replies stay highlighted as **New** until you leave, so the thing you came to read doesn't un-highlight itself under you.
- **Unread dot** on the header avatar (§40.2) and on the side rail's account row. It is the same dot as the invite marker (§38.5): presence, not a number, with the count read out to screen readers. The Account row shows "1 new reply".
- **Push** (§19.4): a trigger on `issue_replies` insert calls `notify-issue-reply` through pg_net. This is the same no-secret pattern as 0062/0063: verify_jwt off, claims the reply via `notified_at`, only fresh replies (10 min). Title *"Reply to your report"*, the reply's first ~120 characters as the body, and a link to `/app/account/reports`. Unlike the invite push, the text is included, because the admin wrote it, not another player.

### 41.5 Deploy

1. Apply `0064_issue_replies.sql`.
2. `supabase functions deploy notify-issue-reply --no-verify-jwt` (needs the existing VAPID secrets).

Without step 2, replies still work and show in-app. Only the push is missing.

### 41.6 Not in this pass

- ❓ **The reporter can't answer back.** Default: the reply is one-way, and a follow-up is a new report. A two-way thread would need a reporter insert path (an RPC, since reporters have no table access) and an admin unread marker. Add it if players start replying via new reports.
- Email notification. Push and the in-app dot only, consistent with "no email provider" (migration 0006).

## 42. Asking why a warband is deleted ✅ _(built 2026-11-04; migration 0069)_

**Why.** The activity charts (§4.9.9) showed about one warband deleted for every two created. The data alone can't say why. Of the 98 deleted by 4 November, 63 went within a day of being made (25 within ten minutes), 53 were followed by a new warband of the same type from the same owner, and only 7 were in a campaign. That fits "trying it out", "starting over" and "something was wrong" equally well, and each needs a different fix. So the delete step now asks.

### 42.1 The question

On the roster's delete step, above the typed confirmation (§10.1): **"Why are you deleting it? (optional)"**, with a one-line note that the answer is kept anonymously. Six answers, one tap each, nothing preselected:

| Stored as | Shown as |
| --- | --- |
| `trying_out` | I was just trying the app out |
| `starting_over` | I'm starting it over |
| `mistake` | I made it by mistake, or twice |
| `finished` | I'm done with it (campaign over, warband retired) |
| `problem` | Something didn't work right |
| `other` | Something else |

Then an optional note (500 characters; its label becomes "What went wrong?" for *Something didn't work right*). *Clear my answer* undoes a tap. Skipping the question changes nothing about the delete, and cancelling clears the answer.

### 42.2 Data — migration 0069

- **`warband_deletion_feedback`**: `reason`, `note`, and context copied from the warband at that moment: `warband_type`, `age_hours`, `edit_count` (from `warband_edits`), `in_campaign`. **No owner, no warband id, no name**, so an answer can't be traced back to a player, and it survives the 30-day purge (0014) and a restore (0065). RLS on with no policies, and table privileges revoked from `anon` and `authenticated`: only the two functions below touch it.
- **`soft_delete_warband(warband_id, p_reason, p_note)`** replaces the one-argument version (0040). Both new arguments default to null, so a client that hasn't updated still resolves to it. It files the answer in the same call, and only once the delete has happened. It never blocks a delete: an unknown reason is dropped, the note is trimmed and cut at 500, and a note without a reason is filed as `other`. Deleting an already-deleted warband is now a no-op, where it used to restart the 30 days.
- **`admin_deletion_feedback(p_days = 90)`**: admin only. Per reason: count, median age, median edit count, how many were in a campaign. Also how many deletions were answered out of all deletions in the window, and the latest 30 notes with their reason (no date).

`supabase/db-tests/warband-deletion-feedback.sql` (14 checks).

### 42.3 Admin side

**Why players delete** at the top of Admin › Deleted warbands: answered of deleted (with %), a bar per reason with its typical age and edit count, then the latest notes in the player's words. The reason labels are the player's own wording, so the admin reads exactly what was asked.

### 42.4 Privacy

The privacy policy (§3) says so: the answer and note are stored with the warband's type, age, edit count and campaign flag, but not the player's name, account or the warband, and are used only to improve the app.

---

## 43. Printable event sheet — rounds, battle slips and a roster ✅ _(specced and built 2026-11-09, for UX/UI testing; see §43.14)_

**Why.** The warband sheet (§4.1.1) is what a *player* brings to the table. The game night itself still runs on a scrap of paper: who turned up, who plays whom, which scenario on which table, who won, who's the underdog. The app already knows most of that — the event (§4.5), who said Going (§19.1), every entered warband and its rating, the scenario suggester (§21.3), the campaign's house rules. This section turns that into a printed set: a roster for the organiser, one slip per battle for the players, and a campaign page for the pinboard. Each has blank boxes for what only the evening can fill in, so the results can be typed into the post-battle wizard (§4.3) afterwards.

**Built for events of any size, with several rounds.** A club night is 4–6 people and one battle each. A store event is 20 players and three rounds. The first draft (one page with three tables) failed a 20-player dry run: the attendance list ran off page 1, the bookkeeping grid ran off page 2, and twenty people can't share one sheet of paper. **A warband's rating changes after every battle** (XP, new recruits, deaths), and the underdog bonus for round 2 has to come from the round-2 rating. So the rating belongs to each battle, not to the warband for the whole evening.

It is a **sheet, not a tournament system.** It records nothing in the database, creates no battles and applies no outcome (§1). It's a printout made from data that already exists.

### 43.1 Route & entry point

- `/campaigns/:campaignId/events/:eventId/print` → `EventPrintScreen`, guarded, beside the existing event routes (App.tsx, before the `/campaigns/:campaignId/:tab` catch-all).
- **Entry:** a *Print event sheet* button on the event detail screen (`/campaign/events/:id`, §4.5), shown to every member. ✅ **Decided — Who can print**: any member, since RLS already lets every member read everything on the sheet, and the person with a printer isn't always the leader.
- Hidden for past events? No — reprinting last week's sheet to finish typing in the results is a real case.

**Design.** Mockup of the set (roster, battle slips, campaign page, plus blank versions): https://claude.ai/artifact/1ZZg6LnRXoeugBUYhVA35E — shown for a 20-warband event after round 1, with the round-2 slips. Build to it with the warband sheet's primitives (§4.1.1): 2px ink frames, IM Fell SC section heads over a 2px rule, Alegreya Sans labels.

### 43.2 Output — same print path as §4.1.1

Reuse the warband sheet's approach exactly: a real route rendered inside `.print-sheet` (theme variables redefined to ink on white, **outside** `@media print`), a 750px preview that breaks lines where A4 will, `print-color-adjust: exact`, the browser's print dialog for paper or "Save as PDF". No PDF library. Portrait A4, 10mm margins.

The screen has two parts: a **setup panel** above the sheet (hidden in print, `print:hidden`) where the organiser makes the pairings, and the **sheet** itself, which updates live.

### 43.3 The set — three kinds of page

The printout is a **set**: one roster, one slip per battle, and one campaign page. Each part grows on its own, so a page never overflows; it continues onto the next page of the same kind.

| Page | One per | Holds | Grows by |
| --- | --- | --- | --- |
| **Roster & rounds** | event | Every warband taking part, and for each round: table, result, rating after | 28 warbands per page, then a continuation page with the same header |
| **Battle slips** | round | One slip per battle, cut apart along dashed lines: 3 two-player slips per A4, or 2 multiplayer slips, packed in table order (§43.3.2a) | 10 tables → 4 pages per round |
| **The campaign** | event, optional | Standings before the event, territories, ruled lines for the Campaign Log | Standings run to as many rows as the campaign has warbands (20 per page) |

Page numbers count the whole set ("Round 2 · slips 1–3 of 10 · page 2 of 6"). Each page is a `break-after: page` block of fixed height, and a slip never splits across two pages.

### 43.3.1 Roster & rounds

- **Header:** event title · campaign · date, time and location. Boxes for *Warbands* and *Rounds*.
- **Grid**, one row per warband taking part, sorted A–Z by warband name: ☐ here · warband · player · *Start* rating, then for each round three narrow columns: **Tbl** (table number), **W/L/D**, **After** (rating after that battle). A 2px rule separates the rounds. The number of rounds comes from the setup panel (1–5). The grid fits 3 rounds at A4 portrait; 4–5 rounds switch the roster page to landscape.
- A one-line note over the grid: *Rating changes after every battle. Write the new rating in, and play the next round with it.*
- **Printed from the app partway through the event**, the grid arrives filled for the rounds already entered: table, result and new rating come from the battle log and the warbands' current `rating`. The *printed at* line says so: "Printed 15:10 · after round 1 · ratings as entered in the app".
- **Footer:** house rules that differ from the default, the Mordheim Manager credit (§43.12), *printed at*, page number.

### 43.3.2 Battle slips

One slip is one battle. It goes to the table, the two players fill in their own half, and it comes back to the organiser, who copies the result into the roster. The same slip is what each player types into the post-battle wizard later.

- **Top strip:** **Round N · Table N** (large, small caps) · scenario.
- **Two sides** (A left, B right): warband name, player · type, and a boxed **Rating at start**: filled in from the app, blank on a blank slip. Between them: *vs*, the rating gap and the **underdog bonus** (§43.6), worked out from *these* ratings.
- **Per side, the post-battle half:** OOA heroes · XP gained · Injuries · Exploration ☐☐☐☐☐☐ · Wyrdstone · Gold ± · **New rating** · ☐ *in the app*.
- **Middle:** Result ☐ A ☐ Draw ☐ B, and Routed ☐ A ☐ B.
- A dashed **cut** line under each slip.
- **Footer:** the underdog table, printed small, because the slips are where people work it out, and the Mordheim Manager credit.
- **Multiplayer tables** (3–4 warbands) get their own slip, the **multiplayer battle slip** (§43.3.2a).

### 43.3.2a Multiplayer battle slip _(designed 2026-11-09)_

Used for a three-way table (odd numbers, §43.5.4) and for every table in a multiplayer round.

- **Top strip:** **Round N · Table N** · *3 warbands* or *4 warbands* · scenario.
- **Underdog line:** "lowest vs next-lowest rating: 171 vs 152 · gap 19 → no underdog". Only the lowest-rated warband can get the bonus (§43.6). It's marked in its row (*· +1*).
- **One row per warband,** lettered A–D, sorted by rating at start, highest first:
  - line 1: warband name · player · type · **Rating at start** (boxed) · ☐ **Winner** ☐ **Routed**
  - line 2: OOA heroes · XP · Injuries
  - line 3: Exploration ☐☐☐☐☐☐ · Wyrdstone · Gold ± · **New rating** · ☐ *in the app*
- **One winner, everyone else loses.** That matches how Mordheim's multiplayer scenarios are decided. On the roster the winner gets W and the others L. A table with no winner ticked (time called) is a draw for all.
- **Notes** line, then the dashed *cut* line.
- **Size:** a 4-warband slip is about 420px tall, a 3-warband slip about 340px, and a 2-player slip about 265px. Slip pages are **packed in table order**: the next slip goes on the page if it fits, otherwise it starts a new page. Never split. A mixed round (nine 1v1 tables + one three-way) prints on the same slip pages.
- **Blank version (§44):** a page of two 4-row slips, with "for a table of 3, leave row D empty" in the footer.

### 43.3.3 The campaign _(toggle, on by default)_

Standings before the event (W/L/D, rating, from `useStandingsQuery`), territories held (§17.1), and five ruled lines *For the Campaign Log*. Useful on the club's pinboard. The standings continue onto a second page past 20 warbands.

### 43.4 Rounds and ratings — how printing works through the event

The app can't know round-2 pairings before round 1 is played, and it can't know the new ratings until someone enters them. So the sheet is printed **once per round**, not once per event:

1. **Before the event:** *Print* gives the roster (empty round columns), the round-1 slips (ratings as they are now) and the campaign page.
2. **After each round** the players run their own post-battle wizards on their phones. That updates their warband, and its `rating` on the row, which is the number the pairing and the slips read.
3. **Pair round 2** in the setup panel reads those current ratings, and the roster shows each warband's battle and result. **Print round 2** prints only the round-2 slips and a fresh roster.
4. **No phones, or no time?** Then the roster and slips do it on paper: write *New rating* on the slip, copy it to *After* on the roster, and pair the next round from that column. The blank set (§44) works the same way.

**A warband that hasn't been entered** after a round keeps its last rating, and its slip shows that rating with a small *not updated since round 1* note. The organiser can type a rating in by hand for that one slip. That number is only printed, never written back.

### 43.5 Pairing setup (screen only, not printed)

What tournament and campaign-event packs do was surveyed on 2026-11-09 (Invasion 2020, Round Table Games league, GW and community Swiss packs, Crossroads, Black Knight Games, "Ten Players, One Campaign"). There are five ways of pairing in use, and Mordheim events add two habits on top: multiplayer rounds, and changing warbands between games. The setup panel offers all of them, so that a club night, a store league and a campaign weekend each run without workarounds.

#### 43.5.1 Who's here and how many rounds

- **Who's here:** from Going RSVPs (§19.1), or every member's entered warbands for an ad-hoc sheet (§43.11). A *here* toggle **per round**. A warband that leaves after round 2 is switched off for round 3, and a late arrival is switched on from the round they join. Players with two warbands pick one per round.
- **Rounds:** 1–7, default 1. A round can be added during the event. 4–7 rounds print the roster landscape (§43.3.1); 6–7 rounds also split the roster into two pages of round columns.

#### 43.5.2 Pairing method

One setting per event, with a per-round override, because a common pattern is "random first round, then Swiss".

| Method | What it does | Typical use |
| --- | --- | --- |
| **By rating** _(default)_ | Pairs the closest **current** ratings. Keeps the underdog bonus small. | Club nights, campaign play. Mordheim's own tradition ("assign battles by warband rating"). |
| **Swiss** | Round 1 by rating or random (sub-setting). After that, warbands with the same record play each other. Within a group, the closest rating; an odd one out *pairs down* to the next group, at most once per warband per event. | Store events and tournaments. |
| **Random** | Shuffles, then swaps to remove rematches and same-owner pairs. | An ice-breaker round 1, or a laid-back day. |
| **Players choose** | No automatic pairing. Tables are filled as players report who they're playing. An optional line on the roster prints the challenge rule: *The higher-rated warband may not refuse a challenge.* | Leagues where people arrange their own games (Round Table Games style). |
| **Manual** | The organiser fills every table by hand. | Narrative events and grudge matches. |

**Swiss record.** A win is 1 point, a draw ½, a loss 0, and a bye counts as a win *for pairing only*. These points only decide who plays whom. They are not a tournament score, and none is shown as a ranking (§43.8 non-goal stays). With Swiss on, the roster gains a narrow **Record** column (e.g. `2-0-1`) after the last round. Tie-breaks inside a group: closest rating, then random.

#### 43.5.3 Rules that apply to every automatic method

- **No rematches within the event.** On by default, can be turned off for small groups.
- **Never one player's two warbands against each other.** Always on.
- **Avoid mirror matches** (the same warband type). Off by default.
- **When the rules can't all be met** (small groups, late rounds), they are relaxed in a fixed order: mirror matches first, then rematches. Same-owner pairing is never relaxed. A table that needed relaxing shows a small warning, e.g. *Rematch: no other option*.
- **The algorithm** is backtracking, not greedy. Take the first unpaired warband in sort order, try its candidates best-first, and back up when the rest can't be paired. At event sizes (≤ 64 warbands) that's instant, and it avoids the classic greedy failure where the last two warbands are a forced rematch.
- **Deterministic.** Random choices use a seed stored with the round, so pressing *Pair round N* again on another phone, or reprinting, gives the same tables. *Re-roll* makes a new seed.

#### 43.5.4 Odd numbers and multiplayer rounds

- **Odd number of warbands.** Setting: **three-way table** _(default)_ or **bye**.
  - *Three-way table:* the warband left over joins the two-player table whose ratings are closest to its own (by rating), or the last table of the lowest score group (Swiss). Nobody sits out, and Mordheim's multiplayer rules cover it. That table gets a multiplayer battle slip (designed separately).
  - *Bye:* the warband left over sits out. It's a different warband each round and never the same one twice in an event. A bye isn't a battle, so it earns no Experience or income. It counts as a win for Swiss pairing only.
- **Multiplayer round.** A per-round switch: **tables of 3–4**. Warbands are grouped by rating, or by record and then rating for Swiss, into tables of 4, using 3s to make the numbers fit (e.g. 10 warbands give 4 + 3 + 3). Scenarios are limited to multiplayer ones via `fitsGame`. Crossroads plays two such rounds in a weekend, and it's how campaign weekends end.
- **Underdog at a multiplayer table:** the lowest-rated warband is compared with the *next-lowest*, and the normal underdog table decides the bonus (mordheimer.net, *Multiplayer Games*: "Chaos on the Streets"). See §43.6.

#### 43.5.5 Scenario per round

- **Per table** _(default)_: the shared `ScenarioPicker` with *Suggest a scenario* and `fitsGame` (§21.3).
- **One for the whole round:** one picker at the top of the round, printed on every slip. Many events do this ("all tables played the same scenario each round"). It's checked against every table with `fitsGame`; if a table can't play it (a warband-specific scenario, a multiplayer one at a 1v1 table), that table falls back to its own picker with a warning.

#### 43.5.6 Between rounds

- The players update their warbands through the post-battle wizard. At a campaign-in-a-day that includes hiring and buying, which changes the rating more than XP does, which is why pairing always reads the **current** rating (§43.4).
- **Before pairing round N**, the panel lists round N−1's tables with no battle entered yet. The organiser can wait, or **tick a result by hand** (A / draw / B) for pairing. A ticked result is stored with the round in localStorage, shown as *from paper* on the roster, and never written to the battle log. When the real battle comes in, it takes precedence.
- **Ratings that weren't updated** print with the *not updated since round N* note (§43.4).
- **Pairings can be changed after they're made:** drag a warband to another table, or swap two. The changed table shows *edited*. Printing doesn't lock anything; a reprint simply shows the current state.

#### 43.5.7 What's saved

In localStorage under `eventSheet:{eventId}` or `eventSheet:adhoc:{campaignId}`: method and per-round overrides, options, seeds, *here* toggles per round, tables per round, scenarios, results ticked by hand. Nothing is stored server-side (no migration, decided earlier). Results and ratings otherwise always come from the battle log and the warbands, so two people printing get the same numbers. ❓ **Sharing the setup between phones.** Default: an *Export setup* / *Import setup* pair (a small JSON file or a QR code), so a co-organiser can take over if the first one leaves. A shared table is the alternative, if it turns out people need it.

#### 43.5.8 `lib/pairing.ts`

```ts
type PairingInput = {
  warbands: {
    id: string; ownerId: string; type: string;
    rating: number;                 // current, from the warband row
    points: number;                 // Swiss record: W 1, D 0.5, L 0, bye 1
    opponents: string[];            // earlier this event
    pairedDown: number;             // Swiss
    byes: number;
  }[];
  method: 'rating' | 'swiss' | 'random';   // 'choose' and 'manual' never call this
  firstRound: 'rating' | 'random';         // Swiss round 1
  tableSize: 2 | 'multi';                  // multi = tables of 3–4
  odd: 'threeWay' | 'bye';
  avoidRematch: boolean; avoidMirror: boolean;
  seed: number;
};
type PairingResult = {
  tables: { warbandIds: string[]; warnings: ('rematch' | 'mirror' | 'pairedDown')[] }[];
  bye?: string;
};
```

A pure function, unit-tested with fixtures: 20 warbands × 3 rounds in each method; 21 warbands with three-way and with bye; 6 warbands × 5 rounds (rematches unavoidable, so warnings appear and never a same-owner pair); a 10-warband multiplayer round (4 + 3 + 3). The pre-battle fair-pairing sort (§43.10 step 1) becomes `method: 'rating'` with two warbands.

### 43.6 Underdog bonus

There is no underdog helper today. The table lives only as hint text in `strings.ts` (`underdogHint`). Add `src/lib/underdog.ts`: `underdogBonus(ratingA, ratingB) → { underdog: 'a' | 'b' | null, bonus: number }`, from the same bands the hint states. **`TODO: verify vs rulebook p.XX`** before shipping (§3.3). The hint and this function must not disagree: the hint text should be built from the same table.

- **Multiplayer tables:** `underdogMultiplayer(ratings[])` compares the lowest rating with the next-lowest and applies the same table (mordheimer.net, *Multiplayer Games*). If there's a bonus, it goes to the lowest-rated warband only.
- Hidden when the campaign's `underdog` house rule is off (houseRules.ts), and the footer says so.
- A friendly game (§34) doesn't award underdog Experience, but an event belongs to a campaign, so this doesn't apply here.

### 43.7 Data — what the screen reads

All of it is already fetched elsewhere with existing hooks. There are no new RPCs and no RLS changes:

- the event (`useCampaignEvent` / `toEvent`), its RSVPs (`useRsvps`)
- the campaign's warbands (`CampaignWarbandRow`: owner, name, type, rating, playerName)
- campaign settings and house rules
- the battle log (for "battles so far" and standings), territories
- **this event's battles**, to fill the roster's round columns: battles in this campaign whose `created_at` is after the sheet's first *Pair round 1*, matched to a table by the two warband ids (`warbandId` and the opponent's id). The round is the pairing round that warband pair was on. A battle that matches no table (two players who played off-sheet) is listed under the roster as *Other battles tonight* rather than dropped. ❓ **Event id on the battle.** Default: no. Matching by time and warband pair needs no migration; a `battles.event_id` would be exact but means a schema change and a pre-battle field nobody fills in.

### 43.8 Non-goals

- No tournament points, tie-breaks, brackets or prizes. The roster records W/L/D per round. Swiss uses a record (W 1 · D ½ · L 0) to decide pairings, and shows it as `2-0-1`, never as a ranking. Points systems like Invasion's (OOA heroes, shards, scenario) are out of scope.
- No battles created from the sheet. Results go in through the post-battle wizard, as always. The roster only *reads* them.
- No public or anonymous version of a filled sheet. It names players and is members-only, like the event. The blank set is public (§44).

### 43.9 Acceptance

1. **20-player dry run:** 20 warbands, 3 rounds. *Print* gives 1 roster page (20 rows) + 4 round-1 slip pages (10 slips, the last page holding 1) + 1 campaign page. Nothing is cut off.
2. *Pair round 1* with 20 warbands gives 10 tables, closest ratings first. With 21, one warband gets a bye, and a different one in round 2.
3. After round 1, two players run their post-battle wizards. *Pair round 2* uses their new ratings, avoids the round-1 rematches, and the round-2 slips print those ratings. The 18 warbands not yet entered print their old rating with the *not updated since round 1* note.
4. The roster printed after round 1 shows Tbl, W/L/D and After for round 1, taken from the battle log, and empty round-2 and round-3 columns.
5. The underdog bonus on each slip matches `underdogBonus()` for that slip's two ratings. With the `underdog` house rule off it isn't shown, and the footer says so.
6. 29 warbands → the roster continues onto a second roster page with the same header. 4 rounds → the roster page prints landscape.
7. A slip never splits across two pages. The cut lines print.
8. Refresh → rounds and pairings are still there (localStorage). Blocked storage → the screen still works, starting empty.
9. A non-member who types the URL gets nothing (the existing RLS).
10. **Swiss**, 20 warbands, 3 rounds: round 2 pairs within score groups (1, ½, 0), pairs down at most once per warband, and has no rematches. The roster shows a Record column.
11. **Random** round 1, then **By rating** for rounds 2–3 (per-round override). The same seed gives the same tables on a second device.
12. 21 warbands with *three-way table*: 9 tables of 2 and 1 of 3, the three-way at the closest ratings. With *bye*: a different warband sits out each round.
13. A **multiplayer round** with 10 warbands gives tables of 4 + 3 + 3, and only multiplayer scenarios are suggested.
14. 6 warbands, 5 rounds, no rematches possible: pairing still succeeds, shows *Rematch: no other option* on those tables, and never pairs one player's two warbands.
15. Round 1 has two tables with no battle entered. The organiser ticks results by hand, pairs round 2, and the roster shows *from paper*. The real battles, entered later, replace the ticks.
16. *One scenario for the whole round*, where one table can't play it → that table falls back to its own picker with a warning.

### 43.10 Build order

1. `lib/underdog.ts` (+ multiplayer variant; build the hint text from it). `lib/pairing.ts` (§43.5.8) with its fixtures. Pre-battle switches to it with the same behaviour.
2. `EventPrintScreen` with the roster and round-1 slips, read-only.
3. Pairing setup: rounds, here toggles, method + per-round override, options, odd numbers, *Pair round N*, edit/swap, localStorage. Then Swiss and multiplayer rounds.
4. Filling the roster from the battle log during the event. *Print round N*.
5. Campaign page + toggle. Continuation pages for the roster and standings.

### 43.11 Any member can make the sheet, with or without an event ◻️ _(added 2026-11-09)_

The leader is often the one who can't make it, so nothing on the sheet depends on the leader. Any member can already add an event (RLS 0001/0042: insert by any member; `CampaignEvents.tsx` already says organising isn't a leader-only job). This section adds a way in that doesn't need an event at all.

- **Second entry point:** a *Game night sheet* action on the campaign screen (`/campaigns/:id`), shown to every member.
  - If an event is coming up in the next 7 days, the action opens that event's sheet. If there's more than one, a small picker asks which.
  - With no event in that window, it opens the **ad-hoc sheet** at `/campaigns/:campaignId/sheet`.
- **Ad-hoc sheet:** the same screen as §43.1–43.5 with three differences.
  - The header has an editable title (default "Game night") and a date (default today). Location is optional.
  - With no RSVPs, *Present* lists **every** member's entered warbands. The setup panel has a *here tonight* toggle per warband, and only warbands marked here go into *Pair round N*. The printed list shows all of them with the ☐ box, so absent players can be ticked off on paper.
  - Pairings are stored in localStorage under `eventSheet:adhoc:{campaignId}`.
- **Export** is the print path (§43.2): **Print / Save as PDF**. On phones the button reads *Save as PDF*, because most players will send the file to the group rather than print it themselves.
- ✅ **Decided — no stored sheets.** Two members making a sheet for the same evening each get their own. That's fine: the sheet is a printout, not a record, and the results only count once they go through the post-battle wizard.

### 43.12 Branding — Mordheim Manager emblem and a store logo ◻️ _(added 2026-11-09)_

- **Top: the store's band.** When a store logo is set, every page opens with a 46px band holding only that logo, right-aligned, at most 240 × 46px, object-fit contain. 240 wide because most store logos are wide wordmarks (tested with a ~6:1 logo, which comes out about 240 × 40). A colour logo prints in colour (`print-color-adjust: exact`); a black-and-white printer turns it grey, which is fine. With no logo there's no band and the header moves up. On the blank sheet (§44) an empty slot prints as a dashed box saying *Your store's logo*, so a store can stick its own on.
- **Bottom: Mordheim Manager, small.** In the footer of every page: the emblem at 20px, the wordmark "Mordheim Manager" in Pirata One at 14px, and `mordheimmanager.net` in Alegreya Sans. Right-hand column on page 1 (above "Page 1 of 2 · Printed …"), left-hand on page 2. The store's logo is the big one at the top, and the app's credit sits quietly at the bottom. _(Decided 2026-11-09; an earlier draft put both logos in the top band.)_

**Emblem for print.** ✅ The event sheet and both rosters use `public/brand/mm-emblem-ink.svg`, a one-colour line emblem with a single path filled with `currentColor`. As an image it renders black on transparent. The painted `icons/icon-*.png` assets are reserved for the app icon on screen and in the PWA manifest.

- **Shared credit.** `<PrintBrand>` (`src/components/PrintBrand.tsx`) renders the 20px emblem, the wordmark and the domain with start or end alignment. It uses `strings.eventSheet.brand` and `strings.eventSheet.brandUrl` on all three sheets.
- ✅ **Blank roster.** `BlankRosterScreen.tsx` (§44.2) places the same credit on the left and keeps the blank-sheet resources line on the right.

**Store logo.**
- ✅ **Decided — it never leaves the device.** *Add store logo* in the setup panel opens a file picker (PNG, JPG, SVG or WebP, max 1 MB). The image is downscaled in a canvas to at most 600px wide, kept as a data URL and remembered in `localStorage` under `sheetStoreLogo`. There's no upload, so there's no storage cost, no moderation and no question of whose trademark sits in our bucket. *Remove* clears it. The same stored logo is used on the blank sheet (§44) and on filled sheets.
- An SVG is drawn into a canvas and stored as PNG, never inlined, so a hostile SVG can't run script on the page.
- ❓ **Per campaign, for everyone.** Later, if clubs ask: a `campaigns.store_logo_path` in the photos bucket (§11), set by the leader and shown on every member's sheet. Not now, because it brings back storage and moderation for a feature most groups won't use.
- **Rights:** the panel says in one line that you should only add a logo you're allowed to use. Nothing else is needed, because the logo only exists on that person's own device and printout.

### 43.13 Acceptance — additions

10. A member who isn't the leader opens a campaign with no upcoming event, taps *Game night sheet*, gets the ad-hoc sheet, marks 4 warbands as here, fills the pairings and saves a PDF.
11. Adding a 3 MB JPG gives a clear message (max 1 MB). A 400 KB PNG appears in the band on both pages, is still there after a refresh and is gone after *Remove*.
12. With no store logo there is no top band on a filled sheet, the dashed slot is not printed, and the Mordheim Manager credit is still in every footer.
13. Printing an event sheet, filled warband roster or blank roster in black and white shows crisp black emblem lines with no grey fill in the footer. The print route does not request a painted `icon-*.png` for the sheet.


### 43.14 As built (2026-11-09) — where it differs from the text above

Built in one pass for UX and UI testing; everything above stands except:

- **Routes.** `/campaigns/:campaignId/events/:eventId/sheet` and `/campaigns/:campaignId/sheet` (not `…/print`), behind the `/app` basename like every route. Entry points: *Print event sheet* on the event screen; a *Game night sheet* row under the next-event banner on the campaign screen. The ad-hoc sheet links to an event in the next 7 days when there is one.
- **Files.** `src/lib/underdog.ts` (bands from rulebook p.104, the `underdog-bonus` source in `rules.json`; the post-battle hint text is now built from it), `src/lib/pairing.ts` (§43.5.8; the pre-battle fair-pairing sort uses its `byClosestRating`), `src/lib/eventSheet.ts` (state, localStorage, battle matching, roster cells, slip packing), `src/lib/storeLogo.ts`, `src/screens/eventSheet/{EventSheetScreen,SheetPages,BlankEventSheetScreen}.tsx`, `src/screens/{ResourcesScreen,BlankRosterScreen}.tsx`. Fixtures: `scripts/test-pairing.mjs` (18 checks), run by `npm run build` and `npm run test:pairing`.
- **Underdog bands verified.** The `TODO: verify` in §43.6 is resolved: the bands match the rulebook entry already sourced in `data/rules.json`.
- **More than three rounds.** The roster shows three rounds per page and continues rounds 4–6 / 7 on further roster pages, rather than switching to landscape. Simpler, and it prints on any printer.
- **Who's here, defaults.** Event sheet: every Going player's highest-rated entered warband. Ad-hoc sheet: none (an *All here* button fills it). Later rounds start from the round before.
- **Per-seat editing.** Each table seat is a dropdown; picking a warband that sits elsewhere swaps the two. *Re-roll* draws a new seed; *Clear the tables* empties the round.
- **Paper results** print with an asterisk on the roster and a legend in the footer (*ticked on paper, not yet in the app*).
- **Slip packing.** Budgets measured from the render: 2-player slip 260px, 3-way 340, 4-way 420, page budget 900 — three head-to-head slips, two 4-way slips, or two head-to-head plus a three-way fit on one page.
- **Analytics.** PostHog events (the closed `AnalyticsEvent` union, not `app_events`): `event_sheet_paired` {method, warbands, round, multiplayer}, `event_sheet_printed` {roster, slips, campaign, rounds, storeLogo}, `resource_download` {resource, paper}, `resource_print` {resource, withStoreLogo}. Counts and booleans only.
- **Resources.** `/app/resources` (public), `/app/resources/event-sheet`, `/app/resources/roster`. A *Resources* row heads the Rules chapter list (with the *All* filter); the landing page footer links to it. The static PDFs and thumbnails in `public/downloads/` were generated from the blank routes with headless Chromium's print-to-PDF — A4 at 100 %, US Letter at 93 % so the A4-sized pages fit — event sheet 4 pages, roster 2 pages. ⚠️ Re-export them when a sheet's layout changes.
- **Blank roster.** Six hero boxes on page 1, six henchmen groups plus the foot boxes on page 2; the Experience label sits beside the track to make six heroes fit an A4.
- **Not built yet:** export/import of the setup between phones (§43.5.7 ❓) and the `event_id` on battles (§43.7 ❓) — both still open, both waiting on what testing shows.

---

## 44. Resources — blank sheets to download ✅ _(built 2026-11-09; see §43.14)_

**Why.** Not everyone at the table uses the app, and a group that doesn't want to set up a campaign still wants a decent sheet. A blank version of the event sheet is also the cheapest advert the app can have: it carries `mordheimmanager.net` on every page and lies on a table in a games store.

### 44.1 Route and placement

- **`/resources`**, **public**: readable signed out, like the rules browser and the gallery (§4.7). Included in the landing page's footer links and in the sitemap. The blank sheets contain no GW content (layout and field names only, drawn in the app's own type), so the IP rule (§3) doesn't keep them behind sign-in.
- In the app: under the **Rules** tab as a *Resources* row at the top of the chapter list (§4.8), and as a footer link. Not a new tab (§40: five tabs).
- **Findable signed out, from every front door** _(added 2026-11-09)_. A visitor without an account must be able to reach every resource without guessing which tab hides it:
  - **Signed-out Home**, *No account needed* block: *Browse the Rules Reference*, *Browse Public Warbands*, *Blank Sheets to Print* (`/resources`), *Dice Roller* (`/dice`), *Battlefield Generator* (`/map`).
  - **Home's About section** (bottom of every Home view, signed in or out): a *Resources — blank sheets to print* link. This is the in-app "footer link" above.
  - **Static pages:** the landing footer and the `about.html` footer both link *Blank sheets to print* → `/app/resources`.
  - **`public/sitemap.xml` + `public/robots.txt`.** The sitemap lists only pages without GW content: landing, about, privacy, terms, `/app/resources`, both blank print routes and the four PDFs. The rules reference stays out of it (§3). `robots.txt` blocks nothing and points at the sitemap. ⚠️ A new resource gets a card on `/resources` **and** a line in the sitemap.
  - The static PDFs under `/downloads/` are plain files: they need no login and no JavaScript, so a link to one works from anywhere (a Discord message, a QR code on a printed sheet).

### 44.2 What's on it

One card per resource: title, a one-line description, a thumbnail of page 1, and two buttons.

| Resource | Download | Customise |
| --- | --- | --- |
| **Blank event sheet** (4 pages, A4: roster & rounds, battle slips, multiplayer slips, the campaign; copy the slip pages as needed) | `/downloads/mordheim-manager-event-sheet-a4.pdf`, a static file | *Add your store's logo and print* → `/resources/event-sheet`, the print route in blank mode (§43.12, the logo stays on the device) |
| **Blank event sheet, US Letter** | `/downloads/mordheim-manager-event-sheet-letter.pdf` | Same route, with `?paper=letter` |
| ❓ **Blank warband roster** | `/downloads/mordheim-manager-roster-a4.pdf` | `/resources/roster`: the §4.1.1 sheet with an empty warband |

❓ **Blank warband roster.** Default: yes. It's the same sheet as §4.1.1 with no data, so it costs one empty-warband render, and it's the sheet people would otherwise photocopy from the 1999 book.

### 44.3 How the PDFs are made

**No PDF library, no headless browser in the build** (same reasoning as §4.1.1). The static PDFs are exported by hand from the blank print routes with the browser's *Save as PDF*, and committed to `public/downloads/`. ⚠️ **Operator action:** re-export them whenever the sheet's layout changes. Add a checklist line to §27.3's deploy checklist.

The **print routes** (`/resources/event-sheet`, `/resources/roster`) are public. They render the same components as §43/§4.1.1 with a `blank` prop: the event sheet with a 28-row roster (3 rounds), one page of 3 blank battle slips with *Round ☐ · Table ☐* to write in (so copies never repeat numbers), and a campaign page with 20 empty standings rows and 5 territories. The *Underdog* table and the brand band stay, and the *Printed* line reads "Blank sheet · mordheimmanager.net/resources".

### 44.4 Measurement

`app_events` (§17.6): `resource_download { resource, paper }` when a static PDF link is clicked, and `resource_print { resource, withStoreLogo: boolean }` when the print button on a blank route is pressed. Both are closed-union events with no free text. Signed-out visitors are counted only with consent, as on the landing page (§23.7.1).

### 44.5 Acceptance

1. Signed out, `/resources` loads and both PDFs download.
2. `/resources/event-sheet` → add a store logo → print. Both pages show the logo, and the printout matches the static PDF apart from the logo.
3. The Rules tab shows *Resources* first. The landing page footer links to it.
4. No call to Supabase on `/resources` or its print routes when signed out, apart from the analytics proxy.

### 44.6 Indexing policy _(added 2026-11-12)_

**Why.** Search Console's first report (2026-11-09) showed `http://` duplicates, app screens (`/app/register`, `/app/warbands`, a shared roster), the `/lantern` analytics proxy and the rules reference in Google's index, and canonicals on the static pages pointing at `.html` URLs that the assets layer redirects away from.

- **https only.** Cloudflare zone setting *SSL/TLS → Edge Certificates → Always Use HTTPS* is **on** (dashboard, owner's step — not in the repo). `worker/index.js` also 301s `http:` GET/HEAD to https for the paths routed through it, as a safety net.
- **Canonicals match the sitemap exactly**, without `.html`: `/about`, `/privacy`, `/terms` (`public/*.html`, `scripts/build-about.mjs`).
- **`X-Robots-Tag: noindex` on all of `/app/*`, except `/app/resources` and `/app/resources/*`** — set in `public/_headers` for responses from the assets layer (including the SPA fallback), and by `withNoindex()` in the Worker for responses it builds itself (`/lantern/*`, both roster paths). That includes:
  - **Shared and public rosters** — shareable by link and still unfurled with OG meta, but not findable by search (owner's call, 2026-11-12).
  - **The rules reference** (`/app/rules/*`) — readable signed out (§44.1) but kept out of search because it carries GW content (§3). ❓ Reversible: drop it from the noindex by adding a `! X-Robots-Tag` block for `/app/rules` and `/app/rules/*` in `_headers`.
- **`robots.txt` disallows nothing.** A crawler that may not fetch a page never sees its `noindex`, and the URL can linger in the index.
- ⚠️ A new public, indexable page under `/app` needs **both** a sitemap line and a `! X-Robots-Tag` block in `_headers`.

---

## 45. Battle flow v2 — correctness fixes, a turn tracker, a shorter wizard ◻️ _(§45.1 ✅ live 2026-11-26, PR #78)_

_Project doc: `claude/battle-flow-v2-spec.md`. Drafted 2026-11-25 from a read of `main` @ `da7346c` (PreBattleScreen, DuringBattleScreen, postBattle/*, lib/underdog.ts, data/rules.json) and the Rosterheim comparison (`claude/concurrent-rosterheim.md`). Amends §4.3, §4.3.1 and §4.3.3. Committed battles gain one optional field (`BattleRecord.turns`, §45.3.5); all other new state lives on the `BattleSession` draft (§4.3.2)._

_Decided 2026-11-25 by the owner: **the turn structure is wanted.** It is the main thing Rosterheim and GW's own apps have that MM lacks, so §45.3 is the centrepiece of this section, not an add-on. The tracker is also a teaching aid: it should help newer players learn the turn sequence, which drives several decisions below (empty steps stay visible, the tracker is always on)._

_All open decisions resolved by the owner on 2026-11-25; this section is ready to build. One **build check** remains (Exploration grants → Advances in §45.6): a fact to confirm in code, not a choice._

### 45.0 Findings

| # | Kind | Where | What |
|---|---|---|---|
| F1 | **Bug** | `DuringBattleScreen.tsx` `RoutTest` (~l.418) | `bestLd` is the highest Ld of **every** hero, henchmen group and hired sword, including those already out of action and those sitting out. `data/rules.json` `rout-tests` says: the leader's Ld, or the highest among remaining non-stunned, non-OOA fighters if the leader is down. |
| F2 | **Bug** | `RoutTest` → `countModels` (`lib/rating.ts` l.22 `ACTIVE_STATUSES` includes `missNextGame`) | A Hero missing the game counts toward the rout total. `reference/glossary.json` (Miss Next Game): he "does not count as part of the warband when taking Rout tests". The 25% threshold is too high. |
| F3 | **Bug** | `DuringBattleScreen.tsx` l.313 `warband.heroes.map` | The battle roster lists every hero regardless of status: sitting-out, captured, left. They can be marked OOA and given enemy kills or wyrdstone. The wizard already treats them as `participated: false` (`draftHelpers.ts` l.109), so taps on them are silently lost. |
| F4 | Gap | During Battle → Injury rolls | The D6 wound roll and the D66 serious-injury roll only write an event line. A wound result of *Out of action* does not mark anyone. A D66 rolled at the table is not offered in the wizard's Injuries step, so it gets rolled twice or typed again. |
| F5 | Gap | `StepBattleInfo.tsx` l.137 | The underdog bonus is typed by hand, with a hint to look up the table. `lib/underdog.ts` already computes it, and pre-battle already knows both ratings when the opponent is a campaign warband (fair-pairing block). |
| F6 | Friction | During Battle section order | Board → Turn → Dice → Injury rolls → Event log → **Roster** (with the OOA, kill and wyrdstone controls). The one thing touched every turn sits at the bottom of a long scroll, below three tools that are used occasionally. |
| F7 | Friction | Wizard | Always 8 steps. Advances, Dead Models and Upkeep show a "nothing to do" message but still cost a tap each. |
| F8 | Friction | Wizard | The rulebook (`rules.json` `post-battle-sequence`) says to do the first three steps (injuries, experience, exploration) at the table while both players can see the dice, and the rest later. The wizard mixes them: exploration sits in step 6, after advances and dead-model cleanup. |
| F9 | **Gap (main)** | Turn counter | Turn number only: no phases, no model states (knocked down, stunned, fleeing), no prompts at the moment a rule applies. Rosterheim has a 13-step tracker; GW's own apps have a phase tracker with phase-relevant abilities. |

### 45.1 Correctness fixes (F1–F3) — ship first ✅ (live, stunned in beta)

_2026-11-26: live via PR #78 (squash `7d3f79b`). As shipped, on the owner's decision: the rout and roster fixes (items 1–3) are on for everyone; **stunned tracking (item 5) sits behind a per-device "Stunned tracking · beta" switch** on the battle screen (`src/lib/betaFlags.ts`, `localStorage` key `mordheim.beta.stunnedTracking`, default off). With the switch off, the rout panel gets an empty stunned tally and no stunned UI is shown; stored stunned marks are kept, not deleted. Still open: (1) item 7 — `rules.json` was left unchanged in this release (no TODO bodies live); the 1:1 mordheimer.net texts for `rout-tests`, `recovery-phase` and `wounds-injuries-in-game` still have to be pasted; (2) Stunned uses `chart-1` gold as a stand-in — add a `warning` token via `design-sheet.mjs`; (3) decide when the beta switch goes away (default: with §45.3, whose model states replace it)._

_2026-11-26: §45.2 + §45.3.1–45.3.3 + §45.3.5 built on branch `feat/turn-tracker-45-3` (rollout step 2, client only). The always-on turn tracker and model states (stunned, knocked down, fleeing, rallied) replace the stunned beta switch: `src/lib/betaFlags.ts` is removed and stunned tracking is on for everyone. Logic in `src/lib/turnTracker.ts` (tests: `scripts/test-turn-tracker.mjs`), roster mapping in `src/lib/battleTrackerRoster.ts`, panel in `src/screens/BattleTrackerPanel.tsx`. Two-player turn numbering only; three or more players still follow §45.3.1 by hand. Not in this PR: §45.3.4 phase tags, §45.4 wound roll, item 7 rule texts (MM-034), `warning` token (MM-035)._

_2026-11-27: §45.4, §45.5, §45.6 and MM-035 built on branch `feat/battle-flow-45-4-6` (client only). Build check (§45.6): Advances now counts staged exploration XP, so a grant can trigger an advance in the same battle; commit applies the grant once. Stunned uses the new `warning` token (MM-035). Wound and serious-injury rolls feed the record via `DuringBattleScreen.tsx` and `src/lib/battleRolls.ts`. `PreBattleScreen.tsx` records starting ratings. `src/screens/postBattle/PostBattleWizard.tsx` and `src/lib/battleWizardSteps.ts` handle the reordered wizard and resume. `src/index.css` and `scripts/design-sheet.mjs` define and check stunned's warning colour._

1. **Rout total** — count only models that took part: exclude `missNextGame` heroes and hired swords from the rout denominator. Add `countBattleModels(warband)` next to `countModels` and keep `countModels` unchanged, because rating and wyrdstone prices still count sitting-out heroes (glossary).
2. **Rout Leadership — exactly as the Mordheim rules** _(decided by the owner)_. Source, mordheimer.net *Leadership & Psychology › The Rout Test*, 1:1:

   > To take a Rout test roll 2D6. If the score is equal to or less than the warband leader's Leadership, the player has passed the test and may continue to fight.
   >
   > If the warband's leader is out of action or stunned, then the player may not use his Leadership to take the test. Instead, use the highest Leadership characteristic amongst any remaining fighters who are not stunned or out of action.

   Implemented as a resolver `routLeadership(warband, session)`:
   - **Leader** = the hero with `isLeader`. Use his Ld unless he is **out of action or stunned** (or sitting out, in which case he is not on the table). A **knocked-down** leader still counts: the rule names only out of action and stunned.
   - **Otherwise** the highest Ld among **all remaining fighters** — heroes, hired swords and henchmen groups — that are not out of action and not stunned. A henchmen group qualifies while at least one of its models is neither OOA nor stunned.
   - **Stunned** comes from the new stunned tally (item 5 below), so the full rule applies from this PR on.
   - The rout card shows which Ld it used: "Ld 8 (leader)" or "Ld 7 (Name — leader stunned)", so the player can check it at the table.
   - **Threshold**, same source: a test at the start of your turn "if a quarter (25%) or more of his warband is out of action" — `ooa / countBattleModels >= 0.25`. Immunity to psychology does not exempt a warband.
   - **Data fix:** the `rules.json` `rout-tests` body is a paraphrase ("if the leader himself is down") that drops the *stunned* case. Replace its body with the mordheimer.net text above, 1:1, and point `source` at that page.
3. **Battle roster** — list only models with status `active`. Sitting-out heroes get a collapsed one-line "Sitting out: Name, Name" with no controls.
4. Acceptance: warband 12 models, 1 sitting out, 2 OOA → 2/11, no test (was 2/12, no test). 3 OOA of 11 → test. Add a boundary case where the old count gives a different answer: 13 models, 1 sitting out, 3 OOA → 3/12 = 25% → test (was 3/13 → no test). Leader OOA → the shown Ld is the best remaining, not the leader's.

5. **Stunned tracking** _(decided by the owner 2026-11-25: pulled forward from §45.3.2, so the rout test follows the rules in full)_.
   - **Data:** `BattleSession.stunned?: OutOfActionTally` — the same shape as `outOfAction` (`heroIds`, `hiredSwordIds`, `henchmenCounts`). Absent (older sessions) reads as empty. Persisted with the rest of the session (§4.3.2); discarded at commit. It never reaches the wizard, the BattleRecord or the roster: stunned has no post-battle effect.
   - **Heroes and hired swords:** a **Stunned** toggle on the card, next to *Mark out of action*, and a "Stunned" badge on the card header while set. Marking a model **out of action clears its stunned** (OOA supersedes it); the Stunned toggle is disabled while the model is OOA.
   - **Henchmen groups:** a *Stunned* stepper under the OOA stepper, capped at `count − OOA`. When OOA goes up past that cap, stunned is lowered to fit.
   - **Source** _(owner: stunned rules come from mordheimer.net)_: *Recovery Phase* (`https://mordheimer.pages.dev/docs/rules/recovery`), verbatim:
     > During the recovery phase, warriors in your warband who have been stunned become knocked down instead and warriors who have been knocked down may stand up (see the Injuries section).

     And *Wounds & Injuries* (`https://mordheimer.pages.dev/docs/rules/wounds-and-injuries`): the injury chart (3–4 stunned, model face down), the *Stunned* section, and *Attacking stunned and knocked down warriors in hand-to-hand combat*. Those passages are copied 1:1 into `rules.json` by the implementer from the page (§45.1 item 7); the spec does not restate them. What the app relies on from them: a stunned model can do nothing; it becomes knocked down in **its own side's** next Recovery phase; a stunned model that an enemy can attack in hand-to-hand combat is taken out of action automatically.
   - **Ending stunned:** per the Recovery text above, in *your* Recovery phase. Until the turn tracker (§45.3) knows whose Recovery it is, the player clears it: a line above the roster, "2 stunned — in your Recovery phase they become knocked down", with a **Recovery: clear stunned** button (logs an event, with Undo). Untoggling a single model works too. ✅ **No auto-clear on the turn counter's +1** _(decided by the owner)_: the counter does not know whose turn it is, so it would clear at the wrong moment half the time. §45.3 automates it in your Recovery step.
   - **Rout:** `routLeadership(warband, outOfAction, stunned)`; the rout card shows "Ld 7 (Name — leader stunned)" when that applies. Stunned models still count as standing for the 25% threshold (the threshold counts out of action only).
   - **Reminder on the card:** a stunned model's card shows one muted line "Out of action if an enemy can attack it in close combat" with a link to the *Wounds & Injuries* rule entry, so the player doesn't forget to take it out when an enemy reaches it. Tapping *Mark out of action* is still the player's call.
   - **Rules links:** the stunned line above the roster and the stunned badge both open the `rules.json` entries `recovery-phase` and `wounds-injuries-in-game` in the existing rule sheet.
   - `hasBattleProgress` also returns true when anything is stunned.
6. Acceptance for 5: leader stunned → the rout card uses the fallback and says *leader stunned*; mark him OOA → the stunned badge disappears and the reason changes to *leader out of action*; a henchmen group of 3 with 2 OOA and 1 stunned is not a fallback; *Recovery: clear stunned* empties the tally and logs it; a page refresh keeps the stunned marks; a stunned hero's card shows the close-combat reminder.
7. **Rule text from mordheimer.net, 1:1.** `rules.json` entries `rout-tests`, `recovery-phase` and `wounds-injuries-in-game` are paraphrases sourced from a Broheim PDF. Replace each `body` with the matching mordheimer.net section(s) verbatim and point `source` at the page: *Leadership & Psychology › The Rout Test* (incl. *Voluntary Rout*), *Recovery Phase*, and *Wounds & Injuries* (injury chart, Knocked down, Stunned, Out of action, Attacking stunned and knocked down warriors). If the implementer cannot fetch a page, the body gets a `TODO(owner): paste 1:1 from <url>` line instead of any rewritten text.

### 45.2 During Battle, table-first layout (F6)

New order, top to bottom:

1. **Turn tracker, sticky under the header** (§45.3): turn, whose turn, phase, `Next ›`, and the rout state as a chip (`4/12 down`, green or red).
2. **Phase panel** (§45.3.3): what to do in this phase, for this warband. Collapsible; it remembers open or closed per device.
3. **Roster** (moved up). Cards show the model state (§45.3.2) and get the state controls and the **Wound roll** (§45.4).
4. **Capture summary** — enemy kills total, wyrdstone (unchanged).
5. **Tools**, collapsed accordions: Dice roller · Serious injury (D66) · Event log · Board.
6. **Go to Post-Battle** (unchanged).

- ✅ **Board when generated** _(decided)_: collapsed under Tools, with a one-line "Board 4×4 · Show" in the tracker's overflow menu.
- No new routes. All strings are new keys under `battle.duringBattle.*`.

### 45.3 Turn tracker (F9) — the centrepiece

**Principle:** the tracker walks through the rulebook turn sequence and, at each step, shows **this warband's** models and rules that matter at that moment. It never resolves anything on its own (§1): it prompts, rolls with you when asked, and changes model states only on a tap, except for the one transition the rules make compulsory (stunned → knocked down in Recovery), which is shown and undoable.

All rule text comes from `data/rules.json`, the same entries the Rules browser shows. Nothing new is written from memory.

#### 45.3.1 The sequence

Mordheim players take **whole turns** (`rules.json` `turn-sequence`), and hand-to-hand combat is fought in **both** players' turns. The tracker models that, rather than Rosterheim's interleaved "my/opponent" sub-steps:

| Step | Shown on | Source entries (`rules.json`) | What the panel lists (§45.3.3) |
|---|---|---|---|
| **Pre-game** | before turn 1 | — | Who goes first (toggle: *I go first* / *They go first*). Start-of-game skills, once phase tags exist (§45.3.4). |
| **Start of turn** | your turn | `rout-tests`, `stupidity`, `animosity`, `all-alone` | Rout test if 25%+ are down (the existing card, with the Ld from §45.1). Models with *Stupidity* or *Animosity*, each with a "Test" roll. Fleeing models re-test (*All Alone*). |
| **Recovery** | your turn | `recovery-phase` | Fleeing models: a rally roll, 2D6 against their Ld. Stunned → knocked down (applied, with Undo). Knocked down: "Stands up" per model, default ticked. |
| **Movement** | your turn | `movement-order`, `charging`, `running`, `hiding`, `climbing`, `falling-jumping` | The movement order as three lines (charges, compulsory moves, the rest). Models that are knocked down: "crawl 2" / stand up at half rate" note. |
| **Shooting** | your turn | `shooting-overview`, `casting-spells` | Standing, non-fleeing models with a `missile` item, with that item. Casters with their known spells and Difficulty (`spells.json`), and a "Cast" 2D6 roll per spell. |
| **Close combat** | your turn | `close-combat-basics`, `parry`, `moving-breaking-from-combat`, `all-alone` | A reminder that knocked-down and stunned enemies are auto-hit / taken out (`wounds-injuries-in-game`). The wound roll (§45.4) is the main action here. |
| **Opponent's turn** | their turn | `wounds-injuries-in-game` | One step with three sub-labels (Movement · Shooting · Close combat). Your roster stays live for wound rolls and OOA. Nothing to tick. |
| **End of game** | any time | `rout-tests` | Reached by a failed rout test (offered, not forced), *Voluntary rout* (from the rout chip once eligible), or *End battle*. Leads to Go to Post-Battle. |

- **Next ›** advances one step. After *Close combat* comes *Opponent's turn*, then your next *Start of turn*. If they go first, the battle opens on *Opponent's turn*.
- **‹ Back** steps back. Going back across a turn boundary asks, as the turn counter does now (`turnBackConfirm`).
- ✅ **Turn numbering follows the rulebook** _(decided by the owner)_. `rules.json` `turn-sequence` defines a turn as one player's whole turn ("players alternate whole turns"); there is no round of two turns. So every turn gets its own number, whoever's it is: the first player's turn is turn 1, the second player's turn is turn 2, and so on. The tracker shows `Turn 3 · Your turn` or `Turn 4 · Opponent's turn`. The event log prefixes every line with `T3 · Shooting:`.
- ✅ **Empty steps stay visible** _(decided by the owner)_. A step whose panel has nothing to list (no stupid models, nobody fleeing, nobody to rally) still shows, with a one-line "nothing to do" and its **Rules for this step** disclosure, so players see and learn the whole sequence. Next is one tap either way.
- ✅ **The tracker is always on** _(decided by the owner)_. There is no simple-counter mode; the tracker replaces today's turn counter.
- ✅ **Multiplayer games (3+ warbands)** _(decided)_: *Opponent's turn* becomes *Other players' turns*, one step, numbered as one turn per other player in table order (the player sets how many others there are at Pre-game). No per-opponent detail.

#### 45.3.2 Model states

The tracker is only useful if the app knows who is down. `BattleSession` gains:

```ts
// on BattleSession (all optional; absent = empty)
phase?: 'pregame' | 'start' | 'recovery' | 'movement' | 'shooting' | 'combat' | 'opponent' | 'ended';
firstPlayer?: 'me' | 'them';
stunned?: OutOfActionTally;      // already added in §45.1 item 5
knockedDown?: OutOfActionTally;  // new here
fleeing?: OutOfActionTally;      // new here
```

One tally per state, in the same shape as `outOfAction`, so every state uses the same card controls and the same helpers. _(Changed 2026-11-25 from a per-model `modelStates` map, once stunned shipped early as a tally in §45.1.)_ A model is in at most one of out of action / stunned / knocked down; *fleeing* combines only with standing. Setting one state clears the others for that model.

- **Out of action stays where it is** (`outOfAction` tally), so §4.3.1 and the wizard feed-forward are untouched. A model marked OOA loses its state entry.
- **Heroes and hired swords** get a state chip on their card: tap to cycle *Standing → Knocked down → Stunned → Standing* (this replaces §45.1's separate Stunned toggle), and a separate *Fleeing* toggle (fleeing combines with standing only).
- **Henchmen groups** get two more counters (KD, Fleeing) next to the OOA and Stunned counters from §45.1. The sum is capped by the models not OOA.
- **Recovery applies the rule as written** (`recovery-phase`): on entering your Recovery step, stunned become knocked down. The panel shows "2 stunned → knocked down" with **Undo**. Standing up is a per-model tick, default on, because the rules say knocked-down models *may* stand.
- **Shooting and casting lists** leave out knocked-down, stunned and fleeing models (`shooting-overview`: "isn't stunned/knocked down"; a rallied model "can't move or shoot this turn, but can still cast spells", so it is kept in the casting list only).
- **Rout Ld** (§45.1) already skips stunned models; nothing changes there.
- The §45.1 *Recovery: clear stunned* button is removed: the Recovery step does it.
- ✅ **Track rallied-this-turn** _(decided)_: **yes, transient** (cleared at your next Start of turn), only to apply the shooting exception above.

#### 45.3.3 What the panel derives without new data

Everything in the table above comes from data the app already has. No phase tags are needed for v1:

| Derived list | From |
|---|---|
| Models that shoot | `equipment` items whose catalogue `category` is `missile` (`equipment.json` `categories`) |
| Casters and spells | `hero.spells` → `spells.json` (name, Difficulty) |
| Psychology tests | special rules on the unit **matched by exact rule name** to the `rules.json` psychology entries: *Stupidity*, *Animosity*, *Frenzy*, *Hatred*, *Fear*, *All Alone*. Name matching only; no keyword search in rule text. |
| Immune to Psychology | a unit with the rule *Immune to Psychology* is left out of psychology prompts. The rout test still applies (`rout-tests`: "Even psychology-immune warbands like Undead must test"). |
| Rout | §45.1 |

Each step has a **Rules for this step** disclosure that opens the listed `rules.json` entries in the existing rule sheet. No new rule text.

#### 45.3.4 Phase abilities — v2, data pass

Skills and special rules that matter in one phase (e.g. Quick Shot, Pistolier and Knife Fighter in Shooting; Step Aside or Sprint elsewhere) need a phase tag. The text in `skills.json` names the phase, but matching on rule text is not reliable enough to show at the table.

- **Data:** a new `src/data/phaseTags.json`, `{ "<skill or rule id>": ["shooting", ...] }`, with `source: "app design"`, like `scenarioWeights.json` (§21.3). It is metadata about *when to remind*, not game data, so it is allowed under the sourcing rule. The rule text shown is still the source's own, 1:1.
- **Panel:** each step lists "Abilities now" per model with a disclosure for the effect text.
- **Order of work:** tag the core skill lists first (Combat, Shooting, Academic, Strength, Speed), then the psychology-carrying warband rules, then warband skill lists. Untagged entries simply don't appear; nothing breaks.
- ✅ **Who tags** _(decided by the owner)_: Codex drafts the tags from the effect text, one PR per batch in the order above. Each tag in the PR carries the phrase from the effect text it was based on (in the PR description, not in the data file). The owner reviews every batch as a diff before merge; nothing is merged unreviewed.
- ✅ **Separate from the effect layer** (`concurrent-rosterheim.md` §3.2) _(decided)_: **separate files.** `phaseTags.json` is about reminders; an effect layer changes numbers, and needs stricter review.

#### 45.3.5 Feed-forward

| Tracker capture | Used by |
|---|---|
| Turn and phase | event-log prefix; the BattleRecord notes (as now) |
| Turns played | ✅ _(decided by the owner)_ `BattleRecord.turns?: number`: the number of the last turn reached (rulebook numbering, §45.3.1). Shown in Your Battles and the campaign log ("8 turns"). Optional, so old records and battles entered after the fact (Skip to Post-Battle) carry none. Pre-filled in wizard step 1 from the tracker, editable. |
| Model states | rout Ld and lists during the game only; discarded at commit |

- **Storage:** `turns` goes into the battle's stored record the same way `houseRules` does (§34.5). Checked 2026-11-25: `public.battles` stores the record in `data jsonb` (`0001_init.sql`), so **no migration** is needed.

### 45.4 Wound and serious-injury rolls feed the record (F4)

- **Per-model Wound roll** on each roster card (heroes and hired swords; groups ask "how many" first). The result is logged as now, and **sets the state** (§45.3.2): 1–2 knocked down, 3–4 stunned, applied with Undo, because they are table facts both players see. On **Out of action** it shows a one-tap "Mark Name out of action" with Undo, so the roll never sets OOA by itself (§1).
- **Serious injury at the table:** the D66 tool asks "for whom?" (a picker over OOA heroes). The result is stored on the session as `seriousInjuries?: Record<heroId, string /* D66 key */>`.
- **Wizard step 2** pre-fills that hero's injury from the session ("Rolled at the table: 22 Leg Wound", with the label and result read from the injury table), editable as every pre-fill is (§4.3.1 feed-forward table: add the row).
- ✅ **Generic D66 button stays** _(decided)_ for house rules and checking, but it no longer writes into the record.

### 45.5 Underdog bonus pre-filled (F5)

- At **Continue** on pre-battle, store `ratingsAtStart?: { mine: number; theirs: number | null }` on the session (rating now, not at commit, because the post-battle XP changes it).
- At step 1, when both are known: pre-fill `underdogBonus` with `underdogFor([mine, theirs])`, but only if this warband is the underdog. Hint: "Rating 142 vs 231 (gap 89) → +2". If the opponent was typed free-hand, show the field empty as now.
- Multiplayer: out of scope (one opponent field).

### 45.6 Wizard: table steps first, empty steps explained (F7, F8)

**Order**, following `rules.json` `post-battle-sequence`:

| New | Step | Was |
|---|---|---|
| 1 | Battle Info | 1 |
| 2 | Injuries | 2 |
| 3 | Experience | 3 |
| 4 | Exploration & wyrdstone (the current Income content) | 6 |
| — | _"Done at the table" checkpoint_ | — |
| 5 | Advances | 4 |
| 6 | Dead Models | 5 |
| 7 | Upkeep | 7 |
| 8 | Confirm | 8 |

- **Why Exploration before Advances is safe:** exploration dice depend only on participating heroes not OOA and the result (`ExplorationRoll.tsx` l.34). Neither depends on advances or cleanup. **Build check:** do the Exploration grants (`xp` to a hero) need to land before Advances, so an XP grant can trigger an advance in the same battle? With the new order they do, which is an improvement. Confirm that `StepAdvances` reads `draft` XP including grants.
- **Checkpoint** after step 4: "The table steps are done. Finish now, or later. Your progress is saved." with **Continue** and **Finish later** (goes to the roster; the draft persists per §35.2). The Resume card shows "Post-battle, step 5 of 8".
- ✅ **Empty steps stay visible** _(decided by the owner, 2026-11-25, same reasoning as the tracker in §45.3.1: players learn the post-battle sequence)_. The wizard is always 8 steps. When Advances, Dead Models or Upkeep has nothing to do, the step shows one line with the reason ("Nothing to do: no hired swords to pay") and a **Rules for this step** disclosure opening the matching `rules.json` entry (`post-battle-sequence`, `hired-swords-recruiting`). Next is one tap. The step is never removed from the list, so no recomputation of the step list is needed. (F7 is resolved by making the empty step fast and explanatory, not by hiding it.)
- **Step list:** tapping the "Step x of 8" subtitle opens a list of the steps for jumping back. Jumping forward only to steps already visited.
- `WIZARD_STEPS` is reordered. `wizard.step` in a persisted draft is an index, so store the step **id**, not the index. Map old drafts: index → old id → new position. Old drafts are otherwise dropped by the §35.2 stale guard anyway.

### 45.7 Not in this section

- Veterans (post-battle sequence step 5), rare-item rolls and Dramatis Personae lookup stay in Trading after commit (§4.3.3). ✅ _(decided)_ No new wizard step. The Trading Post gets a "Post-battle shopping" header when opened through "Commit & visit Trading Post".
- Warband-specific post-battle rules (Banditry, Cutpurse, Seeker): see `concurrent-rosterheim.md` §3.2, second phase.
- Tracking the **opponent's** models: still not done (§4.3.1 A). The tracker is for your own warband; the opponent's turn is one step.
- Server-side drafts across devices: still `localStorage` only (§4.3.2).

### 45.8 Build order

1. §45.1 (bugfix PR incl. stunned tracking; tests on `countBattleModels`, the rout-Ld resolver and the stunned/OOA interplay).
2. §45.2 + §45.3.1–45.3.3 + §45.3.5 (layout, tracker, model states, derived panels, `turns` on the record; one PR, client only).
3. §45.4 (wound roll sets state; serious injury feeds step 2).
4. §45.5 (underdog pre-fill).
5. §45.6 (wizard order, one-line empty steps, checkpoint, step-id persistence).
6. §45.3.4 (phase tags: Codex data PRs in batches, each reviewed by the owner).

### 45.9 Acceptance

1. A warband with a sitting-out hero: he is not on the battle roster and not in the rout total. Rating and the wyrdstone price are unchanged.
2. Leader OOA or stunned: the rout card names the fallback model and its Ld; a henchmen group can be the fallback; a stunned fallback is skipped. After §45.3: a knocked-down leader still counts.
3. *I go first*: Next from Pre-game lands on Turn 1 · Your turn, Start of turn. After Close combat, Next lands on Turn 2 · Opponent's turn, then Turn 3 · Your turn. *They go first*: Pre-game → Turn 1 · Opponent's turn → Turn 2 · Your turn.
4. Empty steps (e.g. Recovery with nobody stunned, knocked down or fleeing) still appear, with "nothing to do" and the rules disclosure.
5. A hero marked stunned in the opponent's turn shows as knocked down on entering your Recovery, with Undo. Knocked-down heroes stand up by default; untick one and he stays down into Movement.
6. Shooting lists a standing hero with a crossbow and leaves out a knocked-down one with a handgun. A caster shows his spells with Difficulty and a Cast roll.
7. A unit with *Stupidity* appears at Start of turn with a Test roll; an Undead warband with *Immune to Psychology* gets no psychology prompts, but still gets the rout test at 25%.
8. Rout test failed → the tracker offers End of game → Go to Post-Battle. Wizard step 1 shows the turns played, pre-filled; after commit the battle shows "N turns" in Your Battles.
9. Refresh mid-turn: turn, phase, first player and all states come back (§4.3.2).
10. There is no setting that turns the tracker off.
11. Campaign opponent, ratings 142 vs 231: step 1 shows +2 pre-filled. A typed opponent: empty.
12. No hired swords, no deaths, no advances: all 8 steps show; Advances, Dead Models and Upkeep each show a one-line reason and the rules disclosure.
13. Finish later at the checkpoint → the roster shows Resume → it reopens at step 5 with injuries and XP intact.
14. Wound roll 3 on a hero → he is stunned (Undo available); roll 6 → one tap marks him OOA; the D66 rolled for him appears pre-filled in step 2.
15. §4.3.3 navigation and §34 friendly checks still pass (a friendly still runs Info → Confirm).

---

## 46. Linked battles — two players, one synced battle ◻️

_Drafted 2026-11-25 against `main` @ `da7346c`. Project doc: `claude/linked-battles-spec.md`. Builds on §45 (turn tracker, model states); do not start before §45.2–45.3 have shipped. Amends §4.3.1 A, §4.3.2, §8.4 and §12.2 (scoped, see §46.1)._

_Decided 2026-11-25 by the owner: **both players need an account.** Linking is for signed-in users only, also for a friendly outside a campaign._

### 46.0 Why

Today each player runs the battle flow alone. Two things are reconstructed by hand that the other player's phone already knows: whose turn and phase it is, and who took whom out of action (§4.3.1 A: "revisit only if both players routinely use the app"). Linking two apps for one battle removes both, puts every roll in one shared log both players witness, and lets the result be agreed rather than typed twice.

Playing unlinked stays fully supported and unchanged. Linking is opt-in per battle.

### 46.1 Decisions this section supersedes (scoped)

| Was | Now |
|---|---|
| §8.4 / §12.2: Realtime is not used | Still true for every campaign and roster screen. **Exception:** one Realtime subscription per player while a *linked* battle is on the During Battle screen, closed on leaving the screen, unlinking or commit. Two connections for an hour or two per game, not one per member per campaign. |
| §4.3.2: the battle draft is `localStorage` only; nothing reaches the server before commit | Unlinked battles: unchanged. Linked battles: the `localStorage` draft stays the working copy, and **a summary of your own side** plus the shared clock and event log are mirrored to the server while the battle runs. The roster and the BattleRecord are still written only at commit (§4.3, unchanged). |
| §4.3.1 A: enemy casualties are a self-reported tally | Linked battles: attributed by the player whose model fell (§46.4). Unlinked: unchanged. |

### 46.2 Scope

- **Two players**, each with an account and their own warband. ❓ **3+ players** (multiplayer, §43): default **not in v1**.
- Works for **campaign battles and friendlies** (§34). The opponent does not need to be in your campaign: linking goes by code, not by membership.
- **Each player writes only their own side.** Nobody edits the other's models, ever (the same reasoning as §4.3.1 A).
- ❓ **Mord Hive.** Default: **Mordheim Manager first**; the tables carry a `system` column (default `'mordheim'`) so Mord Hive can reuse them later without a migration.

### 46.3 Data model

Three new tables. Migration `00NN_linked_battles.sql` — ⚠️ **placeholder number**: the next free number after `0073` in this repo, but the Supabase project is shared with Mord Hive, so check `Evin89/mordhivemanager`'s migrations for a collision before applying.

```sql
-- One row per linked battle.
create table public.linked_battles (
  id uuid primary key default gen_random_uuid(),
  system text not null default 'mordheim',
  code text not null unique,                 -- short join code, same alphabet as campaign codes (§8.5)
  host_id uuid not null references public.profiles (id),
  guest_id uuid references public.profiles (id),
  campaign_id uuid references public.campaigns (id) on delete set null,
  status text not null default 'open'
    check (status in ('open', 'active', 'ended', 'abandoned')),
  clock jsonb not null default '{}'::jsonb,  -- { turn, phase, firstPlayer: 'host'|'guest', activeSide: 'host'|'guest' }
  clock_version integer not null default 0,  -- optimistic concurrency for the clock (§46.3.2)
  result jsonb,                              -- §46.5: { proposedBy, outcome, turns, confirmedBy[] }
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '12 hours'
);

-- One row per player: a summary of their own side, written only by that player.
create table public.linked_battle_sides (
  battle_id uuid not null references public.linked_battles (id) on delete cascade,
  player_id uuid not null references public.profiles (id),
  warband_id uuid not null references public.warbands (id) on delete cascade,
  summary jsonb not null,   -- §46.3.1
  updated_at timestamptz not null default now(),
  primary key (battle_id, player_id)
);

-- Append-only shared log: rolls, state changes, attributions, notes.
create table public.linked_battle_events (
  id bigint generated always as identity primary key,
  battle_id uuid not null references public.linked_battles (id) on delete cascade,
  author_id uuid not null references public.profiles (id),
  turn integer not null,
  phase text not null,
  kind text not null check (kind in ('roll', 'state', 'attribution', 'note', 'clock')),
  payload jsonb not null,
  created_at timestamptz not null default now()
);
create index linked_battle_events_battle_idx on public.linked_battle_events (battle_id, id);
```

**RLS** (all three tables enabled):

- `linked_battles`: `select` where `auth.uid() in (host_id, guest_id)`; `insert` with `host_id = auth.uid()`; **no direct update/delete** — every change goes through the RPCs below.
- `linked_battle_sides`: `select` for both participants of the battle; `insert`/`update` only `player_id = auth.uid()` **and** the caller is a participant **and** `warband_id` is one of the caller's own warbands; no delete (cascades with the battle).
- `linked_battle_events`: `select` for both participants; `insert` only `author_id = auth.uid()` and caller is a participant and the battle is `active`; no update/delete (append-only; corrections are new events).
- Helper `public.is_linked_battle_participant(p_battle_id uuid) returns boolean`, `security definer`, `stable`, like `is_campaign_member`.

**RPCs** (`security definer`, `set search_path = public`):

- `create_linked_battle(p_warband_id uuid, p_campaign_id uuid) returns linked_battles` — checks the warband is the caller's; generates the code; inserts the host's side row with an empty summary.
- `join_linked_battle(p_code text, p_warband_id uuid) returns linked_battles` — only while `status = 'open'` and not expired and `guest_id is null` and the caller is not the host; checks the warband is the caller's; sets `guest_id`, `status = 'active'`; inserts the guest's side row.
- `advance_linked_clock(p_battle_id uuid, p_expected_version integer, p_clock jsonb)` — caller must be the participant whose side is `clock.activeSide` (or either player while `phase = 'pregame'`); fails with a version conflict if `clock_version <> p_expected_version`; increments the version; writes a `clock` event.
- `unlink_battle(p_battle_id uuid)` — either participant; `status = 'abandoned'`. Each player carries on unlinked with their local draft.
- `propose_linked_result` / `confirm_linked_result` — §46.5.

**Realtime:** add the three tables to the `supabase_realtime` publication. Clients subscribe with `postgres_changes` filtered on `id`/`battle_id` (RLS applies to Realtime). Postgres stays the source of truth, so a reconnecting phone just refetches.

**Retention:** a `pg_cron` job deletes `ended`/`abandoned` battles after 7 days and `open` ones past `expires_at`. Nothing in these tables is needed after both players have committed: the BattleRecords (§4.3) are the history.

#### 46.3.1 The side summary

What the opponent's phone may see of your side — enough for the live strip (§46.4.2) and attribution, nothing of the roster blob. `warbands` RLS is untouched: a guest from outside your campaign never reads your warband.

```ts
type LinkedSideSummary = {
  warbandName: string;
  warbandType: string;
  ratingAtStart: number;              // feeds §45.5 for both players
  battleModels: number;               // countBattleModels (§45.1)
  down: number;                       // countDown
  routTestDue: boolean;
  routLd: { ld: number | null; name: string; reason?: string };
  models: Array<{                     // heroes and hired swords on the table
    id: string; name: string; kind: 'hero' | 'hiredSword';
    state: 'standing' | 'knockedDown' | 'stunned' | 'fleeing' | 'outOfAction';
  }>;
  groups: Array<{                     // henchmen groups
    id: string; name: string; count: number;
    outOfAction: number; stunned: number; knockedDown: number; fleeing: number;
  }>;
  wyrdstoneCarried: number;           // total only
};
```

#### 46.3.2 Sync rules

- **Local first.** The During Battle screen keeps reading and writing the `localStorage` session (§4.3.2). A change to your own side recomputes the summary and upserts your side row, debounced 300 ms. Taps never wait on the network.
- **Single writer per row.** Your side row is only ever written by you, so it has no conflicts. The clock has one writer at a time (the active side) and a version check, so a double tap or a stale phone gets a conflict, refetches and shows the current step.
- **Offline.** A failed push shows the existing connection banner (§8.4) as "Linked · offline — saved on this phone, will sync"; the next successful push sends the latest summary (not a replay). Events written offline are queued in the session and inserted on reconnect, in order, with their original turn and phase.
- **Unlink or expiry** leaves both local drafts intact; each player finishes alone, exactly as an unlinked battle.

### 46.4 Phase 46a — link, shared clock, live opponent

#### 46.4.1 Linking

- **Host:** on Pre-battle or the tracker's Pre-game step, **Link with opponent** → `create_linked_battle` → a sheet with a QR code and the code in large type ("MRDH-7F2K" style), plus *Share* (WhatsApp/Discord, as §8.5). If the opponent was picked from the campaign, the sheet also offers **Send invite** (§19 push), which opens the join screen with the code filled in.
- **Guest:** **Join a battle** on Play (§40) or Pre-battle → scan or type the code → pick one of their warbands → `join_linked_battle`. Their scenario and opponent fields are filled from the host's battle; editable only by the host until Pre-game ends.
- Both screens then show a **Linked with Grim Blades ●** chip in the tracker. Tapping it: connection state, the code, **Unlink**.

#### 46.4.2 The tracker, linked

- **Who goes first** is set on Pre-game by either player (the clock is writable by both in `pregame`); the other sees it change live.
- **Next** is shown only on the active player's phone. The other phone shows the same step, read-only: "Waiting for Grim Blades · Shooting" with their phase strip, and its own roster stays live for wound rolls and states (§45.3.1, *Opponent's turn*). Turn numbering as §45.3.1, shared.
- **Back** on the active phone goes through `advance_linked_clock` as well, so both phones step back together.
- **Opponent strip** above your roster: "Grim Blades · 3/11 down · Rout test due · Ld 7 (Dieter, leader stunned)", expandable into their model and group states, read-only.
- **Shared event log** (Tools › Event log): both players' rolls and state changes, each line marked with the player's warband name, in insertion order. Rolls made in the app (rout, wound, rally, cast, injury) are posted as `roll` events with the dice and the result, so the other player sees them as they happen.

### 46.5 Phase 46b — attribution and an agreed result

#### 46.5.1 Who took whom out

- In a linked battle, marking one of **your** models out of action opens a small sheet: **Taken out by** — the opponent's heroes and hired swords on the table (from their summary), plus *Their henchmen*, *Something else* (falling, a scenario effect) and *Skip*.
- The choice is written as an `attribution` event `{ victimModelId, byModelId | 'henchmen' | 'other' }`.
- The **opponent's** client folds attributions that name their models into their own enemy-OOA steppers (§4.3.1 A), as defaults they can still correct. Only they write their side, so the counter changes on their phone, from the event, never by your hand.
- Unmarking an OOA model writes a reversing `attribution` event; the opponent's count drops again.

#### 46.5.2 Agreeing the result

- On **End battle**, the player who ends it proposes the outcome (`propose_linked_result`: win/loss/draw from each side's view, turns played from the clock, who routed). The other player gets it on their tracker: **Confirm** or **Report a difference**.
- Both wizards then open with Battle Info pre-filled from the agreed result: opponent, scenario, result, turns (§45.3.5), underdog from both `ratingAtStart` values (§45.5), enemy OOA per hero from the attributions.
- Each player still commits **their own** roster and BattleRecord (§4.3, unchanged). Both records carry `linkedBattleId` in their `data` jsonb (no migration on `battles`).
- ❓ **One entry in the campaign log.** Default: when two BattleRecords in a campaign share a `linkedBattleId`, the log shows them as **one** game ("Ashen Writ beat Grim Blades · 9 turns · linked") with both rosters' changes underneath, instead of two separate reports.
- ❓ **When they disagree.** Default: *Report a difference* lets each player commit their own view; both records get `resultDisputed: true`, the log shows "Results differ" on that game, and the campaign leader resolves it through the existing battle edit/undo paths. No new arbitration screen in v1.

### 46.6 Not in this section

- Three or more players linked to one battle (❓ above).
- Spectators, or a third phone showing both sides.
- Editing or marking the opponent's models.
- Syncing the same player's battle across their own two devices (§4.3.2 still: one battle, one device).
- Chat. The shared event log takes `note` events, nothing more.

### 46.7 Cost and risk

- **Realtime:** two connections per linked battle, open only on the During Battle screen. Message volume is small (summaries debounced to 300 ms, a few dozen events per turn at most).
- **Game-store wifi** is the main risk; local-first (§46.3.2) means a dropped link never blocks a tap, it only delays the opponent's view.
- **Privacy:** the opponent sees only the side summary (§46.3.1) for the battle's lifetime plus 7 days. Their access ends when the battle is purged; nothing new is exposed about your warband outside the battle.

### 46.8 Build order

1. Migration (tables, RLS, helper, RPCs, publication, pg_cron purge) with SQL tests in `supabase/db-tests/linked-battles.sql` (run by `npm run db:test`) for every RLS rule: a non-participant reads nothing; a participant cannot write the other's side; only the active side can advance the clock; a guest cannot join a full, expired or own battle.
2. 46a client: link/join screens, linked chip, shared clock on the tracker, side-summary push, opponent strip, shared event log.
3. 46b client: attribution sheet and folding, propose/confirm result, wizard pre-fill, `linkedBattleId` on records, the merged campaign-log entry.

### 46.9 Acceptance

1. Host links, guest joins by QR and by typed code; a third account with the same code gets "battle already full".
2. Host's phone on Turn 3 · Shooting; guest's phone shows the same step read-only with "Waiting for…"; host taps Next → both phones show Close combat within a second or two.
3. Both tap Next at once on a stale phone → one wins, the other shows a conflict toast and the current step.
4. Guest marks a model stunned → host's opponent strip shows it; the guest's rout Ld change appears on the host's strip.
5. Wifi off on one phone for a turn: taps still work there; on reconnect the other phone catches up to the latest state and the queued events appear in order.
6. Guest marks a Zealot out of action, *Taken out by* Dieter → on the host's phone Dieter's kill counter goes up by one; unmarking takes it back.
7. Host ends the battle and proposes the result; guest confirms; both wizards open with result, turns, underdog and per-hero kills pre-filled; after both commit, the campaign log shows one game.
8. Unlink mid-battle → both phones carry on unlinked with all local marks intact.
9. A non-participant querying any of the three tables, directly or over Realtime, gets nothing.
10. Unlinked battles behave exactly as before §46.

---

## 47. Follow-ups from the Rosterheim comparison ◻️ ❓

_Researched 2026-11-23 (rosterheim.net: public pages, a walk through the app, its changelog and feedback board) against this spec. Full comparison: project doc `claude/concurrent-rosterheim.md`. Nothing here is decided yet unless marked; each ❓ carries a default for the owner to confirm or change._

### 47.1 What Rosterheim is

A free, single-developer community web app for Mordheim rosters (beta, weekly releases since January 2026), hosted on Firebase. Accounts are optional: without one it stores warbands in `localStorage`, with one (e-mail or Google) it syncs to the cloud. It is built for **one player managing their own warband**: there are no shared campaigns, standings, events or player-to-player features.

**Where it is ahead of MM:** rules automation per warband and per skill, house rules per warband, a gold ledger, loadouts, a 13-step turn-order tracker with phase abilities, warband-specific post-battle hooks, a Card Builder for printable fighter cards, and use without an account.

**Where MM is ahead:** everything between players — shared campaigns and standings, territory/rivalries/awards, events with RSVP and push, the event sheet, friendly games and battle history, scenario and battlefield generators, BTB objectives, gallery and profiles, the installable PWA, sharing to WhatsApp/Discord, and the sister app Mord Hive.

### 47.2 Already taken up

- **Turn structure** → §45.3 (decided 2026-11-25: wanted; modelled on the rulebook's whole-turn sequence rather than Rosterheim's interleaved steps).
- **Rout and stunned handling** → §45.1 ✅ live.
- **Linking two players' apps** (Rosterheim has nothing comparable) → §46.

### 47.3 Open candidates

| # | Candidate | Size | ❓ Default |
|---|---|---|---|
| 1 | **Missing warbands:** Lahmian, Lothern Sea Patrol, Mercenaries (Ostermark, already noted in §30), Night Goblins Web, Skaven Clan Skryre. (Asrai Wayfarer: check whether it is a warband or a Hired Sword/DP.) | per warband | **Add those that exist on mordheimer.net**, through the §32 route (save page → converter → 1:1 check). Skip anything not on mordheimer.net. |
| 2 | **Skill effects as data** (Iron Sinews +1 S, Big Bully/Maneater unlocking skill lists, Dog of War widening Hired Swords, bloodline stat changes). Conflicts with §1 "warn, don't apply". | large | **Yes, as a confirmable proposal**: an optional `effects` field on skills (`statModifier`, `unlockSkillList`, `unlockHiredSwords`), shown pre-ticked in the advance flow, untickable; only effects literally in the Mordheimer text, with the source in the data. Separate from the phase tags of §45.3.4. |
| 3 | **Warband-specific post-battle rules** (Banditry, Cutpurse, Wily Thief, Seeker). | medium | **Later**, after item 2: a "Warband rules" wizard step showing the relevant rule text with free gold/XP fields. |
| 4 | **Card Builder** — printable fighter cards (63×88 mm), components on/off and reorderable. | medium | **Yes**, through the §4.1.1 print path (no PDF library); ink-on-white plus the Rulebook look only, no theme engine. |
| 5 | **Gold ledger** — append-only log of gold and shard changes (wizard income, trading, upkeep, manual), filterable per battle. | medium | **Yes**, mirroring the equipment log of §18.2. Storage (jsonb field vs table) decided at spec time. |
| 6 | **More house rules** — blackpowder −20%, armour −50%, Light Armour 5+, ignore racial maximums, universal hiring. | small | **Add to the campaign/friendly `HOUSE_RULES` catalogue (§34)**; not per warband outside a campaign. |
| 7 | **Stand-alone Exploration page** and wyrdstone selling table under Tools, outside the wizard. | small | **Yes** — the data exists. |
| 8 | **Duplicate a warband** (new ids, no battles or campaign). | small | **Yes, if not already possible** — check first. |
| 9 | **Overrides with a note** (stat override "why"; per-model skill-list override; a per-model "house rule: ignore restriction" for §9.2/§9.3). | medium | **Only when the campaign has the matching house rule on.** The §9 refusals stay the default. |
| 10 | **Guest mode without an account** (`localStorage`, migrate later). | large | **No** — it conflicts with §1 ("Supabase is the only source of truth") and doubles the storage paths; onboarding (§26.4) and the gallery stay the trial path. |
| 11 | **Public roadmap / changelog page.** | small | **Yes**, as a static page fed by `changelog.json` (which already drives #changelog on Discord). |

---

## 48. Free daggers out of the treasury; a dead model's gear is lost ✅ _(specced 2026-11-09, built 2026-11-10; MM-004; migration 0074 to apply after the dry-run)_

_Renumbered on 2026-11-26 from §45 to §48 (and its migration from 0073 to 0074) when PR #68 was brought up to date: §45 went to battle flow v2 and 0073 to `0073_issue_fixed_discord_notify.sql` on `main` first._

**Why.** The warband-deletion analysis (§42, issue tracker MM-004) found loose free daggers in the stash of deleted warbands. The pattern is still live. On 2026-11-09, **24 active warbands held 49 free daggers in their treasury**, up to 6 in one warband; by the next morning it was 56 in 26.

Where they come from, from the data and the code:

| Route | Code | Evidence |
| --- | --- | --- |
| **Move to treasury** on a hero or Hired Sword | `ModelDetailScreen.tsx` `moveToTreasury` | 16 of the 24 warbands have an `equipmentLog` entry *Dagger · Moved to treasury*: 76 entries in total. This is the main route. |
| **Move to treasury** on a henchmen group | `HenchmenDetailScreen.tsx` `moveToTreasury` | Writes no `equipmentLog`, which explains most of the 5 warbands with no trace. |
| **Dead/captured/left hero, equipment → treasury** | `postBattle/draftHelpers.ts` `applyDraftToWarband` (`treasury = [...treasury, ...hero.equipment]`) | 8 of the 24 have a battle commit (`previous_data_at`). |

Dismissing a model is **not** a route: its gear goes with it (the dismiss copy in `strings.ts`). So the tracker's title "when a model is removed" is corrected to the three routes above.

The underlying problem: the free dagger (`createFreeDagger` in `lib/warbandFactory.ts`) is a normal `EquipmentItem` with `cost: 0`. Every equipment action treats it like bought gear. But it isn't gear the warband owns. It is part of the warrior ("all warriors are assumed to have a dagger"). It means nothing in the stash, it sells for 0 gc, and it piles up.

**Decided (Evin, 2026-11-09):** players may discard the free dagger (§48.2); a dead model's equipment is lost, as the rulebook says (§48.3); the cleanup does not give daggers back (§48.4).

### 48.1 One definition of "free dagger"

Move `isFreeDagger` out of `lib/weaponSlots.ts` into its own dependency-free module, `lib/freeDagger.ts` (with `withoutFreeDaggers`), so the weapon limits don't pull in the warband factory and its data. The rule stays as it is: `name` is "dagger" (trimmed, case-insensitive) **and** `cost` is 0 or missing. A bought dagger (2 gc) is a real weapon and is never affected. Do **not** match on `notes`: older data and Hired Sword gear don't all carry the "Free — every warrior…" note.

`weaponSlots.ts` imports it from there; `createFreeDagger` stays in `warbandFactory.ts`. Every rule below uses this one function.

### 48.2 The free dagger can be discarded, not moved

On the equipment list of a hero and a henchmen group (`EquipmentSection`), a free dagger gets **Discard** instead of *Move to treasury*. Discard removes it from the model completely. Nothing goes to the treasury and the gold doesn't change. Most players would rather not have the dagger on the card at all, and this gives them that without leaving a 0 gc item in the stash.

- One tap, no `ConfirmAction`: the item is worth nothing and changes nothing in the rating.
- Hired Swords are unchanged: their gear is fixed (PR #35), so their list has no controls at all.
- On a hero it writes an `equipmentLog` entry: *Dagger · lost · "Free dagger discarded"* (new string, `strings.modelDetail.logFreeDaggerDiscarded`). Henchmen groups have no equipment log, so nothing is written there.
- A bought dagger (cost > 0) keeps the normal controls.
- There is no control to get a discarded free dagger back. Someone who wants one buys a dagger in the shop.
- The weapon-limit message (`strings.modelDetail` "…on top of his free dagger. Move one to the treasury first.") is unchanged. It is about the *other* weapons, and the free dagger already doesn't count (`countWeaponSlots`).
- `createFreeDagger` stays as it is: new models still start with the dagger. Players who don't want it discard it.

### 48.3 Post-battle: a dead model's equipment is lost

The rulebook: "When a warrior is killed (Hero or Henchman) all his weapons and equipment are lost." The app currently offers *Send to treasury / Lost*, with *Send to treasury* as the default for wiped-out henchmen groups. That changes:

- **Dead hero** (`resultingStatus === 'dead'`): equipment is always lost. In Step 5 (`StepDeadCleanup.tsx`) the choice disappears. In its place, one muted line: "His equipment is lost with him." (new string `strings.postBattle.deadCleanup.equipmentLostDead`). In `applyDraftToWarband`, a dead hero's equipment never goes to the treasury, whatever `equipmentFate` says.
- **Wiped-out henchmen group** (count reaches 0 and the group is removed): the same. No choice; "Their equipment is lost with them." In `applyDraftToWarband` the `equipmentFateForDead === 'treasury'` branch goes away. The field `equipmentFateForDead` can be removed from `HenchmenBattleState` and from `createInitialDraft`. A battle draft saved in `localStorage` (§4.3.2) that still has the field must still load: an unknown extra field is ignored.
- **Captured or left** (`captured`, `left`): the choice stays as it is, but free daggers are filtered out when the gear goes to the treasury:

  ```ts
  treasury = [...treasury, ...hero.equipment.filter((e) => !isFreeDagger(e))];
  ```

  If such a hero carries only a free dagger, the choice isn't shown.
- ❓ **Captured and left: keep the choice?** Default: **keep it**. This pass only aligns *death* with the rulebook. Whether a captured hero's gear goes with him (to the captors) is a separate rules question.
- Changelog line for this part: see §48.7.

### 48.4 Clean up existing data — migration `0074_free_dagger_stash_cleanup.sql`

One-time `UPDATE` on `warbands.data` (all rows, including soft-deleted ones, so a restore via 0065 comes back clean): **remove** every free dagger (§48.1 rule, in SQL: `lower(trim(name)) = 'dagger' and coalesce((cost)::numeric, 0) = 0`) from `data->'treasury'`. Nothing else changes. Models that lost their dagger don't get it back: with §48.2, not having one is a normal state.

- **Don't** touch `updated_at`. This is a repair, not a player edit, and bumping it would trip the optimistic-concurrency check (§8.4) on any open screen. **Don't** write `warband_edits` rows. **Do** leave `previous_data` alone: an undo (§4.3) may bring daggers back into the stash once, and that is acceptable. A screen that is open during the migration and saves afterwards can write the old daggers back for that one warband. That is also acceptable: it happens once, and §48.2 stops the stash from filling again.
- Triggers on `UPDATE warbands`: the edit log (0035) fires on any `data` change, so `cleanup_free_dagger_stash()` switches `warbands_log_edit` off around its update and back on. The rating trigger (0016) only fires on a rating change, which doesn't happen. Nothing sets `updated_at` server-side.
- The repair lives in two functions, `strip_free_daggers_from_treasury(jsonb)` and `cleanup_free_dagger_stash()` (returns rows changed), so the db test runs exactly what the migration ran. Both are revoked from `anon`/`authenticated`.
- Before applying, Claude Code reports a **dry-run** from the live database: number of warbands changed and daggers removed. Evin approves, then the migration is applied.

`supabase/db-tests/free-dagger-stash.sql` (14 checks): free daggers in three spellings go, a bought dagger and a sword stay, models untouched, soft-deleted cleaned, no treasury key left alone, `updated_at` and rating unchanged, no edit-log or rating-history rows, the edit-log trigger works again afterwards, a second run changes nothing, players can't call it.

On the way: `0072_slack_delivery_check.sql` called `cron.*` unguarded, which broke `npm run db:test` (PGlite has no pg_cron). Its schedule now sits in the same `if pg_cron exists` guard as 0014. Production already ran it, so nothing changes there.

### 48.5 Tests

The repo has no unit-test runner, so these are `node:assert` fixtures in `scripts/test-free-dagger.mjs` (same approach as `test-pairing.mjs`, run by `npm run build`). It bundles the real modules with esbuild, stubbing Vite's `import.meta.glob`/`import.meta.env`.


- `isFreeDagger`: free dagger yes; bought dagger (2 gc) no; "Dagger " / "dagger" yes; dagger with `cost` missing yes.
- `applyDraftToWarband`: a **dead** hero with sword + free dagger and `equipmentFate: 'treasury'` → nothing lands in the treasury; a wiped-out henchmen group → nothing lands in the treasury; a **captured** hero with sword + free dagger and `equipmentFate: 'treasury'` → only the sword lands in the treasury.
- A saved battle draft with the old `equipmentFateForDead` field still loads and commits.
- `countWeaponSlots`: the first free dagger is exempt, a second one and a bought dagger count.
- The *Discard* control has no automated test (no component test setup); check it by hand: a free dagger shows *Discard*, a bought dagger *Move to treasury*, and discarding leaves treasury and gold unchanged.

### 48.6 How we know it worked

After deploy, this should return 0 and stay 0 (check again after a week; admin query, no new panel):

```sql
select count(*) from warbands, jsonb_array_elements(data->'treasury') t
where deleted_at is null and lower(trim(t->>'name')) = 'dagger' and coalesce((t->>'cost')::numeric, 0) = 0;
```

Secondary, not a pass/fail: the share of `starting_over` answers in §42's deletion feedback.

### 48.7 Changelog

User-facing line in `src/data/changelog.json`: "Free daggers can now be discarded instead of piling up in the treasury, and we've cleared the ones already there. A dead warrior's equipment is now lost with him, as the rulebook says."

# §49. Campaign ledger — what changed on every warband 🚧 _(specced 2026-11-27; MM-036; migration 0075)_

## 49.0 Why

Feedback on Discord (2026-11-27, a group about to start a 10+ player campaign): with that many warbands, players lose track of what everyone else changes between games — injuries, gold, advances, purchases. Their Blood Bowl league uses Tourplay, where every coach can see what every other coach did to their team, and they like the transparency.

The app already has most of the parts. It just doesn't show them to the right people:

- `warband_edits` (migration 0035, §4.9.4) already logs one row per real roster change via a trigger. But it records only *who and when*, is owner-only, and is meant for admin counts.
- Co-members can already read a campaign warband's **current** roster, whatever its visibility (§8.3). What they can't see is **how it got there**.
- The campaign activity feed (`CampaignActivityFeed.tsx`) merges battles, log entries, events, territory and honours. It has nothing about roster changes.

The ledger closes that gap. For each change, it records the *before* and *after* of the fields a league cares about, and lists the result per campaign.

## 49.1 Decisions (Evin, 2026-11-27)

1. **Opt-in per campaign.** The campaign leader turns it on or off in campaign Settings.
2. **Read access follows the warband's own read rules.** You can see a ledger entry only if you can read that warband (§8.3: owner, campaign co-member, or anyone if public) **and** you can read the campaign. In practice every member sees every member's ledger.
3. **History starts going forward.** Nothing is backfilled. The UI says "Since 27 Nov 2026".
4. **Off by default**, for new and existing campaigns. So this section also covers **a proper campaign Settings page** that explains every setting (§49.5.1).

Also settled:
- **The source of a change is decided on the server, never by the client.** Post-battle commit and undo both write `previous_data_at` (§4.3). Trading, recruiting and manual edits go through the same `updateWarband` save, so they all get **Roster edit**. The lines show what happened. A client-sent `source` would be easy to fake.
- **Only league-relevant fields go into the snapshot**, not the whole `data` jsonb (~1–3 KB rows, notes left out; BTB objectives live in their own table anyway).
- **"Ledger" is the UI name.**

## 49.2 Scope

In: `campaigns.ledger_enabled`; `warband_ledger` table, trigger, RLS; pure client diff; Ledger section on Activity + full list per warband; redesigned Settings page (§49.5.1).
Out: push notifications per entry; comments; approve/reject flow; backfill; merging ledger entries into the activity feed.

## 49.3 Data model — migration `0075_campaign_ledger.sql`

```sql
-- §49 Campaign ledger. Per-campaign, opt-in record of what changed on each
-- warband. Written only by a SECURITY DEFINER trigger. Read access follows the
-- warband's own read rules plus campaign visibility. Forward-looking only.

alter table public.campaigns
  add column if not exists ledger_enabled boolean not null default false,
  add column if not exists ledger_enabled_at timestamptz;

create function public.campaigns_stamp_ledger_enabled()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.ledger_enabled and not coalesce(old.ledger_enabled, false) then
    new.ledger_enabled_at := now();
  end if;
  return new;
end;
$$;

create trigger campaigns_stamp_ledger_enabled
  before update of ledger_enabled on public.campaigns
  for each row execute function public.campaigns_stamp_ledger_enabled();

create function public.ledger_snapshot(d jsonb)
returns jsonb language sql immutable set search_path = public as $$
  with
    m as (
      select h->>'id' as id, jsonb_build_object(
        'k', 'hero',
        'name', h->>'name',
        'unit', h->>'unitType',
        'status', h->>'status',
        'xp', coalesce(nullif(h->>'xp', '')::int, 0),
        'adv', coalesce((select jsonb_agg(a->>'detail' order by a->>'id') from jsonb_array_elements(coalesce(h->'advances', '[]')) a), '[]'),
        'inj', coalesce((select jsonb_agg(i->>'name' order by i->>'id') from jsonb_array_elements(coalesce(h->'injuries', '[]')) i), '[]'),
        'eq',  coalesce((select jsonb_agg(e->>'name' order by e->>'name') from jsonb_array_elements(coalesce(h->'equipment', '[]')) e), '[]'),
        'skills', coalesce(h->'skills', '[]'),
        'spells', coalesce(h->'spells', '[]')
      ) as v
      from jsonb_array_elements(coalesce(d->'heroes', '[]')) h
      union all
      select g->>'id', jsonb_build_object(
        'k', 'hench',
        'name', g->>'groupName',
        'unit', g->>'unitType',
        'count', coalesce(nullif(g->>'count', '')::int, 0),
        'xp', coalesce(nullif(g->>'xp', '')::int, 0),
        'adv', coalesce((select jsonb_agg(a->>'detail' order by a->>'id') from jsonb_array_elements(coalesce(g->'advances', '[]')) a), '[]'),
        'eq',  coalesce((select jsonb_agg(e->>'name' order by e->>'name') from jsonb_array_elements(coalesce(g->'equipment', '[]')) e), '[]')
      )
      from jsonb_array_elements(coalesce(d->'henchmenGroups', '[]')) g
      union all
      select s->>'id', jsonb_build_object(
        'k', 'sword',
        'name', s->>'name',
        'unit', s->>'type',
        'status', s->>'status',
        'xp', coalesce(nullif(s->>'xp', '')::int, 0),
        'adv', coalesce((select jsonb_agg(a->>'detail' order by a->>'id') from jsonb_array_elements(coalesce(s->'advances', '[]')) a), '[]'),
        'inj', coalesce((select jsonb_agg(i->>'name' order by i->>'id') from jsonb_array_elements(coalesce(s->'injuries', '[]')) i), '[]'),
        'eq',  coalesce((select jsonb_agg(e->>'name' order by e->>'name') from jsonb_array_elements(coalesce(s->'equipment', '[]')) e), '[]'),
        'skills', coalesce(s->'skills', '[]')
      )
      from jsonb_array_elements(coalesce(d->'hiredSwords', '[]')) s
    )
  select jsonb_build_object(
    'name',   d->>'name',
    'gold',   coalesce(nullif(d->>'gold', '')::int, 0),
    'shards', coalesce(nullif(d->>'wyrdstoneShards', '')::int, 0),
    'treasury', coalesce((select jsonb_agg(e->>'name' order by e->>'name') from jsonb_array_elements(coalesce(d->'treasury', '[]')) e), '[]'),
    'models', coalesce((select jsonb_object_agg(id, v) from m where id is not null), '{}')
  );
$$;

create table public.warband_ledger (
  id bigint generated always as identity primary key,
  warband_id  uuid not null references public.warbands (id) on delete cascade,
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  owner_id    uuid not null references public.profiles (id) on delete cascade,
  source      text not null check (source in ('battle', 'undo', 'edit')),
  before      jsonb not null,
  after       jsonb not null,
  edit_count  integer not null default 1,
  first_at    timestamptz not null default now(),
  last_at     timestamptz not null default now()
);

create index warband_ledger_campaign_idx on public.warband_ledger (campaign_id, last_at desc);
create index warband_ledger_warband_idx  on public.warband_ledger (warband_id, last_at desc);

alter table public.warband_ledger enable row level security;

create policy "warband_ledger_select" on public.warband_ledger
  for select to authenticated using (
    owner_id = auth.uid()
    or (
      exists (select 1 from public.warbands w where w.id = warband_id)
      and exists (select 1 from public.campaigns c where c.id = campaign_id and c.ledger_enabled)
    )
  );

create function public.log_warband_ledger()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_source text;
  v_before jsonb;
  v_after  jsonb;
  v_last   public.warband_ledger;
begin
  if new.campaign_id is null or new.deleted_at is not null then
    return null;
  end if;
  if not exists (select 1 from public.campaigns c
                 where c.id = new.campaign_id and c.ledger_enabled) then
    return null;
  end if;

  if new.previous_data_at is not null
     and new.previous_data_at is distinct from old.previous_data_at then
    v_source := 'battle';
  elsif old.previous_data_at is not null and new.previous_data_at is null then
    v_source := 'undo';
  else
    v_source := 'edit';
  end if;

  v_before := public.ledger_snapshot(old.data);
  v_after  := public.ledger_snapshot(new.data);

  if v_before = v_after then
    return null;
  end if;

  if v_source = 'edit' then
    select * into v_last from public.warband_ledger l
     where l.warband_id = new.id
     order by l.last_at desc
     limit 1;

    if found and v_last.source = 'edit'
       and v_last.campaign_id = new.campaign_id
       and v_last.last_at > now() - interval '10 minutes' then   -- ❓ window, §49.7
      if v_last.before = v_after then
        delete from public.warband_ledger where id = v_last.id;
      else
        update public.warband_ledger
           set after = v_after, last_at = now(), edit_count = edit_count + 1
         where id = v_last.id;
      end if;
      return null;
    end if;
  end if;

  insert into public.warband_ledger (warband_id, campaign_id, owner_id, source, before, after)
  values (new.id, new.campaign_id, new.owner_id, v_source, v_before, v_after);
  return null;
end;
$$;

create trigger warbands_log_ledger
  after update on public.warbands
  for each row
  when (old.data is distinct from new.data)
  execute function public.log_warband_ledger();
```

Notes: retention via `purge_old_audit_logs()` (0043, 3 years on `last_at`); cascades cover account deletion and admin purge (0057); disable `warbands_log_ledger` next to `warbands_log_edit` in bulk migrations (0074 lines 62/69); §46 linked battles must keep stamping `previous_data_at`; a broken ledger must never block a save.

## 49.4 Behaviour

| Situation | Result |
|---|---|
| Post-battle wizard commit | 1 entry `battle`, never merged. |
| Undo of the last battle | 1 entry `undo`. |
| Trading/recruiting/hand edits within 10 min | 1 entry `edit`, `edit_count` = number of saves. |
| Net-zero within the window | No entry (row deleted). |
| Only notes/stats/photo changed | No entry. |
| Not in a campaign, or ledger off | No entry. |
| Warband moved to another campaign | Old entries stay with the old campaign. |
| Leader switches the ledger off | Recording stops, members can't see it; rows kept and visible again when switched back on. UI shows a "Ledger paused …" gap (see constraint). |

## 49.5 Client

```ts
type LedgerSnapshot = {
  name: string; gold: number; shards: number; treasury: string[];
  models: Record<string, {
    k: 'hero' | 'hench' | 'sword'; name: string; unit: string;
    status?: ModelStatus; xp: number; count?: number;
    adv: string[]; inj?: string[]; eq: string[]; skills?: string[]; spells?: string[];
  }>;
};

type LedgerLine = {
  kind: 'gold' | 'shards' | 'treasury' | 'recruit' | 'remove' | 'status'
      | 'xp' | 'count' | 'advance' | 'injury' | 'injuryRemoved'
      | 'gear' | 'gearRemoved' | 'skill' | 'spell' | 'rename';
  modelName?: string;
  text: string;          // from strings.ledger.*
  tone: 'gain' | 'loss' | 'neutral';
};

export function diffLedger(before: LedgerSnapshot, after: LedgerSnapshot): LedgerLine[];
```

- Lists compare as multisets. Order: gold/shards, then per model in roster order (recruit/remove, status, injuries, advances, skills/spells, XP, gear), treasury last.
- Example lines: "+35 gc", "Hans — Leg wound", "Dieter — +1 WS", "Marksmen ×3 → ×2", "Recruited Swordsman (Youngbloods)", "Bought: Sword", "Mathias — dead".
- `src/api/ledger.ts`: `fetchCampaignLedger(campaignId, { warbandId?, before?: string, limit = 20 })`, keyset on `last_at`.
- `src/hooks/useLedger.ts`: key `['ledger', campaignId, warbandId ?? 'all']`, `useInfiniteQuery`, 60 s `staleTime`. Warband name/type/owner joined client-side from `useCampaignWarbandsQuery`.
- UI: Ledger section on Activity (last 5 entries, "See all ›" to a `ledger` sub-route; hidden when off except a one-line nudge for leaders). Entry card: warband name, owner (`PlayerLink`), relative time, source badge `After battle` / `Battle undone` / `Roster edit` with `×n`; first 4 lines then "+n more". Full list: filter chip per warband, infinite scroll, empty state "No changes since the ledger was switched on." Roster screen: "Ledger ›" link when applicable. Copy in `strings.ledger`.

### 49.5.1 Campaign Settings page — every setting explained

Today: one card with name, a bare BTB checkbox and notes; then `HouseRulesPanel`; then `DeleteCampaign` for leaders. No explanations; join code lives on Players (`JoinCodeCard`), Leave in `MembersList`; campaign visibility isn't editable anywhere.

New layout (same tab/route), fixed groups, each a `Card` + `SectionHeading` + one-line intro:

| Group | Settings | Explanation |
|---|---|---|
| **General** | Name, Campaign notes | Notes: where they actually appear (check). |
| **Rules** | BTB objectives · House rules · Friendly games | BTB: "Each player gets secret objectives. Only the warband's owner ever sees them, not even the leader." Others keep existing descriptions. |
| **Visibility & transparency** (new) | Campaign visibility · Campaign ledger | Visibility copy from actual RLS. Fixed line: "Members can always see each other's warbands in this campaign." |
| **Members & access** | Links to join code (Players tab) and Leave | No duplicate controls. |
| **Danger zone** | Delete campaign (leader) | Unchanged. |

`SettingRow` (new, `components/ui`): label, one-line description, control on the right, optional "What does this do? ›" expander (2–4 sentences), optional status text ("On since 27 Nov"), ≥ 48 px targets. BTB, house rules and friendlies move onto it. Non-leaders see the same page read-only with one `leaderOnlyHint` at the top.

Ledger row: description "Members see a history of changes to each warband in this campaign." Expanded: "Every change to a warband in this campaign is recorded: gold and wyrdstone, purchases and sales, recruits and departures, XP, advances, injuries and deaths, and hand edits. Each entry shows whether it came from a battle or a roster edit. Recording starts when you switch it on — nothing from before is shown. Switching it off pauses recording and hides the ledger; nothing is deleted." Switching on via `ConfirmAction` ("All N members will see changes to every warband in this campaign from now on."); off is direct; immediate save like house rules. Activity feed gets one "{leader} switched on the campaign ledger" item (kind `announcement`, from `ledger_enabled_at`).

Visibility row: select Private / Public via `updateCampaign`; private → public via `ConfirmAction`.

Decided: `openRosters` house rule retired; campaign visibility editable. Copy in `strings.campaign.settings.*` (reuse `settingsSection`, `usesBtbLabel`, `leaderOnlyHint`).

## 49.7 Open ❓
- ❓ Coalesce window deferred; 10 minutes in one place, no setting.

## 49.9 Acceptance
- [ ] Ledger off: saves write nothing.
- [ ] Commit → 1 `battle`; undo → 1 `undo`.
- [ ] 3 edits in 10 min → 1 `edit`, `edit_count = 3`, `before` first, `after` last.
- [ ] Buy + sell back → no row. Notes-only → no row.
- [ ] Co-member of a private warband sees entries; non-member of a private campaign sees nothing.
- [ ] Ledger off → non-owner sees none, owner sees own; back on → old rows back.
- [ ] Soft-deleted warband → entries hidden.
- [ ] BTB objectives table untouched.
- [ ] Odd/missing fields don't fail a save.
- [ ] 375 px: entry cards don't overflow.
- [ ] New campaign: ledger off.
- [ ] Settings: every setting described; BTB/ledger/visibility have the expander; non-leader read-only; ledger-on and make-public confirm.
- [ ] Join code only on Players, Leave only in Members.
- [ ] `SettingRow` ≥ 48 px, no hardcoded colours, `var(--on-accent)` for button text.

---

## 50. Rewards of the Shadowlord — a skill advance for Possessed Magisters and Mutants ✅ _(specced and built 2026-11-29; MM-037)_

_From in-app report `0e76f80a` (Cult of the Possessed, a Magister): "I wouldn't mind being able to access the Rewards of the Shadowlord from here … when I level up." §49 is reserved for the campaign ledger (spec draft outside the repo)._

**Decisions:** all open points were decided as their defaults by Evin on 2026-11-29. One change against the first draft: the post-battle wizard does not get the reward itself (§50.4.1).

- **Sourcing (§3.3):** the table text in §50.3 is copied **1:1** from mordheimer.net (*Optional rules → Mordheim rulebook optional rules → Rewards of the Shadowlord*), pasted by Evin on 2026-11-29, curly apostrophes included. The app only adds machine fields next to it.
- No migration: everything lives in the warband `data` jsonb and in static data.

### 50.1 What the rule says (summary — the source text is in §50.3)

When a **Magister or Mutant of a Possessed warband** earns an advance that would let him pick a new skill, he may instead roll **2D6** on the Rewards table: 2 Wrath of the Shadowlord (he vanishes), 3–6 nothing, 7–8 a Mutation (D6: 1 = −1 to a characteristic of the player's choice; 2+ = pick a mutation from the Cult's list), 9–10 Chaos Armour, 11 a Daemon Weapon, 12 Possessed (+1 WS/S/A/W outside the maximums, loses D3 skills, can no longer use weapons or armour except Chaos Armour and Daemon weapons).

### 50.2 Scope

- **Warband:** `cult-of-the-possessed` only.
- **Units:** the Hero types **Magister** and **Mutants**. Not The Possessed.
- ✅ **Optional rule:** offered everywhere, labelled "Optional rule — agree it with your opponents". In a campaign it follows the house rule `shadowlordRewards` (*Rewards of the Shadowlord*, default **on**, `src/data/houseRules.ts`).

### 50.3 Data — `src/data/shadowlordRewards.json`

`name` + a space + `text` reproduces each source row word for word; `min`/`max`/`effect` are app fields. The source's table header reads "D6" although the roll is 2D6; the header isn't stored.

- Logic in `src/lib/shadowlord.ts`: `shadowlordRewardsEligible`, `shadowlordAllowed` (house rule), `shadowlordRow`, `rewardLabel`, `cultMutations`, `possessedMayUse`, `applyShadowlordReward` (pure: warband in, patch out).
- Rules tab: `rules.json` entry `rewards-of-the-shadowlord` (category `warbandSpecial`): the intro plus one paragraph per row, from the same file.

### 50.4 UI — the advance panel (Hero page)

*Record Advance* gets a fourth tab **Shadowlord** for an eligible Hero (`components/ShadowlordRewardPanel.tsx`), tagged "Optional rule — agree it with your opponents", with the verbatim intro.

1. **Roll.** *Roll 2D6* or enter 2–12. Shows the row's verbatim name and text.
2. **Resolve** per effect (§50.5); sub-choices inline; one tap records it.
3. **Log.** Every result, including *Nothing Happens*, is one skill-type advance: "Rewards of the Shadowlord: <label>" (+ sub-choice, e.g. "…: Mutation — Tentacle"). A line under the panel says removing that advance doesn't undo the reward.

#### 50.4.1 Post-battle wizard

The wizard stages advances and applies them at the end, while the rewards change equipment, the treasury and the Hero's status straight away. So the wizard shows an eligible Hero a one-line pointer instead ("Leave this advance open, finish the battle, then open his page and choose Record advance → Shadowlord"). Wizard advances are optional, and the Hero page then shows the advance as due. Hidden when the campaign switched the house rule off.

### 50.5 Effects

| Result | What the app does |
|---|---|
| 2 Wrath | `ConfirmAction` (destructive) → `status: 'dead'`, an injury record "Wrath of the Shadowlord" with the verbatim text, all equipment lost (logged), as for any dead model (§48). |
| 3–6 Nothing | Advance logged, nothing else. |
| 7–8 Mutation | D6 roll or pick. **1:** pick a characteristic → −1 (min 0). **2+:** pick one of the Cult's mutations (exclusive items with category `mutation`) → added at **0 gc** with its rules text. |
| 9–10 Chaos Armour | Item "Chaos Armour", armour, 0 gc, notes = the row's text. Already has one: advance logged, nothing added, the panel says so. |
| 11 Daemon Weapon | Pick the form from the close-combat weapons of the price chart → item "Daemon weapon (<form>)", melee, 0 gc, notes = the row's text. No stat automation for +1 S / +1 to hit. |
| 12 Possessed | +1 WS, S, A, W; the same +1s in `maximumBonus`; D3 rolled or picked, then the player picks that many skills to lose (fewer if he has fewer); weapons and armour other than Chaos Armour / Daemon weapons move to the treasury (logged); `possessed: true`. |

### 50.6 "Possessed" details

- `Hero.maximumBonus?: Partial<StatLine>` — `effectiveStatMaximums()` takes it as a fourth argument and adds it on top (Hero page and wizard), so the +1s never read as over the maximum.
- `Hero.possessed?: boolean` — the Hero page's buy and assign-from-treasury checks refuse weapons and armour other than Chaos Armour and Daemon weapons.
- Removing the advance later does not undo anything.

### 50.7 Checks

- `scripts/test-shadowlord.mjs` (in `npm run build`, and `npm run test:shadowlord`): every row's `name + ' ' + text` against the pasted source, 2–12 all map to a row, the rules entry carries the text, eligibility, the house rule, and each effect.
- Demo-mode click-through 2026-11-29: The Possessed gets no tab; Possessed, Daemon weapon, Mutation and Wrath all applied as above; no console errors.
- Changelog entry "Rewards of the Shadowlord".
