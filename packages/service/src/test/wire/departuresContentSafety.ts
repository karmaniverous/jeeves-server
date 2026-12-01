/**
 * Approved wire departures for content safety (T10): the rendering changes of the sanitizer and the sandboxed SVG viewer, each allowed by Decision 45's exception to "nothing breaking in A" as widened by Decisions 54 and 69. Each departing scenario, what the branch base sent, and the decision that allows the change. Pure data.
 *
 * @packageDocumentation
 */

import type { WireDeparture } from './departuresCommon.js';

/** Decisions 45, 54 (T10): rendered HTML is sanitized in every view. */
const D45_SANITIZED =
  'next-version.md Decision 45 exception, widened by Decision 54 (next-content-safety.md "Rendered Markdown: sanitized in every view"): every HTML fragment the server sends for display goes through the allow-list sanitizer after rendering, diagram and link rewriting, so event handlers, comments and unlisted elements are removed, SVG is re-serialized, and cached renders carry the renderer version';

/** Decisions 62, 69 (T10): the svg response gains the sanitized html. */
const D62_SVG_HTML =
  'next-version.md Decisions 62 and 69 (next-content-safety.md "SVG files in the viewer"): the svg response gains optional html, the file through the sanitizer, which the viewer renders; content stays raw. Under Decision 45\'s exception';

/** Departures of the content-safety scenarios. */
export const DEPARTURES_CONTENT_SAFETY: Readonly<
  Record<string, WireDeparture>
> = {
  'fileContent mermaid cached': {
    before:
      'html was the cached SVG as rendered (<svg ...></svg>); now the SVG through the sanitizer, serialized as XML (<svg .../>)',
    allowedBy: D45_SANITIZED,
    status: 200,
    recordSha256:
      'b318ea3a0e7ef2e373aa5b75b1a976843a1f724e4885c62f55ce913ac1967697',
  },
  'fileContent embedded diagram': {
    before:
      'the diagram placeholder carried an <!--DIAGRAM:mermaid:<hash>--> comment and the 3.16 hash; now the comment is removed and the hash includes the renderer version',
    allowedBy: D45_SANITIZED,
    status: 200,
    recordSha256:
      '5e9a9a99487ea8f74c40c17a5d31aaa4855dc3d404f7a9ed76128ed9238a0c2f',
  },
  'fileContent rich (html, tasks, diagram)': {
    before:
      'the raw HTML block kept onclick="alert(1)" and the diagram placeholder its comment and 3.16 hash; now onclick and the comment are removed and the hash includes the renderer version. Task checkboxes, data-checkbox-index and data-source-* are unchanged',
    allowedBy: D45_SANITIZED,
    status: 200,
    recordSha256:
      '1d2fa416ebd9b5595d8011aedef5f320daee965d30faa4d1f2fb0c7bec2f561b',
  },
  'fileContent svg': {
    before:
      'type svg with the file as content and no html; now also html, the file through the sanitizer',
    allowedBy: D62_SVG_HTML,
    status: 200,
    recordSha256:
      '8666283287c49fc0b559bc1840baddb7f8d684685ff7b5a1aba2361f4818ce28',
  },
  'diagram registered and cached': {
    before:
      'the cached SVG as rendered (<svg ...></svg>), under the 3.16 hash; now the SVG through the sanitizer, serialized as XML (<svg .../>), under the hash with the renderer version',
    allowedBy: D45_SANITIZED,
    status: 200,
    recordSha256:
      '49636c2b0575314ea2e5ae1a7e78eb8bd3e9110520d308b51e398d8091ca82ea',
  },
  'diagram registered svg suffix': {
    before:
      'the cached SVG as rendered (<svg ...></svg>), under the 3.16 hash; now the SVG through the sanitizer, serialized as XML (<svg .../>), under the hash with the renderer version',
    allowedBy: D45_SANITIZED,
    status: 200,
    recordSha256:
      '49636c2b0575314ea2e5ae1a7e78eb8bd3e9110520d308b51e398d8091ca82ea',
  },
};
