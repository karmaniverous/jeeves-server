/**
 * The MCP page's Connected apps card (spec 3.19 §8.2; Decisions 128, 141, 144, 163): the apps the insider connected by OAuth (claude.ai, ChatGPT, key-less Claude Code), each with the host its `client_id` names, its level in plain words and its dates, and **Disconnect** behind a confirmation. Empty where nothing is connected, or where this server's authorization server is off.
 */
import { Unplug } from 'lucide-react';
import { useState } from 'react';

import type { GrantSummary } from '@karmaniverous/jeeves-server-core';

import { ActionDialog } from '@/components/ActionDialog';
import { AlertDialogDescription } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { useGrants } from '@/hooks/useGrants';
import { clientHostOf, levelAllows } from '@/lib/connectedApps';
import { MCP_SECTIONS } from '@/lib/mcpSections';

/** What disconnecting an app does. */
export const DISCONNECT_DESCRIPTION =
  'The app loses access at once and must be connected again, with your consent, to use this server. Your MCP key, your sessions and your other apps are not affected.';

const when = (iso: string) => new Date(iso).toLocaleString();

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
  const host = clientHostOf(grant.clientId);
  return (
    <li data-testid="connected-app">
      <strong>{grant.clientName}</strong>{' '}
      {host ? (
        <>
          (from <code>{host}</code>)
        </>
      ) : (
        '(configured on this server)'
      )}
      : <em>{grant.permission}</em>, may {levelAllows(grant.permission)}.
      <br />
      <span className="text-xs text-muted-foreground">
        Connected {when(grant.createdAt)}; last refreshed{' '}
        {when(grant.lastRefreshedAt)}; expires {when(grant.expiresAt)} unless it
        refreshes.
      </span>{' '}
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
  const [confirming, setConfirming] = useState<GrantSummary | null>(null);
  // Only a revocation tried in this opening of the dialog shows its error.
  const [tried, setTried] = useState(false);

  const openConfirm = (grant: GrantSummary | null) => {
    if (!grant && busy) return;
    setConfirming(grant);
    setTried(false);
  };

  const disconnect = async () => {
    if (!confirming) return;
    setTried(true);
    if (await revoke(confirming.id)) setConfirming(null);
  };

  return (
    <section id={MCP_SECTIONS.apps.slug}>
      <h2>{MCP_SECTIONS.apps.text}</h2>
      {loadError && (
        <p role="alert" className="text-red-500">
          {loadError}
        </p>
      )}
      {grants?.length === 0 && (
        <p data-testid="no-connected-apps">
          No apps are connected. Apps you connect by OAuth (above) are listed
          here, and you can disconnect any of them.
        </p>
      )}
      {grants && grants.length > 0 && (
        <ul data-testid="connected-apps">
          {grants.map((g) => (
            <AppRow
              key={g.id}
              grant={g}
              busy={busy}
              onDisconnect={() => {
                openConfirm(g);
              }}
            />
          ))}
        </ul>
      )}
      <ActionDialog
        open={confirming !== null}
        onOpenChange={(open) => {
          if (!open) openConfirm(null);
        }}
        title={`Disconnect ${confirming?.clientName ?? 'this app'}?`}
        error={tried ? revokeError : null}
        cancelDisabled={busy}
        actions={
          <Button disabled={busy} onClick={() => void disconnect()}>
            Disconnect
          </Button>
        }
      >
        <AlertDialogDescription>
          {DISCONNECT_DESCRIPTION}
        </AlertDialogDescription>
      </ActionDialog>
    </section>
  );
}
