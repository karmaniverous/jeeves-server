/**
 * Corpus files added for the 3.17.0 baseline: the file types, folder size and documents that 3.17.0 changes (content safety, folder listings, block edits). Recorded from 3.16.1 so every 3.17.0 departure is visible. Pure data.
 *
 * @packageDocumentation
 */

/** A tiny valid SVG (`fileContent`/`raw` of `.svg`). */
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>\n';

/** Opaque bytes (`fileContent` of a binary file): no text extension and null bytes. */
const BINARY = Buffer.from([0, 1, 2, 3, 0, 255, 254, 253, 0, 10, 9, 8]);

/** A minimal `.html` file (`raw` of `.html`). */
const HTML =
  '<!doctype html>\n<html><body><p>Raw HTML fixture.</p><script>window.x=1</script></body></html>\n';

/** A minimal `.xml` file (`raw` of `.xml`). */
const XML = '<?xml version="1.0"?>\n<feed><entry>Item</entry></feed>\n';

/** A large plain-text file (`fileContent` of a large text file). */
const LARGE_TEXT =
  Array.from(
    { length: 120 },
    (_, i) =>
      `Line ${String(i + 1).padStart(3, '0')}: the quick brown fox jumps over the lazy dog.`,
  ).join('\n') + '\n';

/** Markdown mixing raw HTML, a task list and an embedded diagram (the rendered `data-` attributes). */
const RICH = [
  '---',
  'title: Rich Document',
  '---',
  '',
  '# Rich',
  '',
  '<div class="note" onclick="alert(1)">Raw HTML block.</div>',
  '',
  '- [ ] todo one',
  '- [x] todo two',
  '',
  '```mermaid',
  'graph TD',
  '  P-->Q',
  '```',
  '',
].join('\n');

/** CRLF Markdown with a checkbox (block edits on CRLF, #286). */
const CRLF = ['# CRLF', '', 'First paragraph.', '', '- [ ] task', ''].join(
  '\r\n',
);

/** A checkbox-like line inside a code fence before a real checkbox (checkbox index, #286). */
const FENCED = [
  '# Fenced',
  '',
  '```md',
  '- [ ] not a task',
  '```',
  '',
  '- [ ] real task',
  '',
].join('\n');

/** Entries of the large folder (`browse` of a large folder). */
const BIG_FOLDER = Object.fromEntries(
  Array.from({ length: 30 }, (_, i) => {
    const n = String(i + 1).padStart(2, '0');
    return [`big-folder/item-${n}.md`, `# Item ${n}\n`];
  }),
);

/** Corpus files by `/`-separated path relative to the content root. */
export const WIRE_CORPUS_3_17: Readonly<Record<string, string | Buffer>> = {
  'icon.svg': SVG,
  'data.bin': BINARY,
  'page.html': HTML,
  'feed.xml': XML,
  'large.txt': LARGE_TEXT,
  'rich.md': RICH,
  'crlf.md': CRLF,
  'fenced.md': FENCED,
  ...BIG_FOLDER,
};
