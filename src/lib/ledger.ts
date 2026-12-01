import type { ModelStatus } from '../types';
import { strings } from '../strings';
import { getSpell } from './spellLookup';

type LedgerModel = {
  k: 'hero' | 'hench' | 'sword';
  name: string;
  unit: string;
  status?: ModelStatus;
  xp: number;
  count?: number;
  adv: string[];
  inj?: string[];
  eq: string[];
  skills?: string[];
  spells?: string[];
};

export type LedgerSnapshot = {
  name: string;
  gold: number;
  shards: number;
  treasury: string[];
  models: Record<string, LedgerModel>;
  modelOrder?: string[];
};

export type LedgerLine = {
  kind: 'gold' | 'shards' | 'treasury' | 'recruit' | 'remove' | 'status'
    | 'xp' | 'count' | 'advance' | 'injury' | 'injuryRemoved'
    | 'gear' | 'gearRemoved' | 'skill' | 'spell' | 'rename';
  modelName?: string;
  text: string;
  tone: 'gain' | 'loss' | 'neutral';
};

function added(old: string[] = [], next: string[] = []): string[] {
  const counts = new Map<string, number>();
  for (const item of old) counts.set(item, (counts.get(item) ?? 0) + 1);
  return next.filter((item) => {
    const count = counts.get(item) ?? 0;
    if (!count) return true;
    counts.set(item, count - 1);
    return false;
  });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isSnapshot(value: unknown): value is LedgerSnapshot {
  return isObject(value) && typeof value.name === 'string'
    && Number.isFinite(value.gold) && Number.isFinite(value.shards)
    && isList(value.treasury) && isObject(value.models)
    && (value.modelOrder === undefined || isList(value.modelOrder))
    && Object.values(value.models).every((model) => isObject(model)
      && (model.k === 'hero' || model.k === 'hench' || model.k === 'sword')
      && typeof model.name === 'string' && typeof model.unit === 'string'
      && (model.status == null || typeof model.status === 'string')
      && Number.isFinite(model.xp)
      && (model.k !== 'hench' || Number.isFinite(model.count))
      && isList(model.adv) && isList(model.eq)
      && [model.inj, model.skills, model.spells].every((list) => list === undefined || isList(list)));
}

const tone = (delta: number) => delta > 0 ? 'gain' : 'loss';

export function diffLedger(before: unknown, after: unknown): LedgerLine[] {
  if (!isSnapshot(before) || !isSnapshot(after)) return [];
  const t = strings.ledger;
  const lines: LedgerLine[] = [];
  const gold = after.gold - before.gold;
  const shards = after.shards - before.shards;
  if (gold) lines.push({ kind: 'gold', text: t.gold(gold), tone: tone(gold) });
  if (shards) lines.push({ kind: 'shards', text: t.shards(shards), tone: tone(shards) });
  if (before.name !== after.name) lines.push({ kind: 'rename', text: t.warbandRename(before.name, after.name), tone: 'neutral' });

  const order = new Set([
    ...(after.modelOrder ?? []), ...Object.keys(after.models),
    ...(before.modelOrder ?? []), ...Object.keys(before.models),
  ]);
  for (const id of order) {
    const old = Object.prototype.hasOwnProperty.call(before.models, id) ? before.models[id] : undefined;
    const next = Object.prototype.hasOwnProperty.call(after.models, id) ? after.models[id] : undefined;
    if (!old && next) {
      lines.push({ kind: 'recruit', text: t.recruit(next.unit, next.name), tone: 'gain' });
    } else if (old && !next) {
      lines.push({ kind: 'remove', text: t.remove(old.name), tone: 'loss' });
    } else if (old && next) {
      const line = (kind: LedgerLine['kind'], text: string, tone: LedgerLine['tone']) => {
        lines.push({ kind, modelName: next.name, text, tone });
      };
      if (old.name !== next.name) line('rename', t.rename(old.name, next.name), 'neutral');
      if (old.status !== next.status && next.status) {
        line('status', t.status(next.status), next.status === 'active' ? 'gain' : 'loss');
      }
      if (old.count !== next.count && old.count !== undefined && next.count !== undefined) {
        line('count', t.count(old.count, next.count), tone(next.count - old.count));
      }
      for (const item of added(old.inj, next.inj)) line('injury', item, 'loss');
      for (const item of added(next.inj, old.inj)) line('injuryRemoved', t.removed(item), 'gain');
      for (const item of added(old.adv, next.adv)) line('advance', item, 'gain');
      for (const item of added(next.adv, old.adv)) line('advance', t.removed(item), 'loss');
      for (const item of added(old.skills, next.skills)) line('skill', t.skill(item), 'gain');
      for (const item of added(next.skills, old.skills)) line('skill', t.removed(t.skill(item)), 'loss');
      for (const item of added(old.spells, next.spells)) line('spell', t.spell(getSpell(item)?.name ?? item), 'gain');
      for (const item of added(next.spells, old.spells)) line('spell', t.removed(t.spell(getSpell(item)?.name ?? item)), 'loss');
      if (old.xp !== next.xp) line('xp', t.xp(next.xp - old.xp), tone(next.xp - old.xp));
      for (const item of added(old.eq, next.eq)) line('gear', t.equipped(item), 'gain');
      for (const item of added(next.eq, old.eq)) line('gearRemoved', t.unequipped(item), 'loss');
    }
  }

  for (const item of added(before.treasury, after.treasury)) {
    lines.push({ kind: 'treasury', text: t.stored(item), tone: 'gain' });
  }
  for (const item of added(after.treasury, before.treasury)) {
    lines.push({ kind: 'treasury', text: t.withdrawn(item), tone: 'loss' });
  }
  return lines;
}
