/**
 * The Connect page's **This instance** card (spec 3.20 Design 6): this server's name, version, health and uptime, from the public `status` reply; for insiders with no scopes, a link to every part's health.
 */
import { Link } from 'react-router-dom';

import { ErrorBanner } from '@/components/ErrorBanner';
import {
  CardPart,
  DashboardCard,
  LINK_CLASS,
} from '@/components/mcp/DashboardCard';
import { StatusPill } from '@/components/runner/StatusPill';
import { useLoaded } from '@/hooks/useLoaded';
import { useAuthStatus } from '@/lib/AuthStatusContext';
import { client } from '@/lib/server';
import { uptimeText } from '@/lib/uptime';

/** The status call (stable, for the hook). */
const loadStatus = () => client.status();

export function InstanceCard() {
  const { isAdmin } = useAuthStatus();
  const { value: status, loadError } = useLoaded(
    loadStatus,
    "Could not load this instance's status.",
  );
  return (
    <DashboardCard
      title="This instance"
      level={3}
      aside={
        isAdmin && (
          <Link to="/system" className={LINK_CLASS}>
            System status
          </Link>
        )
      }
    >
      {loadError && (
        <CardPart>
          <div data-testid="instance-load-error">
            <ErrorBanner>{loadError}</ErrorBanner>
          </div>
        </CardPart>
      )}
      {status && (
        <CardPart>
          <div className="space-y-1" data-testid="instance-status">
            <div className="flex items-center gap-3">
              <span className="font-medium">{status.name}</span>
              <span className="text-xs text-muted-foreground">
                {status.version}
              </span>
              <span className="ml-auto">
                <StatusPill
                  status={status.status === 'healthy' ? 'up' : 'degraded'}
                  label={status.status}
                />
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Up {uptimeText(status.uptime)}
            </p>
          </div>
        </CardPart>
      )}
    </DashboardCard>
  );
}
