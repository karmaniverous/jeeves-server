/**
 * What the Connect page's dashboard is built from, in the looks the rest of the site has: a card with a heading strip (the runner's Run History), divided into parts (the rows of System status); a part that opens on request, by a chevron (the contents sidebar, a search result); written steps (a rendered Markdown file); and text links. Pure layout.
 */
import { ChevronRight } from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';

import { ErrorBanner } from '@/components/ErrorBanner';
import { PROSE_THEME_STYLE } from '@/lib/proseStyle';

/** The site's text links and the buttons that read as one, in written steps too. */
export const LINK_CLASS =
  'text-left font-normal text-blue-500 no-underline hover:underline';

/** Props of {@link DashboardCard}. */
interface DashboardCardProps {
  /** The heading. */
  title: string;
  /** Its level: 3 under a group's own heading. */
  level?: 2 | 3;
  /** A link beside the heading. */
  aside?: ReactNode;
  /** Its parts: {@link CardPart}s and lists of rows, a line between them. */
  children?: ReactNode;
}

/** One card of the dashboard. */
export function DashboardCard({
  title,
  level = 2,
  aside,
  children,
}: DashboardCardProps) {
  const id = useId();
  const Heading = level === 2 ? 'h2' : 'h3';
  return (
    <section
      aria-labelledby={id}
      className="min-w-0 bg-card border border-border rounded-lg divide-y divide-border text-sm"
    >
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-x-4">
        <Heading id={id} className="text-sm font-medium text-muted-foreground">
          {title}
        </Heading>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** A part of a card. */
export function CardPart({ children }: { children: ReactNode }) {
  return <div className="px-4 py-3 space-y-3">{children}</div>;
}

/** A part of a card that says what failed. */
export function CardError({
  stored = false,
  testId,
  children,
}: {
  /** It failed earlier, so there is nothing to announce. */
  stored?: boolean;
  testId?: string;
  children: ReactNode;
}) {
  return (
    <CardPart>
      <div data-testid={testId}>
        <ErrorBanner silent={stored}>{children}</ErrorBanner>
      </div>
    </CardPart>
  );
}

/** Something that opens and closes under its own line. */
export function Expander({
  label,
  children,
}: {
  /** What it holds. */
  label: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
        }}
        className="flex items-center gap-1 text-left text-muted-foreground hover:text-foreground transition-colors"
      >
        <ChevronRight
          aria-hidden
          className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-90' : ''}`}
        />
        {label}
      </button>
      {open && <div className="mt-2 space-y-2">{children}</div>}
    </div>
  );
}

/** Written steps and notes. */
export function Steps({ children }: { children: ReactNode }) {
  return (
    <div className="prose prose-sm" style={PROSE_THEME_STYLE}>
      {children}
    </div>
  );
}

/** A link to a vendor's page or a guide, in a new tab. */
export function ExternalLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={LINK_CLASS}>
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
