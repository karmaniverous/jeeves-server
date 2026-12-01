/**
 * A folder listing's table (Decision 40): a header pinned to the top of the scroll container, whose column titles sort the listing (click again for the other order), and one row per entry.
 */
import { ArrowDown, ArrowUp } from 'lucide-react';

import { DirectoryRow } from '@/components/DirectoryRow';
import type { OperationDone } from '@/components/EntryActions';
import type { DirectoryEntry } from '@/lib/apiTypes';
import type { ListingOrder, ListingSort } from '@/lib/listingParams';
import type { ShareSettings } from '@/lib/shareLinks';

/** The columns, in order, with the sort each one asks for. */
const COLUMNS: readonly { label: string; sort: ListingSort }[] = [
  { label: 'Name', sort: 'name' },
  { label: 'Type', sort: 'type' },
  { label: 'Size', sort: 'size' },
  { label: 'Modified', sort: 'modified' },
];

interface DirectoryTableProps {
  entries: DirectoryEntry[];
  basePath: string;
  isInsider: boolean;
  shareSettings: ShareSettings;
  onShareSettingsChange: (settings: ShareSettings) => void;
  /** The current sort column. */
  sort: ListingSort;
  /** The current order. */
  order: ListingOrder;
  /** A column header was clicked. */
  onSort: (column: ListingSort) => void;
  /** An entry was deleted, copied, moved or renamed (insiders). */
  onChanged?: (done: OperationDone) => void;
}

export function DirectoryTable({
  entries,
  basePath,
  isInsider,
  shareSettings,
  onShareSettingsChange,
  sort,
  order,
  onSort,
  onChanged,
}: DirectoryTableProps) {
  return (
    <div className="bg-muted/50 rounded-lg overflow-clip border border-border">
      <table className="w-full">
        <thead>
          <tr>
            {COLUMNS.map((column) => {
              const active = column.sort === sort;
              const Arrow = order === 'desc' ? ArrowDown : ArrowUp;
              return (
                <th
                  key={column.sort}
                  scope="col"
                  aria-sort={
                    active
                      ? order === 'desc'
                        ? 'descending'
                        : 'ascending'
                      : 'none'
                  }
                  className="sticky top-0 z-10 bg-muted border-b border-border text-left px-4 py-2.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSort(column.sort);
                    }}
                    className="inline-flex items-center gap-1 uppercase tracking-wider hover:text-foreground"
                  >
                    {column.label}
                    {active && <Arrow className="h-3 w-3" aria-hidden />}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <DirectoryRow
              key={entry.name}
              entry={entry}
              basePath={basePath}
              isInsider={isInsider}
              shareSettings={shareSettings}
              onShareSettingsChange={onShareSettingsChange}
              onChanged={onChanged}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
