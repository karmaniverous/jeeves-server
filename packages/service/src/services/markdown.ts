/**
 * Markdown rendering with TOC generation, Windows path linking, and syntax highlighting
 */

import fs from 'node:fs';

import * as cheerio from 'cheerio';
import MarkdownIt, { type MarkdownIt as MarkdownItInstance } from 'markdown-it';
import anchor from 'markdown-it-anchor';
import taskLists from 'markdown-it-task-lists';

import { type RootEntry, rootUrlOf } from '../util/platform.js';
import { registerDiagram } from './embeddedDiagrams.js';
import { parseFrontMatter } from './frontMatter.js';
import { frontMatterBlock } from './frontMatterBlock.js';
import { TASK_CHECKBOX_CLASS } from './taskList.js';

interface Heading {
  level: number;
  text: string;
  slug: string;
}

/**
 * Resolve a filesystem path for linking (skip non-existent and templated paths)
 */
function resolvePathForLink(fsPath: string): string | null {
  // Skip templated paths
  if (fsPath.includes('{') || fsPath.includes('}')) return null;

  if (!fs.existsSync(fsPath)) return null;

  return fsPath;
}

/**
 * Convert platform-native filesystem paths in markdown text to clickable
 * browse links: only paths that exist under one of the roots, mapped to
 * URLs as the routes map them (#293).
 * Windows: C:\\foo\\bar → [C:\\foo\\bar](/browse/c/foo/bar)
 * Linux: /srv/docs/a.md → [/srv/docs/a.md](/browse/docs/a.md) (root `docs` at `/srv/docs`)
 */
function linkifyFilesystemPaths(
  markdown: string,
  roots: RootEntry[],
  platform: NodeJS.Platform,
): string {
  // Platform-specific path regex
  const pathRegex =
    platform === 'win32'
      ? /([A-Z]):\\(?:[^\s"'`<>\\]+\\)*[^\s"'`<>\\]+/g
      : /(?<=\s|^)(\/[^\s"'`<>]+)/gm;

  const linkifyPath = (fsPath: string): string => {
    const resolved = resolvePathForLink(fsPath);
    const urlPath = resolved && rootUrlOf(resolved, roots, platform);
    return urlPath ? `[${fsPath}](/browse${urlPath})` : fsPath;
  };

  // Split by code blocks and inline code
  const codeBlockRegex = /(```[\s\S]*?```|`[^`\n]+`)/g;
  const parts = markdown.split(codeBlockRegex);

  return parts
    .map((part) => {
      if (part.startsWith('```') || part.startsWith('`')) {
        return part; // Don't modify code
      }
      return part.replace(pathRegex, linkifyPath);
    })
    .join('');
}

/**
 * Custom slugify matching the current algorithm:
 * lowercase → strip HTML tags → remove non-word/non-space/non-dash → whitespace to dash → collapse dashes → trim dashes
 */
function slugify(str: string): string {
  return str
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

/** Options of {@link parseMarkdown}. */
export interface ParseMarkdownOptions {
  /** Turn filesystem paths under these roots into browse links (none when absent). */
  linkPathRoots?: RootEntry[];
  /** The platform paths are written for (default: this process's). */
  platform?: NodeJS.Platform;
  /** URL folder relative image sources resolve against. */
  basePath?: string;
  /** Filesystem folder of the document: embedded PlantUML resolves relative `!include` there (#287). */
  contextDir?: string;
}

/**
 * Rendered `html_block` with the block's source-map attributes injected
 * into its leading opening tag. A block that doesn't start with an
 * opening tag (a closing tag, a comment, a declaration) is left exactly
 * as written, unmapped: wrapping it in an element would let its closing
 * tags close the wrapper instead, or leave an empty element behind (#324).
 */
function htmlBlockWithSourceMap(content: string, attrs: string): string {
  return content.replace(/^(\s*<[a-zA-Z][^\s/>]*)/, `$1${attrs}`);
}

/**
 * Parse markdown to HTML with heading extraction
 */
export function parseMarkdown(
  markdown: string,
  options: ParseMarkdownOptions = {},
): { html: string; headings: Heading[] } {
  // Front matter is shown as YAML (less the `jeeves` namespace); source
  // mapping counts lines of the original text, so offset by its block.
  const { frontMatter, body } = parseFrontMatter(markdown);
  let processedMarkdown = body;
  const frontmatterLineCount = frontMatter.lineCount;

  // Optionally linkify filesystem paths
  if (options.linkPathRoots) {
    processedMarkdown = linkifyFilesystemPaths(
      processedMarkdown,
      options.linkPathRoots,
      options.platform ?? process.platform,
    );
  }

  const md = new MarkdownIt({ html: true });

  // Plugin: markdown-it-anchor for heading slugs and permalink anchors
  md.use(anchor, {
    slugify,
    permalink: anchor.permalink.linkInsideHeader({
      symbol: '#',
      class: 'anchor',
      placement: 'after',
      space: true,
    }),
  });

  // Plugin: GFM task-list checkboxes
  md.use(taskLists as (md: MarkdownItInstance) => void);

  // Core rule: add source mapping attributes to all block tokens
  md.core.ruler.push('source_map', (state) => {
    for (const token of state.tokens) {
      if (token.map && token.nesting >= 0 && token.type !== 'inline') {
        const start = token.map[0] + 1 + frontmatterLineCount;
        const end = token.map[1] + frontmatterLineCount;
        token.attrSet('data-source-start', String(start));
        token.attrSet('data-source-end', String(end));
      }
    }
  });

  // Custom fence renderer for diagrams and code blocks
  md.renderer.rules.fence = (tokens, idx) => {
    const token = tokens[idx];
    const lang = token.info.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
    const content = token.content;

    // Source mapping attributes (set by core rule)
    const sourceStart = token.attrGet('data-source-start');
    const sourceEnd = token.attrGet('data-source-end');
    const sourceAttrs = sourceStart
      ? ` data-source-start="${String(sourceStart)}" data-source-end="${String(sourceEnd ?? '')}"`
      : '';

    // Diagram code blocks → register for async rendering
    if (lang === 'mermaid') {
      const placeholder = registerDiagram(
        'mermaid',
        content,
        options.contextDir,
      );
      return placeholder.replace('<div ', `<div${sourceAttrs} `);
    }
    if (lang === 'plantuml' || lang === 'puml') {
      const placeholder = registerDiagram(
        'plantuml',
        content,
        options.contextDir,
      );
      return placeholder.replace('<div ', `<div${sourceAttrs} `);
    }

    // Regular code blocks
    const escaped = content
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const langClass = lang ? ` class="language-${lang}"` : '';
    return `<pre${sourceAttrs}><code${langClass}>${escaped}</code></pre>\n`;
  };

  // Custom html_block renderer to preserve source mapping.
  // markdown-it's default html_block renderer emits token.content verbatim,
  // ignoring attrs set by the source_map core rule. Inject attributes into the
  // leading opening tag; never wrap the block (#324).
  md.renderer.rules.html_block = (tokens, idx) => {
    const token = tokens[idx];
    const sourceStart = token.attrGet('data-source-start');
    const sourceEnd = token.attrGet('data-source-end') ?? sourceStart;
    if (!sourceStart || !sourceEnd) return token.content;

    const attrs = ` data-source-start="${String(sourceStart)}" data-source-end="${String(sourceEnd)}"`;
    return htmlBlockWithSourceMap(token.content, attrs);
  };

  // Custom image renderer for src rewriting
  if (options.basePath) {
    const base = options.basePath;
    md.renderer.rules.image = (tokens, idx) => {
      const token = tokens[idx];
      let src = String(token.attrGet('src') ?? '');
      const title = String(token.attrGet('title') ?? '');
      const alt = token.children
        ? token.children
            .filter((t) => t.type === 'text' || t.type === 'code_inline')
            .map((t) => t.content)
            .join('')
        : '';

      if (src && !src.startsWith('http') && !src.startsWith('data:')) {
        if (!src.startsWith('/')) {
          src = `/api/raw/${base}/${src}`;
        } else if (src.startsWith('/path/')) {
          src = src.replace('/path/', '/api/raw/');
        }
      }
      const titleAttr = title ? ` title="${title}"` : '';
      return `<img src="${src}" alt="${alt}"${titleAttr} />`;
    };
  }

  // Parse tokens
  const env = {};
  const tokens = md.parse(processedMarkdown, env);

  // Extract headings from token stream
  const headings: Heading[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type === 'heading_open') {
      const level = parseInt(tokens[i].tag.slice(1), 10);
      const slug = String(tokens[i].attrGet('id') ?? '');

      // Next token is inline with heading content
      const inlineToken = tokens[i + 1];
      let text = '';
      if (inlineToken.type === 'inline') {
        // Render inline to get HTML, then strip the permalink anchor and extract plain text
        const rendered = md.renderer.renderInline(
          inlineToken.children ?? [],
          md.options,
          env,
        );
        const $h = cheerio.load(rendered);
        $h('a.anchor').remove();
        text = $h.text().trim();
      }

      headings.push({ level, text, slug });
    }
  }

  // Render HTML from tokens
  let html = md.renderer.render(tokens, md.options, env);

  // Assign sequential data-checkbox-index to GFM task-list checkboxes
  {
    const $ = cheerio.load(html);
    let checkboxIndex = 0;
    // Only the checkboxes task lists render: toggle-checkbox counts the
    // same ones (taskCheckboxLines, #286).
    $(`li input.${TASK_CHECKBOX_CLASS}[type="checkbox"]`).each(function () {
      $(this).attr('data-checkbox-index', String(checkboxIndex++));
    });
    html = $('body').html() ?? html;
  }

  // Prepend the displayed front matter as a YAML code block
  html = frontMatterBlock(frontMatter.display) + html;

  return { html, headings };
}
