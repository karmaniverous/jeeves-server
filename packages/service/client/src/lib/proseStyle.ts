/**
 * The look of a document's reading card (a rendered Markdown file, the Connect user guide): Tailwind Typography's `prose` on a bordered card, coloured from the theme, at one of three widths. One place, so every document-style page reads the same.
 */
import type { CSSProperties } from 'react';

/** How wide the reading card may grow. */
export type ProseWidth = 'narrow' | 'medium' | 'wide';

const WIDTH_CLASS: Record<ProseWidth, string> = {
  narrow: 'max-w-prose',
  medium: 'max-w-5xl',
  wide: 'max-w-none',
};

/**
 * The reading card's classes.
 *
 * @param width - How wide the card may grow.
 * @returns The class list.
 */
export const proseCardClass = (width: ProseWidth): string =>
  `prose bg-background p-6 rounded-lg border border-border ${WIDTH_CLASS[width]}`;

/** Typography's colours, taken from the theme. */
export const PROSE_THEME_STYLE: CSSProperties & Record<`--${string}`, string> =
  {
    '--tw-prose-body': 'var(--foreground)',
    '--tw-prose-headings': 'var(--foreground)',
    '--tw-prose-bold': 'var(--foreground)',
    '--tw-prose-links': '#3b82f6',
    '--tw-prose-code': 'var(--foreground)',
    '--tw-prose-pre-bg': 'var(--muted)',
    '--tw-prose-pre-code': 'var(--foreground)',
    '--tw-prose-hr': 'var(--border)',
    '--tw-prose-quotes': 'var(--muted-foreground)',
    '--tw-prose-quote-borders': 'var(--border)',
    '--tw-prose-th-borders': 'var(--border)',
    '--tw-prose-td-borders': 'var(--border)',
  };
