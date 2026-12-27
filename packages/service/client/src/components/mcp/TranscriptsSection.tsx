/**
 * The Connect page's **Your transcripts** section (spec 3.20 Design 6; Decisions 172, 180; spec 3.23 Design 5): whether their Claude conversations are saved here, which they can change; when the caller's last Claude transcript arrived (and whether filing it failed), and a link to their folder under `claude.transcriptRoot`.
 */
import { Link } from 'react-router-dom';

import { SharingSettings } from '@/components/mcp/SharingSettings';
import { browseLink, type ClaudeDashboard } from '@/lib/claudeDashboard';
import { MCP_SECTIONS } from '@/lib/mcpSections';

interface TranscriptsSectionProps {
  /** The caller's transcript facts, once loaded. */
  transcripts: ClaudeDashboard['transcripts'] | null;
  /** Their settings for them: null when they can't be read, undefined until loaded. */
  sharing: ClaudeDashboard['transcriptSharing'] | undefined;
}

export function TranscriptsSection({
  transcripts,
  sharing,
}: TranscriptsSectionProps) {
  return (
    <section id={MCP_SECTIONS.transcripts.slug}>
      <h2>{MCP_SECTIONS.transcripts.text}</h2>
      <p>
        The Claude plugin can save your conversations with Claude here, in your
        own transcript folder. Only what you and Claude say is sent, not what
        Claude&apos;s tools read or do. Whoever may read that folder on this
        instance can read them. You can also tell Claude: &ldquo;don&apos;t save
        this conversation&rdquo; or &ldquo;always save my conversations&rdquo;.
      </p>
      {sharing && (
        <SharingSettings
          loaded={sharing}
          folder={transcripts?.folder ?? null}
        />
      )}
      {sharing === null && (
        <p role="alert" className="text-red-500">
          Your settings can&apos;t be read, and no transcript is taken until the
          operator repairs the file that holds them.
        </p>
      )}
      {transcripts && (
        <p data-testid="transcripts-last">
          {transcripts.lastAt ? (
            <>
              Your last transcript arrived{' '}
              {new Date(transcripts.lastAt).toLocaleString()}
              {transcripts.lastFailed
                ? ', but filing it failed: tell the operator.'
                : '.'}
            </>
          ) : (
            'No transcript of yours has arrived yet.'
          )}{' '}
          {transcripts.folder && (
            <Link
              to={browseLink(transcripts.folder)}
              data-testid="transcripts-folder"
            >
              Open your transcripts
            </Link>
          )}
        </p>
      )}
    </section>
  );
}
