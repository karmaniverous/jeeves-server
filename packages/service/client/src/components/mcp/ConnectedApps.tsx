/**
 * The Connect page's **Connected apps** card (spec 3.19 §8.2; Decisions 128, 141, 144, 163): the apps the insider connected by OAuth (claude.ai, ChatGPT, key-less Claude Code), each with the host its `client_id` names, its level in plain words and its dates, and **Disconnect** behind a confirmation. Empty where nothing is connected, or where this server's authorization server is off.
 */
import type { GrantSummary } from '@karmaniverous/jeeves-server-core';
import { Unplug } from 'lucide-react';

import { ActionDialog } from '@/components/ActionDialog';
import { Loading } from '@/components/Loading';
import {
  CardError,
  CardPart,
  DashboardCard,
} from '@/components/mcp/DashboardCard';
import { AlertDialogDescription } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { useGrants } from '@/hooks/useGrants';
import { clientHostOf, levelAllows } from '@/lib/connectedApps';

/** What disconnecting an app does. */
export const DISCONNECT_DESCRIPTION =
  'The app loses access at once and must be connected again, with your consent, to use this server. Your MCP key, your sessions and your other apps are not affected.';

const day = (iso: string) => new Date(iso).toLocaleDateString();

/** One connected app. */
function AppRow({
  grant,
  busy,
  onDisconnect,
}: {
  grant: GrantSummary;
  busy: boolean;
  onDisconnect: () => void;
}) {
  return (
    <li data-testid="connected-app" className="px-4 py-3 space-y-1">
      <div className="flex flex-wrap items-center gap-x-3">
        <span className="font-medium">{grant.clientName}</span>{' '}
        <span className="text-xs text-muted-foreground break-all">
          {clientHostOf(grant.clientId) ?? 'configured on this server'}
        </span>
      </div>
      <p>
        May {levelAllows(grant.permission)} (<code>{grant.permission}</code>)
      </p>
      <p className="text-xs text-muted-foreground">
        Connected {day(grant.createdAt)}, refreshed {day(grant.lastRefreshedAt)}
        , expires {day(grant.expiresAt)} unless it refreshes
      </p>
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={onDisconnect}
        aria-label={`Disconnect ${grant.clientName}`}
      >
        <Unplug className="h-4 w-4" />
        <span className="ml-1">Disconnect</span>
      </Button>
    </li>
  );
}

export function ConnectedApps() {
  const { grants, loadError, revokeError, busy, revoke } = useGrants();
  const dialog = useConfirmDialog<GrantSummary>(busy);
  const confirming = dialog.target;

  return (
    <DashboardCard title="Connected apps" level={3}>
      {loadError && <CardError>{loadError}</CardError>}
      {!grants && !loadError && (
        <CardPart>
          <Loading />
        </CardPart>
      )}
      {grants?.length === 0 && (
        <CardPart>
          <p data-testid="no-connected-apps">
            No apps are connected. An app, Claude included, appears here once
            you sign in from it.
          </p>
        </CardPart>
      )}
      {grants && grants.length > 0 && (
        <ul className="divide-y divide-border" data-testid="connected-apps">
          {grants.map((g) => (
            <AppRow
              key={g.id}
              grant={g}
              busy={busy}
              onDisconnect={() => {
                dialog.open(g);
              }}
            />
          ))}
        </ul>
      )}
      <ActionDialog
        open={confirming !== null}
        onOpenChange={dialog.onOpenChange}
        title={confirming && `Disconnect ${confirming.clientName}?`}
        error={dialog.tried ? revokeError : null}
        cancelDisabled={busy}
        actions={
          confirming && (
            <Button
              disabled={busy}
              onClick={() => void dialog.confirm(() => revoke(confirming.id))}
            >
              Disconnect
            </Button>
          )
        }
      >
        <AlertDialogDescription>
          {DISCONNECT_DESCRIPTION}
        </AlertDialogDescription>
      </ActionDialog>
    </DashboardCard>
  );
}
