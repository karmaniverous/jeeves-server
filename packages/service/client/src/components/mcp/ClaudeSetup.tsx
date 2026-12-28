/**
 * The Connect page's setups for people (Claude plugin spec Decisions 74, 75), each complete on its own: one person on their own plan; a member of a Team or Enterprise organisation; and its Owner (the organisation upload, its default access, the organisation's connector, shared environments, updates). Whoever wants none of their conversations saved here installs the plugin all the same, and chooses Never save them.
 */
import type { ReactNode } from 'react';

import {
  ExternalLink,
  LINK_CLASS,
  Steps,
} from '@/components/mcp/DashboardCard';
import type { ServedPlugins } from '@/lib/claudeDashboard';
import {
  CLAUDE_BUNDLED_CONNECTORS_DOCS,
  CLAUDE_ORG_PLUGINS_DOCS,
} from '@/lib/claudeDashboard';

interface SetupProps {
  /** What the instance serves. */
  served: ServedPlugins;
  /** Open the cloud environments' tab. */
  onOpenCloud: () => void;
}

/** A link to another tab of the card. */
function TabLink({
  onClick,
  children,
}: {
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" className={LINK_CLASS} onClick={onClick}>
      {children}
    </button>
  );
}

/** One person on their own plan. */
export function OwnPlanSetup({ served, onOpenCloud }: SetupProps) {
  const { plugin, skills, publicHost } = served;
  return (
    <Steps>
      <ol>
        <li>
          <strong>
            Upload <code>{plugin.name}</code> and <code>{skills.name}</code>
          </strong>{' '}
          in <strong>Customize</strong>, <strong>Plugins</strong>,{' '}
          <strong>Add</strong>, <strong>Upload plugin</strong>. They reach chat,
          Cowork, cloud sessions and your Claude Code.
        </li>
        <li>
          <strong>Sign in to the connector</strong> when Claude asks, or in{' '}
          <strong>Customize</strong>, <strong>Connectors</strong>,{' '}
          <code>{plugin.name}</code> at <code>{publicHost}</code>,{' '}
          <strong>Connect</strong>.
        </li>
        <li>
          <strong>In Claude Code</strong> the plugins arrive by themselves, as{' '}
          <code>@synced</code> copies. Sign in once more there with{' '}
          <code>/mcp</code>.
        </li>
        <li>
          <strong>For cloud sessions,</strong> let your environments reach this
          instance: <TabLink onClick={onOpenCloud}>Cloud environments</TabLink>.
        </li>
      </ol>
      <p>
        To keep your conversations out of this instance, choose{' '}
        <strong>Never save them</strong> above. It covers every Claude account
        you use with this instance.
      </p>
      <p>
        On the Free plan, steps 1 and 2 are all you need: it has no Claude Code
        and no cloud sessions.
      </p>
    </Steps>
  );
}

/** A member of a Team or Enterprise organisation. */
export function MemberSetup({ served, onOpenCloud }: SetupProps) {
  const { plugin, publicHost } = served;
  return (
    <Steps>
      <ol>
        <li>
          <strong>Get both plugins</strong> in <strong>Customize</strong>,{' '}
          <strong>Plugins</strong>. If your Owner made them available, select
          each and <strong>Add</strong>; if required or installed by default,
          you have them. If your organisation offers neither, upload both zips
          yourself: an Owner still has to add the connector for the whole
          organisation, so ask one.
        </li>
        <li>
          <strong>Sign in to the connector:</strong> <strong>Customize</strong>,{' '}
          <strong>Connectors</strong>, <code>{plugin.name}</code> at{' '}
          <code>{publicHost}</code>, <strong>Connect</strong>. Choose what
          Claude may do: <code>read</code>, <code>write</code> or{' '}
          <code>destructive</code>.
        </li>
        <li>
          <strong>In Claude Code,</strong> signed in with your team account, the
          plugins arrive as <code>@synced</code> copies (run{' '}
          <code>/reload-plugins</code>). Sign in once more there with{' '}
          <code>/mcp</code>.
        </li>
        <li>
          <strong>For cloud sessions,</strong> let your own Default environment
          reach this instance, unless your Owner turned personal environments
          off: <TabLink onClick={onOpenCloud}>Cloud environments</TabLink>.
        </li>
      </ol>
    </Steps>
  );
}

/** The Team or Enterprise Owner. */
export function OwnerSetup({
  served,
  onOpenCloud,
  onOpenMember,
}: SetupProps & {
  /** Open the member's tab. */
  onOpenMember: () => void;
}) {
  const { plugin, skills } = served;
  return (
    <Steps>
      <ol>
        <li>
          <strong>
            Upload <code>{plugin.name}</code> and <code>{skills.name}</code>
          </strong>{' '}
          once for everyone: Organization settings,{' '}
          <strong>Plugins &amp; skills</strong>, <strong>Add</strong>,{' '}
          <strong>Upload a plugin</strong>; put the second in the same
          marketplace (<strong>Add to an existing marketplace</strong>).{' '}
          <ExternalLink href={CLAUDE_ORG_PLUGINS_DOCS}>
            Managing plugins
          </ExternalLink>
        </li>
        <li>
          <strong>Choose how members get them</strong> (
          <strong>Inventory</strong>, the plugin&apos;s menu,{' '}
          <strong>Default access</strong>): Required, Installed by default or
          Available to install. Give both the same access.
        </li>
        <li>
          <strong>Add the connector for the organisation.</strong> Only an Owner
          can: open <code>{plugin.name}</code> in <strong>Customize</strong>,{' '}
          <strong>Plugins</strong>, and add it under <strong>Connectors</strong>{' '}
          where it shows <strong>Not added</strong>. Don&apos;t add a custom
          connector as well: members would get the instance twice. Each member
          still signs in.{' '}
          <ExternalLink href={CLAUDE_BUNDLED_CONNECTORS_DOCS}>
            A plugin&apos;s connectors
          </ExternalLink>
        </li>
        <li>
          <strong>
            Let your shared cloud environments reach this instance:
          </strong>{' '}
          <TabLink onClick={onOpenCloud}>Cloud environments</TabLink>. Each
          member does the same for their own Default.
        </li>
        <li>
          <strong>To update,</strong> upload the new zip under the same plugin
          name. Members get it by themselves.
        </li>
        <li>
          Then follow{' '}
          <TabLink onClick={onOpenMember}>the member&apos;s steps</TabLink>{' '}
          yourself, and point your members at them.
        </li>
      </ol>
    </Steps>
  );
}
