/**
 * The Connect page's setup for Claude Code on a computer (Claude plugin spec Decisions 60, 65): when to install from this instance's marketplace, its commands in a session or in the shell, the sign-in, and where a marketplace can be added by URL.
 */
import { CodeViewer } from '@/components/CodeViewer';
import { CopyButton } from '@/components/CopyButton';
import { Steps } from '@/components/mcp/DashboardCard';
import type { ClaudeCodeWhere, ServedPlugins } from '@/lib/claudeDashboard';
import { claudeCodeInstallCommands } from '@/lib/claudeDashboard';

export function ClaudeCode({ served }: { served: ServedPlugins }) {
  const commands = (where: ClaudeCodeWhere) =>
    claudeCodeInstallCommands(
      where,
      served.marketplaceUrl,
      served.plugin.name,
      served.skills.name,
    );
  return (
    <>
      <Steps>
        <p>
          Plugins on your claude.ai account arrive by themselves. Use this
          marketplace when your account doesn&apos;t give you them, or when you
          want auto-update.
        </p>
        <p>
          Its address, which the VS Code extension asks for (
          <code>/plugins</code>, <strong>Marketplaces</strong>):
        </p>
      </Steps>
      <div className="flex items-center gap-2">
        <code className="break-all" data-testid="claude-marketplace-url">
          {served.marketplaceUrl}
        </code>
        <CopyButton text={served.marketplaceUrl} label="Copy marketplace URL" />
      </div>
      <Steps>
        <p>In a Claude Code session in your terminal:</p>
      </Steps>
      <div data-testid="claude-code-install">
        <CodeViewer
          content={commands('session')}
          fileName="commands.txt"
          copyText={commands('session')}
        />
      </div>
      <Steps>
        <p>Or from your shell, without a session:</p>
      </Steps>
      <div data-testid="claude-code-install-shell">
        <CodeViewer
          content={commands('shell')}
          fileName="install.sh"
          copyText={commands('shell')}
        />
      </div>
      <Steps>
        <ul>
          <li>
            <strong>Then sign in</strong> with <code>/mcp</code>: Claude
            Code&apos;s sign-in is its own. In the desktop app, start a new
            session afterwards.
          </li>
          <li>
            <strong>Where:</strong> a terminal, or the VS Code extension. The
            desktop app reads what you add in the terminal. claude.ai can&apos;t
            add it.
          </li>
          <li>
            <strong>Who:</strong> you, on this computer, on any plan with Claude
            Code, unless your organisation&apos;s managed settings restrict
            marketplaces. A repository can declare it in{' '}
            <code>.claude/settings.json</code>, an organisation in managed
            settings. Cloud sessions see neither.
          </li>
          <li>
            <strong>Updates:</strong> turn on auto-update for the marketplace in{' '}
            <code>/plugin</code>, <strong>Marketplaces</strong>.
          </li>
        </ul>
      </Steps>
    </>
  );
}
