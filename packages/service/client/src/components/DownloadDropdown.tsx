import { CloudDownload } from 'lucide-react';

import {
  ActionDropdown,
  type ActionState,
  DropdownErrorBanner,
} from '@/components/ActionDropdown';
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { useActionState } from '@/components/useActionState';
import { useDiagramFormats } from '@/hooks/useDiagramFormats';
import type { AccessLevel } from '@/lib/accessLevel';
import { useAuthStatus } from '@/lib/AuthStatusContext';
import { getDownloadItems, showClearCache } from '@/lib/downloadItems';
import { download } from '@/lib/downloads';
import { client, server } from '@/lib/server';

interface DownloadDropdownProps {
  reqPath: string;
  file: { fileName: string; type: string } | null;
  isDirectory?: boolean;
  /** The caller's level on it. */
  level: AccessLevel;
  compact?: boolean;
  variant?: 'header' | 'default' | 'menuItem';
  onError?: (error: string) => void;
  onStateChange?: (state: ActionState) => void;
}

export function DownloadDropdown({
  reqPath,
  file,
  isDirectory,
  level,
  compact,
  variant = 'default',
  onError,
  onStateChange,
}: DownloadDropdownProps) {
  const { state, errorMsg, handleAction, resetOnClose } = useActionState(
    (msg) => {
      onError?.(msg);
      alert(`Download failed: ${msg}`);
    },
    onStateChange,
  );
  const { isInsider } = useAuthStatus();
  const diagramFormats = useDiagramFormats(
    reqPath,
    isDirectory ? undefined : file?.type,
  );
  const items = getDownloadItems(
    reqPath,
    file,
    isDirectory,
    isInsider,
    diagramFormats,
  );

  if (items.length === 0) return null;

  return (
    <ActionDropdown
      icon={CloudDownload}
      label="Download"
      title="Download"
      variant={variant}
      compact={compact}
      state={state}
      onOpenChange={resetOnClose}
      errorSlot={<DropdownErrorBanner message={errorMsg} />}
    >
      {items.map((item) => (
        <DropdownMenuItem
          key={item.label}
          onSelect={() =>
            void handleAction(() => download(client, reqPath, item))
          }
          className="cursor-pointer"
        >
          {item.label}
        </DropdownMenuItem>
      ))}
      {showClearCache(isDirectory, isInsider, level) && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() =>
              void handleAction(async () => {
                await server.exportCacheClear({ '*': reqPath });
              })
            }
            className="cursor-pointer text-muted-foreground"
          >
            Clear Cache
          </DropdownMenuItem>
        </>
      )}
    </ActionDropdown>
  );
}
