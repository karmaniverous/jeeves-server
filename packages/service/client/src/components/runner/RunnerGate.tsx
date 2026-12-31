/**
 * The Runner pages, for someone who may read them (`/runner`, server spec 3.24, Design 1): anyone else gets a line that says so instead of pages whose every request is refused.
 *
 * @packageDocumentation
 */

import { Outlet } from 'react-router-dom';

import { ErrorBanner } from '@/components/ErrorBanner';
import { StandalonePage } from '@/components/layout/StandalonePage';
import { Loading } from '@/components/Loading';
import { useAuthStatus } from '@/lib/AuthStatusContext';

/** The route around the Runner pages. */
export function RunnerGate() {
  const { loaded, runnerLevel } = useAuthStatus();
  if (runnerLevel !== null) return <Outlet />;
  return (
    <StandalonePage breadcrumbs={[{ label: 'Runner', path: 'runner' }]}>
      <div className="max-w-6xl mx-auto w-full px-4 pt-4">
        {loaded ? (
          <ErrorBanner>You don&apos;t have access to the Runner.</ErrorBanner>
        ) : (
          <Loading className="justify-center" />
        )}
      </div>
    </StandalonePage>
  );
}
