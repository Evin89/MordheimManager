import { Campaign } from '../types';
import { FRIENDLY_GAMES_KEY, friendliesAllowed } from '../data/houseRules';
import { useSetHouseRulesMutation } from '../hooks/useCampaign';
import { strings } from '../strings';
import { Button, SettingRow } from './ui';
import { HOUSE_RULES, isHouseRuleOn } from '../data/houseRules';

/**
 * The campaign's optional-rule toggles. The leader sees switches; everyone else
 * sees the same list read-only — it's the shared "what are we playing" the group
 * agreed on. Storage keeps only explicit settings, so a toggle writes the id's
 * boolean and unset ids fall back to the rulebook default (see data/houseRules).
 *
 * Below it, the §34.2.1 "Allow friendly games" setting — stored in the same map
 * under a reserved key, but a campaign setting rather than a house rule.
 */
export default function HouseRulesPanel({
  campaign,
  isLeader,
}: {
  campaign: Campaign;
  isLeader: boolean;
}) {
  const setHouseRules = useSetHouseRulesMutation(campaign.id);
  const s = strings.campaign.houseRules;
  const f = strings.campaign.friendlies;
  const allowFriendlies = friendliesAllowed(campaign);

  const setting = (on: boolean, change: () => void) => (a11y: { 'aria-labelledby': string; 'aria-describedby': string }) => (
    <Button {...a11y} role="switch" aria-checked={on} disabled={!isLeader}
      variant={on ? 'primary' : 'secondary'} onClick={change}>
      {on ? s.on : s.off}
    </Button>
  );

  return (
    <>
      <SettingRow label={s.section} description={isLeader ? s.leaderHint : s.memberHint}>
        <div className="pl-3">
          {HOUSE_RULES.map((rule) => {
            const on = isHouseRuleOn(rule, campaign.houseRules);
            return <SettingRow key={rule.id} label={rule.label} description={rule.description}
              control={setting(on, () => setHouseRules({ ...campaign.houseRules, [rule.id]: !on }))} />;
          })}
        </div>
      </SettingRow>
      <SettingRow label={f.allow} description={f.allowHint}
        control={setting(allowFriendlies, () => setHouseRules({
          ...campaign.houseRules, [FRIENDLY_GAMES_KEY]: !allowFriendlies,
        }))} />
    </>
  );
}
