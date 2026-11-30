import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const bundle = await build({
  entryPoints: [fileURLToPath(new URL('../src/lib/ledger.ts', import.meta.url))],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
  define: { 'import.meta.env.DEV': 'false' },
  banner: { js: 'import.meta.glob = () => ({});' },
});
const { diffLedger } = await import(`data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`);

const hero = { k: 'hero', name: 'Hans', unit: 'Captain', status: 'active', xp: 2,
  adv: [], inj: ['Old wound'], eq: ['Sword', 'Sword', 'Dagger'], skills: [], spells: [] };
const hench = { k: 'hench', name: 'Marksmen', unit: 'Marksman', xp: 0, count: 3, adv: [], eq: [] };
const before = { name: 'Old Crew', gold: 20, shards: 1, treasury: ['Sword'],
  models: { h: hero, g: hench, departed: { ...hero, name: 'Dieter' } } };
const after = { name: 'New Crew', gold: 55, shards: 0, treasury: ['Sword', 'Sword'],
  models: {
    h: { ...hero, status: 'dead', xp: 3, adv: ['+1 WS'], inj: ['Leg wound'],
      eq: ['Axe', 'Sword', 'Dagger'], skills: ['Quick Shot'], spells: ['necromancy.lifestealer'] },
    g: { ...hench, count: 2 },
    recruit: { ...hero, name: 'Youngbloods', unit: 'Swordsman' },
  } };

const lines = diffLedger(before, after);
assert.deepEqual(lines.map((line) => line.kind), [
  'gold', 'shards', 'rename', 'status', 'injury', 'injuryRemoved', 'advance',
  'skill', 'spell', 'xp', 'gear', 'gearRemoved', 'count', 'recruit', 'remove', 'treasury',
]);
assert.deepEqual(lines.find((line) => line.kind === 'count'), {
  kind: 'count', modelName: 'Marksmen', text: '×3 → ×2', tone: 'loss',
});
assert.equal(lines.filter((line) => line.kind === 'gearRemoved').length, 1);
assert.match(lines.find((line) => line.kind === 'gearRemoved').text, /Sword/);
assert.equal(lines.filter((line) => line.kind === 'treasury').length, 1);
assert.deepEqual(diffLedger(before, {
  ...before, models: { ...before.models, h: { ...hero, eq: ['Dagger', 'Sword', 'Sword'] } },
}), []);
assert.deepEqual(diffLedger({ gold: 'abc', models: null }, after), []);
assert.deepEqual(diffLedger(before, { ...after, models: { h: { ...hero, eq: [null] } } }), []);
assert.equal(lines[0].text, '+35 gc');
assert.doesNotThrow(() => diffLedger(before, {
  ...before, models: { ...before.models, h: { ...hero, spells: ['constructor'] } },
}));

console.log('Ledger diff tests passed (all 16 kinds, multisets, henchman counts, malformed snapshots).');
