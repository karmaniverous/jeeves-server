/**
 * Filesystem path links (#293): a markdown-it plugin turning platform-native
 * paths in prose into browse links. Only paths that exist under one of the
 * roots link, mapped to URLs as the routes map them. Working on the token
 * stream, it never touches code (fenced, indented or inline), raw HTML or
 * the text and targets of existing links.
 *
 * Windows: C:\\foo\\bar → <a href="/browse/c/foo/bar">C:\\foo\\bar</a>
 * Linux: /srv/docs/a.md → <a href="/browse/docs/a.md">/srv/docs/a.md</a>
 * (root `docs` at `/srv/docs`)
 */

import fs from 'node:fs';

import type { MarkdownIt, Token } from 'markdown-it';

import { encodeUrlPath, type RootEntry, rootUrlOf } from '../util/platform.js';

/** Options of {@link pathLinks}. */
export interface PathLinksOptions {
  /** The roots paths must lie under. */
  roots: RootEntry[];
  /** The platform paths are written for. */
  platform: NodeJS.Platform;
}

/** A path as written: a drive path on Windows, a whitespace-led absolute path elsewhere. */
function pathPattern(platform: NodeJS.Platform): RegExp {
  return platform === 'win32'
    ? /[A-Z]:\\(?:[^\s"'`<>\\]+\\)*[^\s"'`<>\\]+/g
    : /(?<=\s|^)\/[^\s"'`<>]+/g;
}

/** The browse href of a path, or `null` when it should not link. */
function hrefOf(fsPath: string, { roots, platform }: PathLinksOptions) {
  // Templated paths are examples, not files.
  if (fsPath.includes('{') || fsPath.includes('}')) return null;
  // The roots first: no filesystem stat for a path outside them.
  const urlPath = rootUrlOf(fsPath, roots, platform);
  if (!urlPath || !fs.existsSync(fsPath)) return null;
  return `/browse${encodeUrlPath(urlPath)}`;
}

/** Link depth change of a raw HTML inline tag (`<a …>` opens, `</a>` closes). */
function htmlLinkDelta(content: string): number {
  if (/^<a[\s>]/i.test(content)) return 1;
  if (/^<\/a\s*>/i.test(content)) return -1;
  return 0;
}

/**
 * The tokens a text token becomes: the text with each linkable path wrapped
 * in a link. `atLineStart` says whether a path may begin the text (it
 * follows a line break or opens the paragraph).
 */
function linkText(
  text: Token,
  atLineStart: boolean,
  options: PathLinksOptions,
  makeToken: (type: string, tag: string, nesting: -1 | 0 | 1) => Token,
): Token[] {
  const out: Token[] = [];
  const content = text.content;
  let last = 0;
  const pushText = (value: string) => {
    if (!value) return;
    const t = makeToken('text', '', 0);
    t.content = value;
    out.push(t);
  };
  for (const match of content.matchAll(pathPattern(options.platform))) {
    if (match.index === 0 && !atLineStart && options.platform !== 'win32')
      continue;
    const href = hrefOf(match[0], options);
    if (!href) continue;
    pushText(content.slice(last, match.index));
    const open = makeToken('link_open', 'a', 1);
    open.attrSet('href', href);
    // The path as written, for readers that list links (Decision 75).
    open.meta = { written: match[0] };
    out.push(open);
    pushText(match[0]);
    out.push(makeToken('link_close', 'a', -1));
    last = match.index + match[0].length;
  }
  if (last === 0) return [text];
  pushText(content.slice(last));
  return out;
}

/**
 * The markdown-it plugin: a core rule linking paths in the text tokens of
 * inline content, outside links.
 */
export function pathLinks(md: MarkdownIt, options: PathLinksOptions): void {
  md.core.ruler.push('path_links', (state) => {
    for (const block of state.tokens) {
      if (block.type !== 'inline' || !block.children) continue;
      const children: Token[] = [];
      let linkDepth = 0;
      block.children.forEach((child, i) => {
        if (child.type === 'link_open') linkDepth++;
        else if (child.type === 'link_close') linkDepth--;
        else if (child.type === 'html_inline')
          linkDepth = Math.max(0, linkDepth + htmlLinkDelta(child.content));
        if (child.type !== 'text' || linkDepth > 0) {
          children.push(child);
          return;
        }
        const prev = block.children?.[i - 1];
        const atLineStart =
          !prev || prev.type === 'softbreak' || prev.type === 'hardbreak';
        children.push(
          ...linkText(
            child,
            atLineStart,
            options,
            (type, tag, nesting) => new state.Token(type, tag, nesting),
          ),
        );
      });
      block.children = children;
    }
  });
}
