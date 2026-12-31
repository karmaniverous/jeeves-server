/**
 * Delete, Copy, Move and Rename for one entry (Decision 39; next-file-operations.md, Web UI): a per-row menu in folder listings, or buttons on the file page. Each opens the operation's dialog; `onDone` reports what changed so the page can reload or go to the entry's new path. Insiders only (the caller decides), and of the operations only those that the entry's level allows: someone who may only read it can still copy it elsewhere.
 */
import type { Permission } from '@karmaniverous/jeeves-server-core/catalog';
import type { LucideIcon } from 'lucide-react';
import {
  Copy,
  FolderInput,
  MoreVertical,
  PencilLine,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';

import { PathOperationDialog } from '@/components/PathOperationDialog';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { type AccessLevel, allowsLevel } from '@/lib/accessLevel';
import { OPERATION_LABELS, type PathOperation } from '@/lib/pathOperations';

/** The operations, in menu order, with their icons and the level each needs. */
const OPERATIONS: [PathOperation, LucideIcon, Permission][] = [
  ['rename', PencilLine, 'destructive'],
  ['copy', Copy, 'read'],
  ['move', FolderInput, 'destructive'],
  ['delete', Trash2, 'destructive'],
];

/** What an operation changed. */
export interface OperationDone {
  operation: PathOperation;
  /** The entry's browse path before (no leading slash). */
  source: string;
  /** Its new path, or the copy's (no leading slash). */
  target: string;
}

interface EntryActionsProps {
  /** The entry's browse path (no leading slash). */
  path: string;
  /** `menu`: one menu button (listing rows); `buttons`: one button each. */
  variant: 'menu' | 'buttons';
  /** The caller's level on the entry. */
  level: AccessLevel;
  onDone: (done: OperationDone) => void;
}

export function EntryActions({
  path,
  variant,
  level,
  onDone,
}: EntryActionsProps) {
  const [open, setOpen] = useState<PathOperation | null>(null);
  const operations = OPERATIONS.filter(([, , needed]) =>
    allowsLevel(level, needed),
  );

  const dialog = open && (
    <PathOperationDialog
      operation={open}
      source={path}
      onClose={(done) => {
        setOpen(null);
        if (done)
          onDone({ operation: open, source: path, target: done.target });
      }}
    />
  );

  if (operations.length === 0) return null;

  if (variant === 'buttons')
    return (
      <div className="flex items-center gap-0.5">
        {operations.map(([operation, Icon]) => (
          <Button
            key={operation}
            variant="ghost"
            size="sm"
            title={OPERATION_LABELS[operation]}
            aria-label={OPERATION_LABELS[operation]}
            onClick={() => {
              setOpen(operation);
            }}
          >
            <Icon className="h-4 w-4" />
          </Button>
        ))}
        {dialog}
      </div>
    );

  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Actions for ${path.split('/').pop() ?? path}`}
            className="h-7 w-7 p-0"
          >
            <MoreVertical className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {operations.map(([operation, Icon]) => (
            <DropdownMenuItem
              key={operation}
              onSelect={() => {
                setOpen(operation);
              }}
            >
              <Icon className="h-4 w-4 mr-2" />
              {OPERATION_LABELS[operation]}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {dialog}
    </>
  );
}
