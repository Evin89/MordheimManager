import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import ConfirmAction from '../../components/ConfirmAction';
import ConfirmByTyping from '../../components/ConfirmByTyping';
import SaveBar from '../../components/SaveBar';
import HouseRulesPanel from '../../components/HouseRulesPanel';
import { Button, Card, SectionHeading, Select, SettingRow, Textarea, TextField } from '../../components/ui';
import { campaignPath } from '../../lib/activeCampaign';
import { describeError } from '../../lib/errorMessage';
import {
  useCampaignSettingsMutation,
  useCampaignNameAvailability,
  useDeleteCampaignMutation,
  useSaveCampaignMutation,
  useSetActiveCampaign,
} from '../../hooks/useCampaign';
import { strings } from '../../strings';
import type { Campaign } from '../../types';
import { LEDGER_LOCALE } from './CampaignLedger';

const settings = strings.campaign.settings;

function SettingsGroup({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return (
    <Card as="section">
      <SectionHeading>{title}</SectionHeading>
      <p className="text-sm text-bone-300">{intro}</p>
      {children}
    </Card>
  );
}

export function CampaignSettings({ campaign, isLeader, memberCount }: {
  campaign: Campaign; isLeader: boolean; memberCount: number;
}) {
  const [edits, setEdits] = useState<Partial<Pick<Campaign, 'name' | 'notes' | 'usesBTB'>> | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'ledger' | 'public' | null>(null);
  const draft = { ...campaign, ...edits };
  const { checking, available } = useCampaignNameAvailability(draft.name, campaign.id);
  const duplicate = !checking && available === false;
  const saveCampaign = useSaveCampaignMutation();
  const settingsMutation = useCampaignSettingsMutation(campaign);
  const players = campaignPath(campaign.id, 'players');
  const ledgerEnabled = !!campaign.ledgerEnabled;
  const date = (at: string) => new Date(at).toLocaleDateString(LEDGER_LOCALE, { day: 'numeric', month: 'short', year: 'numeric' });

  function edit(patch: NonNullable<typeof edits>) {
    setEdits((current) => ({ ...current, ...patch }));
    setSaveError(null);
  }

  function clearDraft() {
    setEdits(null);
    setSaveError(null);
  }

  function apply(changes: Parameters<typeof settingsMutation.mutate>[0]) {
    settingsMutation.mutate(changes, { onSuccess: () => setConfirm(null) });
  }

  function ask(kind: typeof confirm) {
    settingsMutation.reset();
    setConfirm(kind);
  }

  return (
    <div className="space-y-4">
      {!isLeader && <p className="text-sm text-bone-400">{strings.campaign.leaderOnlyHint}</p>}
      <SettingsGroup title={strings.campaign.settingsSection} intro={settings.generalIntro}>
        <SettingRow stacked label={strings.campaign.nameLabel} description={settings.nameHint} control={(a11y) => (
          <TextField {...a11y} value={draft.name} disabled={!isLeader}
            onChange={(event) => edit({ name: event.target.value })} />
        )} />
        {duplicate && <p className="text-sm text-danger">{strings.connection.duplicate}</p>}
        <SettingRow stacked label={strings.campaign.notesLabel} description={settings.notesHint} control={(a11y) => (
          <Textarea {...a11y} value={draft.notes} disabled={!isLeader}
            onChange={(event) => edit({ notes: event.target.value })} />
        )} />
      </SettingsGroup>
      <SettingsGroup title={settings.rules} intro={settings.rulesIntro}>
        <SettingRow label={strings.campaign.usesBtbLabel} description={settings.btbHint}
          details={settings.btbDetails} control={(a11y) => (
            <Button {...a11y} variant={draft.usesBTB ? 'primary' : 'secondary'} role="switch"
              aria-checked={draft.usesBTB} disabled={!isLeader}
              onClick={() => edit({ usesBTB: !draft.usesBTB })}>
              {draft.usesBTB ? strings.campaign.houseRules.on : strings.campaign.houseRules.off}
            </Button>
          )} />
        <HouseRulesPanel campaign={campaign} isLeader={isLeader} />
      </SettingsGroup>
      {saveError && <p role="alert" className="text-sm text-danger">{saveError}</p>}
      {isLeader && <SaveBar dirty={edits !== null} onDiscard={clearDraft} onSave={() => {
        if (!duplicate && !settingsMutation.isPending) saveCampaign(draft, setSaveError, clearDraft);
      }} />}

      <SettingsGroup title={settings.transparency} intro={settings.transparencyIntro}>
        <SettingRow label={settings.visibility} description={settings.visibilityHint} details={settings.visibilityDetails}
          control={(a11y) => (
            <Select {...a11y} value={campaign.visibility} disabled={!isLeader || settingsMutation.isPending}
              onChange={(event) => {
                if (event.target.value === 'public') ask('public');
                else { ask(null); apply({ visibility: 'private' }); }
              }}>
              <option value="private">{settings.private}</option>
              <option value="public">{settings.public}</option>
            </Select>
          )}>
          {isLeader && confirm === 'public' && (
            <ConfirmAction variant="primary" prompt={settings.publishPrompt} impact={settings.publishImpact} action={settings.publishAction}
              busy={settingsMutation.isPending} onCancel={() => ask(null)} onConfirm={() => apply({ visibility: 'public' })} />
          )}
        </SettingRow>
        <p className="text-sm text-bone-300">{settings.membersSeeRosters}</p>
        <SettingRow label={settings.ledger} description={settings.ledgerHint} details={settings.ledgerDetails}
          status={ledgerEnabled && campaign.ledgerEnabledAt ? settings.onSince(date(campaign.ledgerEnabledAt))
            : campaign.ledgerDisabledAt ? strings.ledger.pausedSince(date(campaign.ledgerDisabledAt)) : undefined}
          control={(a11y) => (
            <Button {...a11y} role="switch" aria-checked={ledgerEnabled}
              variant={ledgerEnabled ? 'primary' : 'secondary'} disabled={!isLeader || settingsMutation.isPending}
              onClick={() => {
                if (ledgerEnabled) { ask(null); apply({ ledgerEnabled: false }); }
                else ask('ledger');
              }}>
              {ledgerEnabled ? strings.campaign.houseRules.on : strings.campaign.houseRules.off}
            </Button>
          )}>
          {isLeader && confirm === 'ledger' && (
            <ConfirmAction variant="primary" prompt={settings.ledgerPrompt} impact={settings.ledgerImpact(memberCount)} action={settings.ledgerAction}
              busy={settingsMutation.isPending} onCancel={() => ask(null)} onConfirm={() => apply({ ledgerEnabled: true })} />
          )}
        </SettingRow>
        {settingsMutation.error && <p role="alert" className="text-sm text-danger">{describeError(settingsMutation.error)}</p>}
      </SettingsGroup>

      <SettingsGroup title={settings.access} intro={settings.accessIntro}>
        <div className="flex flex-wrap gap-x-4">
          {isLeader && <Link className="inline-flex min-h-[48px] items-center text-ember-400" to={players + '#join-code'}>
            {settings.joinCodeLink}
          </Link>}
          <Link className="inline-flex min-h-[48px] items-center text-ember-400" to={players + '#campaign-members'}>
            {settings.leaveLink}
          </Link>
        </div>
      </SettingsGroup>

      {isLeader && <SettingsGroup title={settings.danger} intro={settings.dangerIntro}>
        <DeleteCampaign campaign={campaign} memberCount={memberCount} />
      </SettingsGroup>}
    </div>
  );
}

/**
 * Deleting a campaign.
 *
 * Refused by the database while anyone else is still a member (0011), because
 * the log and standings are the group's record, not the leader's. The button is
 * therefore not merely hidden while others remain — it explains what to do
 * first, since "why can't I delete this" is the question a hidden control
 * leaves unanswered.
 */
function DeleteCampaign({ campaign, memberCount }: { campaign: Campaign; memberCount: number }) {
  const deleteCampaign = useDeleteCampaignMutation();
  const setActive = useSetActiveCampaign();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const others = Math.max(0, memberCount - 1);

  return (
    <section className="space-y-3">

      {others > 0 ? (
        <p className="text-bone-300 text-sm">{strings.campaign.deleteCampaignBlocked(others)}</p>
      ) : !confirming ? (
        <Button variant="danger" onClick={() => setConfirming(true)}>
          {strings.campaign.deleteCampaignAction}
        </Button>
      ) : (
        <div className="space-y-2">
          <ConfirmByTyping
            phrase={campaign.name}
            label={strings.campaign.deleteCampaignTypeLabel(campaign.name)}
            action={strings.campaign.deleteCampaignAction}
            impact={<p>{strings.campaign.deleteCampaignImpact}</p>}
            onConfirm={async () => {
              const message = await deleteCampaign(campaign.id);
              setError(message);
              if (!message) {
                // The active-campaign pick is stored per device and would
                // otherwise point at a campaign that no longer exists.
                setActive('');
                navigate('/campaigns', { replace: true });
              }
            }}
          />
          {error && <p className="text-danger text-sm">{error}</p>}
          <button
            type="button"
            onClick={() => setConfirming(false)}
            className="w-full min-h-[48px] rounded-md text-bone-300 text-sm"
          >
            {strings.common.cancel}
          </button>
        </div>
      )}
    </section>
  );
}
