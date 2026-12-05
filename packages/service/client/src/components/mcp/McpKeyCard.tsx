/**
 * The MCP page's key card (Decision 35): the `/mcp` URL (or why there is none), the key masked with reveal and copy, when it was created, and **Rotate MCP key** behind a confirmation that every connected client stops working until it gets the new key.
 */
import { Eye, EyeOff, RefreshCw } from 'lucide-react';
import { useState } from 'react';

import { CopyButton } from '@/components/mcp/CopyButton';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { maskKey } from '@/lib/mcpPage';
import { MCP_SECTIONS } from '@/lib/mcpSections';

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
  const [confirming, setConfirming] = useState(false);
  // A rotation was tried in this opening of the dialog: only then does its
  // error belong here (a reopened dialog starts clean).
  const [tried, setTried] = useState(false);

  const openConfirm = (open: boolean) => {
    // Not closed mid-rotation: its outcome (or reason) belongs in this
    // opening of the dialog.
    if (!open && busy) return;
    setConfirming(open);
    setTried(false);
  };

  const rotate = async () => {
    setTried(true);
    if (await onRotate()) setConfirming(false);
  };

  return (
    <section
      id={MCP_SECTIONS.key.slug}
      className="bg-card border border-border rounded-lg p-4 space-y-3"
    >
      <h2 className="font-semibold">{MCP_SECTIONS.key.text}</h2>
      <div className="space-y-1">
        <div className="text-xs text-muted-foreground">MCP endpoint</div>
        {url ? (
          <div className="flex items-center gap-2">
            <code className="text-sm break-all" data-testid="mcp-url">
              {url}
            </code>
            <CopyButton text={url} label="Copy MCP URL" />
          </div>
        ) : (
          <p className="text-sm" role="status">
            This server has no public URL configured (<code>publicUrl</code>),
            so its MCP address isn't known here. Ask its operator for it; the
            settings below show a placeholder.
          </p>
        )}
      </div>
      <div className="space-y-1">
        <div className="text-xs text-muted-foreground">
          Key (created {new Date(createdAt).toLocaleString()})
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <code className="text-sm break-all" data-testid="mcp-key">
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
              openConfirm(true);
            }}
          >
            <RefreshCw className="h-4 w-4" />
            <span className="ml-1">Rotate MCP key</span>
          </Button>
        </div>
      </div>
      <AlertDialog open={confirming} onOpenChange={openConfirm}>
        <AlertDialogContent>
          <AlertDialogTitle>Rotate your MCP key?</AlertDialogTitle>
          <AlertDialogDescription>
            {ROTATE_MCP_KEY_DESCRIPTION}
          </AlertDialogDescription>
          {tried && rotateError && (
            <p role="alert" className="text-sm text-red-500">
              {rotateError}
            </p>
          )}
          <div className="flex justify-end gap-2 mt-2">
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <Button disabled={busy} onClick={() => void rotate()}>
              Rotate MCP key
            </Button>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
