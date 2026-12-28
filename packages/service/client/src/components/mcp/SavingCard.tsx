/**
 * The Connect page's **Saving your conversations** card (spec 3.20 Design 6; Decisions 172, 180; spec 3.23 Design 5): whether the caller's Claude conversations are saved here, which they can change; when the last one arrived (and whether filing it failed), with a link to their folder under `claude.transcriptRoot`.
 */
import { Link } from 'react-router-dom';

import { Loading } from '@/components/Loading';
import {
  CardError,
  CardPart,
  DashboardCard,
  LINK_CLASS,
} from '@/components/mcp/DashboardCard';
import { SharingSettings } from '@/components/mcp/SharingSettings';
import { browseLink, type ClaudeDashboard } from '@/lib/claudeDashboard';

/** When the caller's last transcript arrived, and where they are. */
function LastTranscript({
  folder,
  lastAt,
  lastFailed,
}: ClaudeDashboard['transcripts']) {
  return (
    <p data-testid="transcripts-last">
      {lastAt ? (
        <>
          Last one arrived {new Date(lastAt).toLocaleString()}
          {lastFailed ? ', but filing it failed: tell the operator.' : '.'}
        </>
      ) : (
        'None of yours has arrived yet.'
      )}{' '}
      {folder && (
        <Link
          to={browseLink(folder)}
          className={LINK_CLASS}
          data-testid="transcripts-folder"
        >
          Open your transcripts
        </Link>
      )}
    </p>
  );
}

export function SavingCard({
  dashboard,
  loadError,
}: {
  /** The dashboard reply, once loaded. */
  dashboard: ClaudeDashboard | null;
  /** Why it couldn't be loaded; the plugins' card says it. */
  loadError: string | null;
}) {
  const sharing = dashboard?.transcriptSharing;
  const transcripts = dashboard?.transcripts;
  return (
    <DashboardCard title="Saving your conversations">
      {!dashboard && !loadError && (
        <CardPart>
          <Loading />
        </CardPart>
      )}
      {loadError && (
        <CardPart>
          <p data-testid="saving-load-error">
            Your setting couldn&apos;t be loaded, so it can&apos;t be changed
            here now. It still counts.
          </p>
        </CardPart>
      )}
      {sharing === null && (
        <CardError stored testId="saving-unreadable">
          Your settings can&apos;t be read, and no transcript is taken until the
          operator repairs the file that holds them.
        </CardError>
      )}
      {sharing && (
        <SharingSettings
          loaded={sharing}
          folder={transcripts?.folder ?? null}
        />
      )}
      {transcripts && (
        <CardPart>
          <LastTranscript {...transcripts} />
          <p className="text-xs text-muted-foreground">
            Only what you and Claude say is saved, not what its tools read or
            do. Whoever may read your transcript folder here can read it.
          </p>
        </CardPart>
      )}
    </DashboardCard>
  );
}
