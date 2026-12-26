/**
 * The Connect page's Claude setups (Claude plugin spec Decisions 74, 75), one for each kind of reader, each complete on its own: a Team or Enterprise Owner (the organisation upload, its default access, the organisation's connector, shared environments, updates); a member of that team (getting the plugins, signing in to the connector, Claude Code, transcripts, the Default environment); one person on their own plan sharing transcripts; and one person who wants the instance's tools and the skills but no transcripts, through a connector added by hand beside `jeeves-skills` alone.
 */
import { CopyButton } from '@/components/CopyButton';
import {
  CLAUDE_BUNDLED_CONNECTORS_DOCS,
  CLAUDE_CONNECTOR_DOCS,
  CLAUDE_ORG_PLUGINS_DOCS,
} from '@/lib/claudeDashboard';
import { CLAUDE_SUBSECTIONS, MCP_SECTIONS } from '@/lib/mcpSections';

interface ClaudeSetupProps {
  /** The instance's plugin name. */
  plugin: string;
  /** `jeeves-skills`'s name. */
  skills: string;
  /** The instance's public host. */
  host: string;
  /** The instance's `/mcp` address. */
  mcpUrl: string;
}

/** A link to the page's cloud environments. */
const CLOUD = (
  <a href={`#${CLAUDE_SUBSECTIONS.cloud.slug}`}>
    {CLAUDE_SUBSECTIONS.cloud.text}
  </a>
);

/** A link to the page's MCP key. */
const KEY = <a href={`#${MCP_SECTIONS.key.slug}`}>{MCP_SECTIONS.key.text}</a>;

/** A link that opens in a new tab. */
function External({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

/** The heading of one reader's setup. */
function SetupHeading({
  reader,
}: {
  reader: 'owner' | 'member' | 'withTranscripts' | 'withoutTranscripts';
}) {
  const { slug, text } = CLAUDE_SUBSECTIONS[reader];
  return <h4 id={slug}>{text}</h4>;
}

/** Turning transcript sharing on in Claude Code, shared by two setups. */
function LocalTranscripts({ plugin }: { plugin: string }) {
  return (
    <>
      <strong>Transcripts</strong> (off until you turn them on): in Claude Code,{' '}
      <code>/plugin</code>, <strong>Installed</strong>, <code>{plugin}</code>,{' '}
      <strong>Configure options</strong> (or{' '}
      <code>claude plugin configure {plugin}@synced</code> from your shell for a
      synced copy). Set <code>share_transcripts</code> on,{' '}
      <code>transcript_projects</code> to the project folders whose sessions may
      be sent, and <code>mcp_key</code> to your MCP key ({KEY}, below). Cloud
      sessions take these from the environment instead ({CLOUD}).
    </>
  );
}

/** The Team or Enterprise Owner. */
function Owner({ plugin, skills }: ClaudeSetupProps) {
  return (
    <>
      <SetupHeading reader="owner" />
      <ol data-testid="claude-setup-owner">
        <li>
          <strong>Upload both zips</strong> once for everyone: Organization
          settings, <strong>Plugins &amp; skills</strong>, <strong>Add</strong>,{' '}
          <strong>Upload a plugin</strong>; put the second in the same
          marketplace (<strong>Add to an existing marketplace</strong>). See{' '}
          <External href={CLAUDE_ORG_PLUGINS_DOCS}>
            managing your organization&apos;s plugins
          </External>
          .
        </li>
        <li>
          <strong>Choose how members get each one</strong> (
          <strong>Inventory</strong>, the plugin&apos;s menu,{' '}
          <strong>Default access</strong>): <strong>Required</strong> (every
          member has it and can&apos;t turn it off),{' '}
          <strong>Installed by default</strong> (every member has it and can
          turn it off) or <strong>Available to install</strong> (members add it
          themselves). Required and installed-by-default plugins also reach
          members&apos; Claude Code. Give <code>{plugin}</code> and{' '}
          <code>{skills}</code> the same access.
        </li>
        <li>
          <strong>Add the connector for the organisation.</strong> On a team, a
          plugin&apos;s connector always belongs to the organisation, never to
          one member, whoever installed the plugin, and only an Owner can add
          it. Open <code>{plugin}</code> in <strong>Customize</strong>,{' '}
          <strong>Plugins</strong>, and add its connector under{' '}
          <strong>Connectors</strong> where it shows <strong>Not added</strong>{' '}
          (
          <External href={CLAUDE_BUNDLED_CONNECTORS_DOCS}>
            a plugin&apos;s connectors
          </External>
          ). Don&apos;t add a separate custom connector to the instance as well:
          members would get the instance twice. Adding it signs no one in: each
          member, you included, connects it with their own sign-in.
        </li>
        <li>
          <strong>Cloud environments:</strong> each member&apos;s Default
          environment is their own, so each member sets it up. Set up the shared
          environments you create (Organization settings,{' '}
          <strong>Cloud environments</strong>) as {CLOUD} describes. If you set
          an organisation default environment (Organization settings,{' '}
          <strong>Claude Code</strong>), members&apos; sessions start there
          until they pick their own, and if you turn personal environments off,
          they run only on shared ones: set those up. A shared
          environment&apos;s network secret is one insider&apos;s MCP key, and
          every member&apos;s session can download what that insider may read.
          Use an insider whose scopes cover only what every member may read, and
          replace the key when that insider leaves or rotates it.
        </li>
        <li>
          <strong>Updates:</strong> when this page shows a new version, upload
          the new zip under the same plugin name; members get it by themselves.
        </li>
        <li>
          Then follow the member&apos;s steps below for yourself, and point your
          members at them.
        </li>
      </ol>
    </>
  );
}

/** A member of a Team or Enterprise organisation. */
function Member({ plugin, skills, host }: ClaudeSetupProps) {
  return (
    <>
      <SetupHeading reader="member" />
      <ol data-testid="claude-setup-member">
        <li>
          <strong>Get both plugins</strong> in <strong>Customize</strong>,{' '}
          <strong>Plugins</strong>. If your Owner made them required or
          installed by default, you have them; if available, select each and{' '}
          <strong>Add</strong>. If your organisation offers neither, upload both
          zips yourself (<strong>Add</strong>, <strong>Upload plugin</strong>):
          that installs them for you alone, but the connector still has to be
          added by an Owner for the whole organisation, so ask one (the
          Owner&apos;s step 3).
        </li>
        <li>
          <strong>Sign in to the connector.</strong> Having the plugin is not
          enough. In <strong>Customize</strong>, <strong>Connectors</strong>,
          find <code>{plugin}</code>, the custom connector at{' '}
          <code>{host}</code>, select <strong>Connect</strong>, sign in to this
          instance and choose what Claude may do (<code>read</code>,{' '}
          <code>write</code> or <code>destructive</code>).
        </li>
        <li>
          <strong>Claude Code</strong> on your computer: signed in with your
          team account, the plugins arrive as <code>{plugin}@synced</code> and{' '}
          <code>{skills}@synced</code> (run <code>/reload-plugins</code>);
          otherwise install them from the marketplace (below). Then sign in with{' '}
          <code>/mcp</code>, a sign-in of its own.
        </li>
        <li>
          <LocalTranscripts plugin={plugin} />
        </li>
        <li>
          <strong>Cloud sessions:</strong> set up your Default environment, and
          your own environments, as {CLOUD} describes. Your Default is yours
          even on a team, unless your Owner turned personal environments off.
        </li>
      </ol>
    </>
  );
}

/** One person on their own plan, sharing transcripts. */
function WithTranscripts({ plugin, host }: ClaudeSetupProps) {
  return (
    <>
      <SetupHeading reader="withTranscripts" />
      <p>
        Transcripts come from Claude Code, which the Free plan doesn&apos;t
        include: on Free, upload both zips for chat and Cowork (steps 1 and 2),
        or use the setup without transcripts below.
      </p>
      <ol data-testid="claude-setup-individual">
        <li>
          <strong>Upload both zips</strong> in <strong>Customize</strong>,{' '}
          <strong>Plugins</strong>, <strong>Add</strong>,{' '}
          <strong>Upload plugin</strong>. They reach chat, Cowork, cloud
          sessions and your Claude Code.
        </li>
        <li>
          <strong>Sign in to the connector</strong> the plugin brings: when
          Claude asks, or in <code>{plugin}</code>&apos;s{' '}
          <strong>Connectors</strong> (or <strong>Customize</strong>,{' '}
          <strong>Connectors</strong>, <code>{plugin}</code> at{' '}
          <code>{host}</code>), <strong>Connect</strong>.
        </li>
        <li>
          <strong>Claude Code</strong>: the uploads arrive as{' '}
          <code>@synced</code> copies; sign in with <code>/mcp</code>.
        </li>
        <li>
          <LocalTranscripts plugin={plugin} />
        </li>
        <li>
          <strong>Cloud sessions:</strong> set up your Default environment and
          each environment your projects use, with the transcript settings, as{' '}
          {CLOUD} describes.
        </li>
      </ol>
    </>
  );
}

/** One person who wants the tools and skills but no transcripts. */
function WithoutTranscripts({ plugin, skills, mcpUrl }: ClaudeSetupProps) {
  return (
    <>
      <SetupHeading reader="withoutTranscripts" />
      <p>
        For when none of your sessions should reach this corpus: for example,
        working on a team&apos;s instance from your personal Claude account,
        which keeps your personal transcripts out of the team&apos;s corpus
        while giving you every skill.
      </p>
      <ol data-testid="claude-setup-connector">
        <li>
          <strong>Add the connector by hand:</strong> <strong>Customize</strong>
          , <strong>Connectors</strong>, <strong>Add</strong>,{' '}
          <strong>Add custom connector</strong>, at this address, then{' '}
          <strong>Connect</strong> and sign in to this instance (
          <External href={CLAUDE_CONNECTOR_DOCS}>adding a connector</External>
          ). The Free plan allows one custom connector.
          <span className="not-prose flex items-center gap-2 my-2">
            <code className="break-all" data-testid="claude-mcp-url">
              {mcpUrl}
            </code>
            <CopyButton text={mcpUrl} label="Copy MCP address" />
          </span>
        </li>
        <li>
          <strong>
            Upload <code>{skills}</code> only
          </strong>{' '}
          (<strong>Plugins</strong>, <strong>Add</strong>,{' '}
          <strong>Upload plugin</strong>). Leave <code>{plugin}</code> out:
          beside the connector it would give Claude the instance twice.
        </li>
        <li>
          <strong>Claude Code</strong>: the connector and <code>{skills}</code>{' '}
          arrive from your account (sign the connector in under{' '}
          <code>/mcp</code> if asked); from the marketplace, install{' '}
          <code>{skills}</code> alone.
        </li>
        <li>
          <strong>What you go without:</strong> <code>{plugin}</code>&apos;s
          hooks (the corpus note at each session&apos;s start, the question
          before a delete, move or rename, update notices), its researcher
          agent, and transcripts, which only those hooks send.
        </li>
        <li>
          <strong>Cloud sessions:</strong> <code>{skills}</code> and its PR
          review hooks work in the sessions you start without any setup. For
          sessions that another session starts, set up your Default and other
          environments as {CLOUD} describes, but tell Claude, when you ask it to
          run <code>jeeves-cloud-setup</code>, that you use the instance through
          a connector without its plugin: it then drafts the{' '}
          <code>{skills}</code> install only, with no transcript settings.
        </li>
      </ol>
    </>
  );
}

export function ClaudeSetup(props: ClaudeSetupProps) {
  return (
    <>
      <h3 id={CLAUDE_SUBSECTIONS.setup.slug}>
        {CLAUDE_SUBSECTIONS.setup.text}
      </h3>
      <p>
        Find your case below. Each is complete on its own. <q>Both zips</q> are
        those of <code>{props.plugin}</code> and <code>{props.skills}</code>.
      </p>
      <Owner {...props} />
      <Member {...props} />
      <WithTranscripts {...props} />
      <WithoutTranscripts {...props} />
    </>
  );
}
