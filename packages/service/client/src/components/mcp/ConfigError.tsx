/**
 * The Connect page's warning to an insider with no scopes (3.22 Design 9, issue #402): the server's config file, as it is now, can't be loaded, why, and that the server runs on its earlier settings and wouldn't start again. The server tells such an insider only.
 */
import { ErrorBanner } from '@/components/ErrorBanner';
import type { ClaudeDashboard } from '@/lib/claudeDashboard';

interface ConfigErrorProps {
  /** What is wrong; undefined when nothing is or the reader isn't told. */
  error: ClaudeDashboard['configError'];
}

export function ConfigError({ error }: ConfigErrorProps) {
  if (!error) return null;
  return (
    <aside aria-label="Config file not loaded" data-testid="config-error">
      <ErrorBanner silent>
        <p>
          This server&apos;s config file can&apos;t be loaded. The server keeps
          running on its earlier settings, but it won&apos;t start again until
          the file is repaired, and keys can&apos;t be rotated meanwhile.
        </p>
        <pre className="mt-2 whitespace-pre-wrap break-words font-mono text-xs">
          {error.message}
        </pre>
        <p className="mt-2">
          Found{' '}
          <time dateTime={error.at}>{new Date(error.at).toLocaleString()}</time>
          .
        </p>
      </ErrorBanner>
    </aside>
  );
}
