/**
 * The Connect page's **Set up Claude** card (Claude plugin spec Decisions 74, 75): one tab for each kind of reader or place, each with all its steps: one's own plan, a Team member, a Team Owner, Claude Code on a computer, cloud environments, and `jeeves-admin` for those the server offers it. Nothing where the server offers no plugin.
 */
import { useState } from 'react';

import { AdminSetup } from '@/components/mcp/AdminSetup';
import { ClaudeCloud } from '@/components/mcp/ClaudeCloud';
import { ClaudeCode } from '@/components/mcp/ClaudeCode';
import {
  MemberSetup,
  OwnerSetup,
  OwnPlanSetup,
} from '@/components/mcp/ClaudeSetup';
import { DashboardCard, ExternalLink } from '@/components/mcp/DashboardCard';
import { Tabs } from '@/components/Tabs';
import type { ClaudeDashboard } from '@/lib/claudeDashboard';
import {
  CLAUDE_INSTALL_CHECKED,
  CLAUDE_USER_GUIDE,
} from '@/lib/claudeDashboard';

/** The setups that need the instance's own plugin. */
const SETUPS = [
  { id: 'own', label: 'Your own plan' },
  { id: 'member', label: 'Team member' },
  { id: 'owner', label: 'Team Owner' },
  { id: 'code', label: 'Claude Code' },
  { id: 'cloud', label: 'Cloud environments' },
] as const;

const ADMIN = { id: 'admin', label: 'jeeves-admin' } as const;

type SetupId = (typeof SETUPS)[number]['id'] | typeof ADMIN.id;

export function ClaudeSetupCard({ dashboard }: { dashboard: ClaudeDashboard }) {
  const { served } = dashboard;
  const admin = dashboard.admin?.served;
  const tabs = [...(served ? SETUPS : []), ...(admin ? [ADMIN] : [])];
  const [chosen, setChosen] = useState<SetupId>('own');
  if (tabs.length === 0) return null;
  const selected = tabs.some(({ id }) => id === chosen) ? chosen : tabs[0].id;

  /** Open another setup from a link in this one. The link goes with its setup, so the focus moves to the tab. */
  const open = (id: SetupId) => {
    setChosen(id);
    document.getElementById(`claude-tab-${id}`)?.focus();
  };
  const openCloud = () => {
    open('cloud');
  };
  return (
    <DashboardCard
      title="Set up Claude"
      aside={
        <ExternalLink href={CLAUDE_USER_GUIDE}>Claude user guide</ExternalLink>
      }
    >
      <Tabs
        tabs={tabs}
        selected={selected}
        onSelect={setChosen}
        label="Your plan, or where you use Claude"
        idPrefix="claude-tab"
        panelId="claude-tabpanel"
      />
      <div
        role="tabpanel"
        id="claude-tabpanel"
        aria-labelledby={`claude-tab-${selected}`}
        className="px-4 py-3 space-y-3"
      >
        <div className="space-y-3" data-testid={`claude-setup-${selected}`}>
          {served && selected === 'own' && (
            <OwnPlanSetup served={served} onOpenCloud={openCloud} />
          )}
          {served && selected === 'member' && (
            <MemberSetup served={served} onOpenCloud={openCloud} />
          )}
          {served && selected === 'owner' && (
            <OwnerSetup
              served={served}
              onOpenCloud={openCloud}
              onOpenMember={() => {
                open('member');
              }}
            />
          )}
          {served && selected === 'code' && <ClaudeCode served={served} />}
          {served && selected === 'cloud' && (
            <ClaudeCloud host={served.publicHost} />
          )}
          {admin && selected === 'admin' && <AdminSetup served={admin} />}
        </div>
        {served && (
          <p className="text-xs text-muted-foreground">
            Checked against the vendor&apos;s documentation on{' '}
            {CLAUDE_INSTALL_CHECKED}.
          </p>
        )}
      </div>
    </DashboardCard>
  );
}
