/**
 * System status: the health of every part of the Jeeves instance, checked
 * again every 30 s (Decision 76, #325). Admins only: the server refuses
 * anyone else, and the page says so.
 */

import { RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { Header } from '@/components/layout/Header';
import { Button } from '@/components/ui/button';
import { useAuthStatus } from '@/lib/AuthStatusContext';
import { useDocumentTitle } from '@/lib/documentTitle';
import { server } from '@/lib/server';
import { errorMessage } from '@/lib/serverErrors';
import {
  COMPONENT_LABELS,
  overallState,
  STATE_STYLES,
  SYSTEM_STATUS_REFRESH_MS,
  type SystemStatus as SystemStatusReply,
} from '@/lib/systemStatus';
import { useTheme } from '@/lib/theme';
import { computeKeyAge } from '@/lib/utils';

const breadcrumbs = [{ label: 'System status', path: 'system' }];

export function SystemStatus() {
  useDocumentTitle(null);
  const [theme, toggleTheme] = useTheme();
  const { isInsider, isAdmin, searchEnabled, keyCreatedAt, rotateKey } =
    useAuthStatus();
  const keyAge = useMemo(() => computeKeyAge(keyCreatedAt), [keyCreatedAt]);
  const [status, setStatus] = useState<SystemStatusReply | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Sets no state before its first await (it runs from an effect); the
  // button marks it loading.
  const check = useCallback(async () => {
    try {
      setStatus(await server.systemStatus());
      setError(null);
    } catch (e) {
      setError(errorMessage(e, 'Could not check the system'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAdmin) return;
    queueMicrotask(() => {
      void check();
    });
    const timer = setInterval(() => void check(), SYSTEM_STATUS_REFRESH_MS);
    return () => {
      clearInterval(timer);
    };
  }, [isAdmin, check]);

  const overall = status ? STATE_STYLES[overallState(status.components)] : null;

  return (
    <div
      className={`h-screen overflow-hidden ${theme === 'dark' ? 'dark' : ''}`}
    >
      <div className="h-full flex flex-col bg-background text-foreground">
        <Header
          breadcrumbs={breadcrumbs}
          isInsider={isInsider}
          searchEnabled={searchEnabled}
          theme={theme}
          onToggleTheme={toggleTheme}
          keyAge={keyAge}
          onRotateKey={rotateKey}
        />
        <main className="flex-1 overflow-auto p-4 md:p-6 space-y-4 max-w-4xl w-full mx-auto">
          {!isAdmin ? (
            <p className="text-sm text-muted-foreground">
              System status is for insiders with no scopes configured.
            </p>
          ) : (
            <>
              <div className="flex items-center gap-3">
                <h1 className="text-lg font-semibold">System status</h1>
                {overall && (
                  <span
                    className={`px-2 py-0.5 rounded text-xs font-medium ${overall.className}`}
                  >
                    {overall.label}
                  </span>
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
                  onClick={() => {
                    setLoading(true);
                    void check();
                  }}
                >
                  <RefreshCw
                    className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}
                  />
                </Button>
              </div>
              {error && (
                <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 px-4 py-3 rounded-lg text-sm">
                  {error}
                </div>
              )}
              {status && (
                <ul className="bg-card border border-border rounded-lg divide-y divide-border">
                  {status.components.map((c) => {
                    const style = STATE_STYLES[c.state];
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
                          <span
                            className={`ml-auto px-2 py-0.5 rounded text-xs font-medium ${style.className}`}
                          >
                            {style.label}
                          </span>
                        </div>
                        {c.problems.map((problem) => (
                          <p
                            key={problem}
                            className="text-sm text-muted-foreground"
                          >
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
      </div>
    </div>
  );
}
