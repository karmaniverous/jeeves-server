/**
 * The site's tabs: a row of underlined tab buttons, the selected one in blue. Used by the file view (Rendered/Raw) and the Connect page (what you connect, the setups, the clients).
 */

/** One tab. */
export interface Tab<T extends string> {
  /** The tab's id. */
  id: T;
  /** The tab's text. */
  label: string;
}

/** Props of {@link Tabs}. */
interface TabsProps<T extends string> {
  /** The tabs, in order. */
  tabs: readonly Tab<T>[];
  /** The selected tab's id. */
  selected: T;
  /** Select a tab. */
  onSelect: (id: T) => void;
  /** What the tabs choose between, for assistive technology. */
  label: string;
  /** Prefix of each tab's element id (`<prefix>-<id>`), for `aria-labelledby`. */
  idPrefix?: string;
  /** The id of the panel the tabs control, or of each tab's own. */
  panelId?: string | ((id: T) => string);
  /** Keep the tabs on one line (the file view's bar); they wrap by default. */
  nowrap?: boolean;
  /** Extra classes of the row. */
  className?: string;
}

/** A row of tabs. */
export function Tabs<T extends string>({
  tabs,
  selected,
  onSelect,
  label,
  idPrefix,
  panelId,
  nowrap = false,
  className = '',
}: TabsProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className={`flex ${nowrap ? 'flex-nowrap' : 'flex-wrap'} items-center gap-1 ${className}`}
    >
      {tabs.map((tab) => (
        <button
          key={tab.id}
          id={idPrefix && `${idPrefix}-${tab.id}`}
          type="button"
          role="tab"
          aria-controls={
            typeof panelId === 'function' ? panelId(tab.id) : panelId
          }
          aria-selected={tab.id === selected}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
            tab.id === selected
              ? 'border-blue-500 text-blue-500'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
          onClick={() => {
            onSelect(tab.id);
          }}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
