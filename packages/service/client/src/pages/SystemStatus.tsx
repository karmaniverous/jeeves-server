/**
 * System status: the health of every part of the Jeeves instance, checked
 * again every 30 s (Decision 76, #325). Admins only: the server refuses
 * anyone else, and the page says so.
 */

import { RefreshCw } from 'lucide-react';

import { ErrorBanner } from '@/components/ErrorBanner';
import { StandalonePage } from '@/components/layout/StandalonePage';
import { StatusPill } from '@/components/runner/StatusPill';
import { Button } from '@/components/ui/button';
import { useSystemStatus } from '@/hooks/useSystemStatus';
import { useAuthStatus } from '@/lib/AuthStatusContext';
import { useDocumentTitle } from '@/lib/documentTitle';
import {
  COMPONENT_LABELS,
  overallState,
  STATE_LABELS,
} from '@/lib/systemStatus';

const breadcrumbs = [{ label: 'System status', path: 'system' }];

export function SystemStatus() {
  useDocumentTitle(null);
  const { isAdmin, loaded } = useAuthStatus();
  const { status, error, loading, checkNow } = useSystemStatus(isAdmin);

  const overall = status ? overallState(status.components) : null;

  return (
    <StandalonePage breadcrumbs={breadcrumbs}>
      <main className="flex-1 overflow-auto p-4 md:p-6 space-y-4 max-w-4xl w-full mx-auto">
        {!loaded ? null : !isAdmin ? (
          <p className="text-sm text-muted-foreground">
            System status is for insiders with no scopes configured.
          </p>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <h1 className="text-lg font-semibold">System status</h1>
              {overall && (
                <StatusPill status={overall} label={STATE_LABELS[overall]} />
              )}
              <span className="text-xs text-muted-foreground ml-auto">
                {status &&
                  `Checked ${new Date(status.checkedAt).toLocaleTimeString()}`}
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                title="Check now"
                disabled={loading}
                onClick={checkNow}
              >
                <RefreshCw
                  className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}
                />
              </Button>
            </div>
            {error && <ErrorBanner>{error}</ErrorBanner>}
            {status && (
              <ul className="bg-card border border-border rounded-lg divide-y divide-border">
                {status.components.map((c) => {
                  return (
                    <li key={c.name} className="px-4 py-3 space-y-1">
                      <div className="flex items-center gap-3">
                        <span className="font-medium">
                          {COMPONENT_LABELS[c.name]}
                        </span>
                        {c.version && (
                          <span className="text-xs text-muted-foreground">
                            {c.version}
                          </span>
                        )}
                        <span className="ml-auto">
                          <StatusPill
                            status={c.state}
                            label={STATE_LABELS[c.state]}
                          />
                        </span>
                      </div>
                      {c.problems.map((problem, i) => (
                        <p key={i} className="text-sm text-muted-foreground">
                          {problem}
                        </p>
                      ))}
                      {c.failingSince && (
                        <p className="text-xs text-muted-foreground">
                          Failing since{' '}
                          {new Date(c.failingSince).toLocaleString()}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </main>
    </StandalonePage>
  );
}
