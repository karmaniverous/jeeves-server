/**
 * TOC tree utilities for building and navigating heading hierarchies.
 *
 * @packageDocumentation
 */

export interface TocNode {
  heading: { level: number; text: string; slug: string };
  children: TocNode[];
}

/**
 * Build a tree of TocNodes from a flat heading list.
 */
export function buildTocTree(
  headings: { level: number; text: string; slug: string }[],
): TocNode[] {
  const root: TocNode[] = [];
  const stack: TocNode[] = [];

  for (const heading of headings) {
    const node: TocNode = { heading, children: [] };

    // Pop stack until we find a parent with a lower level
    while (
      stack.length > 0 &&
      stack[stack.length - 1].heading.level >= heading.level
    ) {
      stack.pop();
    }

    if (stack.length === 0) {
      root.push(node);
    } else {
      stack[stack.length - 1].children.push(node);
    }

    stack.push(node);
  }

  return root;
}
