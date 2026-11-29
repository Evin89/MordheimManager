import { useState } from 'react';
import equipmentData from '../data/equipment.json';
import { rollD6, rollDie, roll2D6 } from '../lib/dice';
import {
  SHADOWLORD_INTRO,
  ShadowlordChoice,
  ShadowlordRow,
  cultMutations,
  possessedMayUse,
  rewardLabel,
  shadowlordRow,
} from '../lib/shadowlord';
import { STAT_KEYS } from '../lib/statLine';
import { strings } from '../strings';
import { EquipmentItem } from '../types';
import ConfirmAction from './ConfirmAction';
import { Button } from './ui';

type Props = {
  warbandType: string;
  heroName: string;
  skills: string[];
  equipment: EquipmentItem[];
  hasChaosArmour: boolean;
  onApply: (choice: ShadowlordChoice) => void;
};

/** The forms a Daemon weapon may take: the close-combat weapons of the price chart. */
const DAEMON_FORMS: string[] = (equipmentData.common as { name: string; category: string }[])
  .filter((item) => item.category === 'melee')
  .map((item) => item.name);

const pill = (active: boolean) =>
  `min-h-[44px] rounded-md border px-3 text-sm font-semibold ${
    active ? 'bg-ember-500 text-on-accent border-ember-500' : 'border-ink-700 text-bone-100'
  }`;

/**
 * Rewards of the Shadowlord (spec §50.4): roll or enter 2D6, read the verbatim
 * result, make its sub-choice, record it. Roll-or-pick, like the other tables.
 */
export default function ShadowlordRewardPanel({ warbandType, heroName, skills, equipment, hasChaosArmour, onApply }: Props) {
  const t = strings.shadowlord;
  const [total, setTotal] = useState<number | null>(null);
  const [mutationRoll, setMutationRoll] = useState<number | null>(null);
  const [d3, setD3] = useState<number | null>(null);
  const [lost, setLost] = useState<string[]>([]);
  const row: ShadowlordRow | undefined = total !== null ? shadowlordRow(total) : undefined;

  function pickTotal(value: number) {
    setTotal(value);
    setMutationRoll(null);
    setD3(null);
    setLost([]);
  }

  const toLose = d3 === null ? 0 : Math.min(d3, skills.length);
  const movedGear = equipment.filter((e) => !possessedMayUse(e));

  return (
    <div className="space-y-3">
      <p className="text-bone-300 text-xs font-semibold uppercase tracking-wide">{t.optionalTag}</p>
      <p className="text-bone-200 text-sm">{SHADOWLORD_INTRO}</p>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={pill(false)} onClick={() => pickTotal(roll2D6().total)}>
          {t.roll2d6}
        </button>
        <label className="text-bone-300 text-sm" htmlFor="shadowlord-total">
          {t.orEnter}
        </label>
        <select
          id="shadowlord-total"
          value={total ?? ''}
          onChange={(e) => pickTotal(Number(e.target.value))}
          className="min-h-[44px] rounded-md bg-ink-900 border border-ink-700 text-bone-100 px-2"
        >
          <option value="" disabled>
            2–12
          </option>
          {Array.from({ length: 11 }, (_, i) => i + 2).map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </div>

      {row && total !== null && (
        <div className="space-y-3 rounded-md bg-ink-900 border border-ink-800 p-3">
          <p className="text-bone-100 text-sm">
            <span className="font-semibold">
              {total} — {row.name}
            </span>{' '}
            {row.text}
          </p>

          {row.effect === 'vanish' && (
            <ConfirmAction
              prompt={t.vanishPrompt(heroName)}
              impact={t.vanishImpact}
              action={t.vanishAction}
              onConfirm={() => onApply({ effect: 'vanish' })}
              onCancel={() => setTotal(null)}
            />
          )}

          {row.effect === 'none' && <Button onClick={() => onApply({ effect: 'none' })}>{t.record}</Button>}

          {row.effect === 'mutation' && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={pill(false)} onClick={() => setMutationRoll(rollD6())}>
                  {t.rollD6}
                </button>
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <button key={n} type="button" className={pill(mutationRoll === n)} onClick={() => setMutationRoll(n)}>
                    {n}
                  </button>
                ))}
              </div>
              {mutationRoll === 1 && (
                <>
                  <p className="text-bone-300 text-sm">{t.atrophyPick}</p>
                  <div className="grid grid-cols-3 gap-2">
                    {STAT_KEYS.map((key) => (
                      <button
                        key={key}
                        type="button"
                        className={pill(false)}
                        onClick={() => onApply({ effect: 'mutation', atrophy: key })}
                      >
                        −1 {key}
                      </button>
                    ))}
                  </div>
                </>
              )}
              {mutationRoll !== null && mutationRoll >= 2 && (
                <>
                  <p className="text-bone-300 text-sm">{t.mutationPick}</p>
                  <ul className="space-y-2">
                    {cultMutations(warbandType).map((m) => (
                      <li key={m.id}>
                        <button
                          type="button"
                          onClick={() => onApply({ effect: 'mutation', mutationId: m.id })}
                          className="w-full text-left rounded-md border border-ink-700 p-3"
                        >
                          <span className="block text-bone-100 font-semibold">{m.name}</span>
                          <span className="block text-bone-300 text-xs mt-1">{m.rulesText}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}

          {row.effect === 'chaosArmour' && (
            <>
              {hasChaosArmour && <p className="text-bone-300 text-sm">{t.alreadyArmoured}</p>}
              <Button onClick={() => onApply({ effect: 'chaosArmour' })}>
                {hasChaosArmour ? t.record : t.addChaosArmour}
              </Button>
            </>
          )}

          {row.effect === 'daemonWeapon' && (
            <div className="space-y-2">
              <p className="text-bone-300 text-sm">{t.daemonFormPick}</p>
              <div className="flex flex-wrap gap-2">
                {DAEMON_FORMS.map((form) => (
                  <button
                    key={form}
                    type="button"
                    className={pill(false)}
                    onClick={() => onApply({ effect: 'daemonWeapon', form })}
                  >
                    {form}
                  </button>
                ))}
              </div>
            </div>
          )}

          {row.effect === 'possessed' && (
            <div className="space-y-2">
              {skills.length > 0 && (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-bone-300 text-sm">{t.d3Prompt}</span>
                    <button type="button" className={pill(false)} onClick={() => setD3(rollDie(3))}>
                      {t.rollD3}
                    </button>
                    {[1, 2, 3].map((n) => (
                      <button key={n} type="button" className={pill(d3 === n)} onClick={() => setD3(n)}>
                        {n}
                      </button>
                    ))}
                  </div>
                  {d3 !== null && (
                    <>
                      <p className="text-bone-300 text-sm">{t.losePick(toLose)}</p>
                      <div className="flex flex-wrap gap-2">
                        {skills.map((skill) => {
                          const on = lost.includes(skill);
                          return (
                            <button
                              key={skill}
                              type="button"
                              aria-pressed={on}
                              className={pill(on)}
                              onClick={() =>
                                setLost((current) =>
                                  on
                                    ? current.filter((s) => s !== skill)
                                    : current.length < toLose
                                      ? [...current, skill]
                                      : current,
                                )
                              }
                            >
                              {skill}
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}
                </>
              )}
              <p className="text-bone-300 text-sm">
                {movedGear.length > 0 ? t.gearToTreasury(movedGear.map((e) => e.name)) : t.noGearMoved}
              </p>
              <Button
                disabled={skills.length > 0 && (d3 === null || lost.length !== toLose)}
                onClick={() => onApply({ effect: 'possessed', removeSkills: lost })}
              >
                {t.possessedAction}
              </Button>
            </div>
          )}
          <p className="text-bone-400 text-xs">{t.logNote(rewardLabel(row))}</p>
        </div>
      )}
    </div>
  );
}
