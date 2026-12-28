/**
 * The Connect page's **This instance** card (spec 3.20 Design 6): this server's name, version, health and uptime, from the public `status` reply; for insiders with no scopes, a link to every part's health.
 */
import { Link } from 'react-router-dom';

import { Loading } from '@/components/Loading';
import {
  CardError,
  CardPart,
  DashboardCard,
  LINK_CLASS,
} from '@/components/mcp/DashboardCard';
import { StatusPill } from '@/components/runner/StatusPill';
import { useLoaded } from '@/hooks/useLoaded';
import { useAuthStatus } from '@/lib/AuthStatusContext';
import { client } from '@/lib/server';
import { type ComponentState, STATE_LABELS } from '@/lib/systemStatus';
import { uptimeText } from '@/lib/uptime';

/** The status call (stable, for the hook). */
const loadStatus = () => client.status();

/** The server's own word for its health, as System status puts it; any other means it is down. */
const STATES: Partial<Record<string, ComponentState>> = {
  healthy: 'up',
  degraded: 'degraded',
};

export function InstanceCard() {
  const { isAdmin } = useAuthStatus();
  const { value: status, loadError } = useLoaded(
    loadStatus,
    "Could not load this instance's status.",
  );
  const state = STATES[status?.status ?? ''] ?? 'down';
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
        <CardError testId="instance-load-error">{loadError}</CardError>
      )}
      {!status && !loadError && (
        <CardPart>
          <Loading />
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
                <StatusPill status={state} label={STATE_LABELS[state]} />
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Running for {uptimeText(status.uptime)}
            </p>
          </div>
        </CardPart>
      )}
    </DashboardCard>
  );
}
