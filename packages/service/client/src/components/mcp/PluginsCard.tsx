/**
 * The Connect page's **Plugins** card (spec 3.20 Design 6; spec 3.22 Designs 5 and 6; Claude plugin spec Decisions 25, 58, 60): each plugin the reader can have, with its version and its zip (`jeeves-admin` among them for those the server offers it), what each contains on request, and the last generation error of either build.
 */
import type { ReactNode } from 'react';

import { DownloadLink } from '@/components/DownloadLink';
import { ErrorBanner } from '@/components/ErrorBanner';
import { Loading } from '@/components/Loading';
import {
  CardPart,
  DashboardCard,
  Expander,
} from '@/components/mcp/DashboardCard';
import type { ClaudeDashboard } from '@/lib/claudeDashboard';
import { adminErrorHeadline, errorHeadline } from '@/lib/claudeDashboard';

/** One plugin as the card lists it. */
interface PluginRow {
  name: string;
  version: string;
  /** Its zip. */
  url: string;
  /** Whom it is for, in a line. */
  use: string;
  /** What it contains. */
  contents: ReactNode;
}

/** The plugins the server offers this reader. */
function pluginRows({ served, admin }: ClaudeDashboard): PluginRow[] {
  const rows: PluginRow[] = [];
  if (served)
    rows.push(
      {
        ...served.plugin,
        url: served.pluginUrl,
        use: 'This instance. One for each Jeeves instance you use.',
        contents:
          'the connector (this instance’s MCP tools, signed in as you); hooks that tell Claude what the corpus holds, ask you before a delete, move or rename, and save your conversations here if you agree; and the read-only researcher agent.',
      },
      {
        ...served.skills,
        url: served.skillsUrl,
        use: 'Skills for all of them. Install it once, from any.',
        contents: (
          <>
            skills for working in the corpus, <code>jeeves-status</code>,{' '}
            <code>jeeves-record</code>, <code>jeeves-cloud-setup</code>, and
            engineering and spec practice; and hooks that hold pull requests to
            the PR review skill.
          </>
        ),
      },
    );
  if (admin?.served)
    rows.push({
      name: admin.served.name,
      version: admin.served.version,
      url: admin.served.pluginUrl,
      use: 'For running instances. Your own account only, never your organisation.',
      contents: `jeeves-tools ${admin.served.tools.version}, the command-line tool that creates, checks and manages Jeeves instances, and the skills that use it. It gives you no access to any AWS account.`,
    });
  return rows;
}

/** One plugin and its download. */
function Plugin({ name, version, url, use }: PluginRow) {
  return (
    <li className="px-4 py-3 flex items-center gap-3">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-x-3">
          <span className="font-medium break-all">{name}</span>
          <span className="text-xs text-muted-foreground break-all">
            {version}
          </span>
        </div>
        <p className="text-muted-foreground">{use}</p>
      </div>
      <span className="ml-auto">
        <DownloadLink href={url} label={`Download ${name}`} />
      </span>
    </li>
  );
}

/** A generation error: its headline, the operator's message where it is told, and when. */
function BuildError({
  headline,
  message,
  at,
  testId,
}: {
  headline: string;
  message: string | null;
  at: string;
  testId: string;
}) {
  return (
    <CardPart>
      <div data-testid={testId}>
        <ErrorBanner>
          {headline}
          {message && ` ${message}`} ({new Date(at).toLocaleString()})
        </ErrorBanner>
      </div>
    </CardPart>
  );
}

interface PluginsCardProps {
  /** The dashboard reply, once loaded. */
  dashboard: ClaudeDashboard | null;
  /** Why it couldn't be loaded. */
  loadError: string | null;
}

export function PluginsCard({ dashboard, loadError }: PluginsCardProps) {
  const rows = dashboard ? pluginRows(dashboard) : [];
  const error = dashboard?.error;
  const adminError = dashboard?.admin?.error;
  return (
    <DashboardCard title="Plugins">
      {!dashboard && !loadError && (
        <CardPart>
          <Loading />
        </CardPart>
      )}
      {loadError && (
        <CardPart>
          <div data-testid="claude-load-error">
            <ErrorBanner>{loadError}</ErrorBanner>
          </div>
        </CardPart>
      )}
      {dashboard && !dashboard.served && (
        <CardPart>
          <p data-testid="claude-none">
            This instance serves no Claude plugin yet.
          </p>
        </CardPart>
      )}
      {error && (
        <BuildError
          testId="claude-error"
          headline={errorHeadline(error.code, Boolean(dashboard.served))}
          {...error}
        />
      )}
      {adminError && (
        <BuildError
          testId="admin-error"
          headline={adminErrorHeadline(Boolean(dashboard.admin?.served))}
          {...adminError}
        />
      )}
      {rows.length > 0 && (
        <>
          <ul className="divide-y divide-border" data-testid="claude-downloads">
            {rows.map((row) => (
              <Plugin key={row.name} {...row} />
            ))}
          </ul>
          <CardPart>
            <p className="text-muted-foreground">
              Upload each .zip as it is, in claude.ai under Customize, Plugins.
              To update, upload the new one in place of the old.
            </p>
            <Expander label="What each plugin contains">
              <ul
                className="list-disc space-y-1 pl-5"
                data-testid="claude-contents"
              >
                {rows.map(({ name, contents }) => (
                  <li key={name}>
                    <strong>{name}:</strong> {contents}
                  </li>
                ))}
              </ul>
            </Expander>
          </CardPart>
        </>
      )}
    </DashboardCard>
  );
}
