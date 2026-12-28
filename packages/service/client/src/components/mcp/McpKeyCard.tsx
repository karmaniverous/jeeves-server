/**
 * The Connect page's **Your address and key** card, for clients other than Claude (Decision 35; spec 3.20 Design 6): the `/mcp` URL (or why there is none), the key masked with reveal and copy, when it was created, and **Rotate MCP key** behind a confirmation that every connected client stops working until it gets the new key.
 */
import { Eye, EyeOff, RefreshCw } from 'lucide-react';

import { ActionDialog } from '@/components/ActionDialog';
import { CopyButton } from '@/components/CopyButton';
import { CardPart, DashboardCard } from '@/components/mcp/DashboardCard';
import { AlertDialogDescription } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { useConfirmDialog } from '@/hooks/useConfirmDialog';
import { maskKey } from '@/lib/mcpPage';

interface McpKeyCardProps {
  /** The key. */
  mcpKey: string;
  /** When it was created or last rotated (ISO). */
  createdAt: string;
  /** The `/mcp` URL, or null when the server knows no public origin. */
  url: string | null;
  /** Whether the key is shown in full. */
  revealed: boolean;
  onToggleReveal: () => void;
  /** Rotate the key; resolves `true` when it was rotated. */
  onRotate: () => Promise<boolean>;
  /** Why the last rotation failed (shown in the confirmation). */
  rotateError: string | null;
  /** A request is running. */
  busy: boolean;
}

/** What Rotate MCP key does. */
export const ROTATE_MCP_KEY_DESCRIPTION =
  'Every MCP client you connected stops working until you give it the new key. Your sessions, your share key and your share links are not affected.';

export function McpKeyCard({
  mcpKey,
  createdAt,
  url,
  revealed,
  onToggleReveal,
  onRotate,
  rotateError,
  busy,
}: McpKeyCardProps) {
  const dialog = useConfirmDialog<true>(busy);

  return (
    <DashboardCard title="Your address and key">
      <CardPart>
        <div className="space-y-1">
          <div className="text-xs text-muted-foreground">MCP address</div>
          {url ? (
            <div className="flex items-center gap-2">
              <code className="break-all" data-testid="mcp-url">
                {url}
              </code>
              <CopyButton text={url} label="Copy MCP URL" />
            </div>
          ) : (
            <p data-testid="mcp-no-url">
              This server has no public URL configured (<code>publicUrl</code>),
              so its MCP address isn&apos;t known here. Ask its operator for it;
              the settings below show a placeholder.
            </p>
          )}
        </div>
        <div className="space-y-1">
          <div className="text-xs text-muted-foreground">
            MCP key (created {new Date(createdAt).toLocaleString()})
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <code className="break-all" data-testid="mcp-key">
              {revealed ? mcpKey : maskKey(mcpKey)}
            </code>
            <Button variant="outline" size="sm" onClick={onToggleReveal}>
              {revealed ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
              <span className="ml-1">{revealed ? 'Hide' : 'Reveal'}</span>
            </Button>
            <CopyButton text={mcpKey} label="Copy MCP key" />
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => {
                dialog.open(true);
              }}
            >
              <RefreshCw className="h-4 w-4" />
              <span className="ml-1">Rotate MCP key</span>
            </Button>
          </div>
        </div>
        <p className="text-muted-foreground">
          The key is you: anyone holding it can do everything you can here.
          Claude doesn&apos;t need it.
        </p>
      </CardPart>
      <ActionDialog
        open={dialog.target !== null}
        onOpenChange={dialog.onOpenChange}
        title="Rotate your MCP key?"
        error={dialog.tried ? rotateError : null}
        cancelDisabled={busy}
        actions={
          <Button disabled={busy} onClick={() => void dialog.confirm(onRotate)}>
            Rotate MCP key
          </Button>
        }
      >
        <AlertDialogDescription>
          {ROTATE_MCP_KEY_DESCRIPTION}
        </AlertDialogDescription>
      </ActionDialog>
    </DashboardCard>
  );
}
