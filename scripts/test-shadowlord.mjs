import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

// Rewards of the Shadowlord (spec §50): source text and every effect.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = await build({
  entryPoints: [resolve(root, 'src/lib/shadowlord.ts')],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'neutral',
  define: { 'import.meta.env.DEV': 'false' },
  banner: { js: 'import.meta.glob = () => ({});' },
});
const lib = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);

// 1. Source text, 1:1 as pasted from mordheimer.net on 2026-11-29.
const SOURCE = {
  2: 'Wrath of the Shadowlord! The warrior is mutated beyond recognition and vanishes into the ruins, joining the many other horrors that roam Mordheim.',
  3: 'Nothing Happens. The capricious Shadowlord ignores the pleas of his servant.',
  7: 'Mutation. The warrior develops a severe mutation. Roll a D6. On a roll of 1 you lose a single point from one of your warrior’s characteristics (chosen by you), due to atrophy, or some such degrading mutation. On a roll of 2 or more you may choose which one of the mutations listed in the Cult of the Possessed Warbands section your warrior has been rewarded with.',
  9: 'Chaos Armour. The warrior’s body becomes encrusted with an arcane, all-enveloping suit of armour. This confers a basic 4+ save, but does not affect the model’s ability to cast spells or move in any way.',
  11: 'Daemon Weapon. The warrior receives a weapon with a bound Daemon inside it. This weapon adds +1 to his Strength in close combat, grants a +1 bonus on all to hit rolls using it. The user may choose the weapon’s form (a sword, an axe, etc), though it will not have any of the special abilities normally associated with common weapons of that type. An axe with a bound Daemon, for example, will not benefit from the usual extra save modifier.',
  12: 'Possessed! A Daemon takes over the soul and body of the warrior. He immediately gains +1 Weapon Skill, +1 Strength, +1 Attacks and +1 Wounds. These increases do not count towards his maximum characteristics. The warrior loses D3 of his skills (chosen by the player) and may no longer use weapons or armour, except for Chaos Armour or Daemon weapons.',
};
for (const [roll, text] of Object.entries(SOURCE)) {
  const row = lib.shadowlordRow(Number(roll));
  assert.equal(`${row.name} ${row.text}`, text, `row ${roll}`);
}
for (let n = 2; n <= 12; n++) assert.ok(lib.shadowlordRow(n), `roll ${n} has a row`);
const rules = JSON.parse(readFileSync(resolve(root, 'src/data/rules.json'), 'utf8'));
const entry = rules.entries.find((e) => e.id === 'rewards-of-the-shadowlord');
for (const text of Object.values(SOURCE)) assert.ok(entry.body.includes(text), 'rules entry carries the source text');

// 2. Eligibility.
assert.equal(lib.shadowlordRewardsEligible('cult-of-the-possessed', 'Magister'), true);
assert.equal(lib.shadowlordRewardsEligible('cult-of-the-possessed', 'Mutants'), true);
assert.equal(lib.shadowlordRewardsEligible('cult-of-the-possessed', 'The Possessed'), false);
assert.equal(lib.shadowlordRewardsEligible('reiklanders', 'Mercenary Captain'), false);
assert.equal(lib.shadowlordAllowed(null), true);
assert.equal(lib.shadowlordAllowed({ houseRules: { shadowlordRewards: false } }), false);

// 3. Effects.
const hero = () => ({
  id: 'h1', name: 'Bale Ichor', unitType: 'Magister', status: 'active',
  stats: { M: 4, WS: 3, BS: 3, S: 3, T: 3, W: 1, I: 3, A: 1, Ld: 8 },
  skills: ['Read Scroll', 'Sorcery', 'Haggle'], advances: [], injuries: [],
  equipment: [
    { id: 'd', name: 'Dagger', category: 'melee', cost: 0 },
    { id: 's', name: 'Sword', category: 'melee', cost: 10 },
    { id: 'l', name: 'Lantern', category: 'misc', cost: 10 },
  ],
});
const wb = () => ({ warbandType: 'cult-of-the-possessed', heroes: [hero()], treasury: [] });
const apply = (choice) => {
  const w = wb();
  const patch = lib.applyShadowlordReward(w, 'h1', choice, '2026-11-29');
  return { h: patch.heroes[0], treasury: patch.treasury ?? w.treasury };
};

let r = apply({ effect: 'none' });
assert.equal(r.h.advances.length, 1);
assert.equal(r.h.advances[0].detail, 'Rewards of the Shadowlord: Nothing Happens');

r = apply({ effect: 'vanish' });
assert.equal(r.h.status, 'dead');
assert.equal(r.h.equipment.length, 0);
assert.equal(r.h.injuries[0].effect, SOURCE[2].replace('Wrath of the Shadowlord! ', ''));

r = apply({ effect: 'mutation', atrophy: 'I' });
assert.equal(r.h.stats.I, 2);
assert.match(r.h.advances[0].detail, /atrophy, −1 I/);

r = apply({ effect: 'mutation', mutationId: 'tentacle' });
const tentacle = r.h.equipment.find((e) => e.name === 'Tentacle');
assert.ok(tentacle);
assert.equal(tentacle.cost, 0);

r = apply({ effect: 'chaosArmour' });
assert.equal(r.h.equipment.filter((e) => e.name === 'Chaos Armour').length, 1);
assert.equal(r.h.equipment.find((e) => e.name === 'Chaos Armour').cost, 0);

r = apply({ effect: 'daemonWeapon', form: 'Axe' });
assert.ok(r.h.equipment.some((e) => e.name === 'Daemon weapon (Axe)' && e.category === 'melee' && e.cost === 0));

r = apply({ effect: 'possessed', removeSkills: ['Haggle', 'Sorcery'] });
assert.deepEqual([r.h.stats.WS, r.h.stats.S, r.h.stats.A, r.h.stats.W], [4, 4, 2, 2]);
assert.deepEqual(r.h.maximumBonus, { WS: 1, S: 1, A: 1, W: 1 });
assert.equal(r.h.possessed, true);
assert.deepEqual(r.h.skills, ['Read Scroll']);
assert.deepEqual(r.h.equipment.map((e) => e.name), ['Lantern']);
assert.deepEqual(r.treasury.map((e) => e.name), ['Dagger', 'Sword']);
assert.equal(lib.possessedMayUse({ name: 'Daemon weapon (Sword)', category: 'melee' }), true);
assert.equal(lib.possessedMayUse({ name: 'Chaos Armour', category: 'armour' }), true);
assert.equal(lib.possessedMayUse({ name: 'Shield', category: 'armour' }), false);
assert.equal(lib.possessedMayUse({ name: 'Lantern', category: 'misc' }), true);

console.log('Shadowlord checks passed.');
