import rewardsData from '../data/shadowlordRewards.json';
import { getWarbandDefinition } from '../data/warbandRegistry';
import { EquipmentItem, Hero, StatLine, Warband } from '../types';
import { appendEquipmentLog } from './equipmentLog';
import { resolveEquipmentItem } from './equipmentLookup';
import { generateId } from './id';

/**
 * Rewards of the Shadowlord (spec §50) — an optional rule from the Mordheim
 * rulebook: a Possessed warband's Magister or Mutant may roll 2D6 on this table
 * instead of picking a skill. The table text lives verbatim in
 * `shadowlordRewards.json`; this module adds what the app does with each row.
 */

export type ShadowlordEffect = 'vanish' | 'none' | 'mutation' | 'chaosArmour' | 'daemonWeapon' | 'possessed';

export type ShadowlordRow = {
  min: number;
  max: number;
  effect: ShadowlordEffect;
  name: string;
  text: string;
};

export const SHADOWLORD_TITLE: string = rewardsData.title;
export const SHADOWLORD_INTRO: string = rewardsData.intro;
export const SHADOWLORD_TABLE = rewardsData.table as ShadowlordRow[];

const ELIGIBLE: Record<string, string[]> = {
  'cult-of-the-possessed': ['Magister', 'Mutants'],
};

/** "Magister or Mutant from a Possessed warband" — not The Possessed themselves. */
export function shadowlordRewardsEligible(warbandType: string, unitType: string | undefined): boolean {
  return !!unitType && (ELIGIBLE[warbandType]?.includes(unitType) ?? false);
}

/** Campaign house rule (§50.2a): on unless the campaign switched it off. */
export const SHADOWLORD_HOUSE_RULE = 'shadowlordRewards';
export function shadowlordAllowed(campaign: { houseRules?: Record<string, boolean> } | null | undefined): boolean {
  return campaign?.houseRules?.[SHADOWLORD_HOUSE_RULE] ?? true;
}

export function shadowlordRow(total: number): ShadowlordRow | undefined {
  return SHADOWLORD_TABLE.find((row) => total >= row.min && total <= row.max);
}

/** "Wrath of the Shadowlord!" → "Wrath of the Shadowlord", for labels only. */
export function rewardLabel(row: ShadowlordRow): string {
  return row.name.replace(/[.!]+$/, '');
}

/** The Cult's mutations — the list the Mutation result picks from. */
export function cultMutations(warbandType: string) {
  const definition = getWarbandDefinition(warbandType);
  return (definition?.exclusiveEquipment ?? []).filter((e) => (e.category as string) === 'mutation');
}

/** The only arms a Possessed warrior may still use (§50.6). */
export function isShadowlordGear(item: { name: string }): boolean {
  const name = item.name.trim().toLowerCase();
  return name === 'chaos armour' || name.startsWith('daemon weapon');
}

/** Weapons and armour — what "may no longer use weapons or armour" covers. */
function isWeaponOrArmour(item: { category: string }): boolean {
  return item.category === 'melee' || item.category === 'missile' || item.category === 'armour';
}

/** Whether a Possessed warrior may take this item (other gear is unaffected). */
export function possessedMayUse(item: { name: string; category: string }): boolean {
  return !isWeaponOrArmour(item) || isShadowlordGear(item);
}

export type ShadowlordChoice =
  | { effect: 'vanish' }
  | { effect: 'none' }
  | { effect: 'mutation'; atrophy: keyof StatLine }
  | { effect: 'mutation'; mutationId: string }
  | { effect: 'chaosArmour' }
  | { effect: 'daemonWeapon'; form: string }
  | { effect: 'possessed'; removeSkills: string[] };

const POSSESSED_GAINS: (keyof StatLine)[] = ['WS', 'S', 'A', 'W'];

/** The source text for an effect, used as item notes and injury text. */
function rowText(effect: ShadowlordEffect): string {
  return SHADOWLORD_TABLE.find((row) => row.effect === effect)?.text ?? '';
}

/**
 * Applies a resolved reward to one Hero and returns the warband patch. Every
 * outcome spends exactly one advance, logged as a skill-type advance ("instead
 * of picking a skill"); removing that advance later undoes nothing (§50.6).
 */
export function applyShadowlordReward(
  warband: Warband,
  heroId: string,
  choice: ShadowlordChoice,
  date: string,
): Partial<Warband> {
  const hero = warband.heroes.find((h) => h.id === heroId);
  if (!hero) return {};
  const row = SHADOWLORD_TABLE.find((r) => r.effect === choice.effect)!;
  let detail = `${SHADOWLORD_TITLE}: ${rewardLabel(row)}`;
  let next: Hero = { ...hero };
  let treasury = warband.treasury;
  const reward = (item: Omit<EquipmentItem, 'id'>) => {
    next.equipment = [...next.equipment, { ...item, id: generateId() }];
    next.equipmentLog = appendEquipmentLog(next.equipmentLog, 'acquired', item.name, SHADOWLORD_TITLE);
  };

  switch (choice.effect) {
    case 'vanish': {
      // Dead; his gear goes with him, as for any dead model (§48).
      for (const item of next.equipment) {
        next.equipmentLog = appendEquipmentLog(next.equipmentLog, 'lost', item.name, SHADOWLORD_TITLE);
      }
      next = {
        ...next,
        status: 'dead',
        equipment: [],
        injuries: [
          ...next.injuries,
          { id: generateId(), name: rewardLabel(row), effect: row.text, dateAcquired: date },
        ],
      };
      break;
    }
    case 'none':
      break;
    case 'mutation': {
      if ('atrophy' in choice) {
        const key = choice.atrophy;
        next.stats = { ...next.stats, [key]: Math.max(0, next.stats[key] - 1) };
        detail += ` — atrophy, −1 ${key}`;
      } else {
        const item = resolveEquipmentItem(choice.mutationId, getWarbandDefinition(warband.warbandType));
        if (item) {
          // A reward, not a purchase: free, whatever the list price.
          reward({ name: item.name, category: item.category, cost: 0, notes: item.notes });
          detail += ` — ${item.name}`;
        }
      }
      break;
    }
    case 'chaosArmour': {
      if (next.equipment.some((e) => e.name.trim().toLowerCase() === 'chaos armour')) {
        detail += ' — already wears Chaos Armour';
      } else {
        reward({ name: 'Chaos Armour', category: 'armour', cost: 0, notes: rowText('chaosArmour') });
      }
      break;
    }
    case 'daemonWeapon': {
      const name = `Daemon weapon (${choice.form})`;
      reward({ name, category: 'melee', cost: 0, notes: rowText('daemonWeapon') });
      detail += ` — ${choice.form}`;
      break;
    }
    case 'possessed': {
      const stats = { ...next.stats };
      const bonus = { ...(next.maximumBonus ?? {}) };
      for (const key of POSSESSED_GAINS) {
        stats[key] += 1;
        bonus[key] = (bonus[key] ?? 0) + 1;
      }
      // Weapons and armour he can no longer use go to the treasury (§50.6b).
      const kept = next.equipment.filter(possessedMayUse);
      const moved = next.equipment.filter((e) => !possessedMayUse(e));
      let log = next.equipmentLog;
      for (const item of moved) log = appendEquipmentLog(log, 'lost', item.name, `${SHADOWLORD_TITLE} — to the treasury`);
      next = {
        ...next,
        stats,
        maximumBonus: bonus,
        possessed: true,
        skills: next.skills.filter((s) => !choice.removeSkills.includes(s)),
        equipment: kept,
        equipmentLog: log,
      };
      treasury = [...treasury, ...moved];
      if (choice.removeSkills.length > 0) detail += ` — lost ${choice.removeSkills.join(', ')}`;
      break;
    }
  }

  next.advances = [...next.advances, { id: generateId(), type: 'skill', detail }];
  return {
    heroes: warband.heroes.map((h) => (h.id === heroId ? next : h)),
    ...(treasury !== warband.treasury ? { treasury } : {}),
  };
}
