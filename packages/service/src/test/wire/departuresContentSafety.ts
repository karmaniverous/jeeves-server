/**
 * Approved wire departures for content safety (T10): the rendering changes of the sanitizer and the sandboxed SVG viewer, each allowed by Decision 45's exception to "nothing breaking in A" as widened by Decisions 54 and 69. Each departing scenario, what the branch base sent, and the decision that allows the change. Pure data.
 *
 * @packageDocumentation
 */

import { D78_SHA256, type WireDeparture } from './departuresCommon.js';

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
    allowedBy: `${D45_SANITIZED}; ${D78_SHA256}`,
    status: 200,
    recordSha256:
      '74280819ead0755e2476bb7b08641e9cf227fc2729c598f59736e49ad5347f92',
  },
  'fileContent embedded diagram': {
    before:
      'the diagram placeholder carried an <!--DIAGRAM:mermaid:<hash>--> comment and the 3.16 hash; now the comment is removed and the hash includes the renderer version',
    allowedBy: `${D45_SANITIZED}; ${D78_SHA256}`,
    status: 200,
    recordSha256:
      'eee2ff9ccdce97e27346898a6b326c68a765a5088b1e160a9255951556d53b82',
  },
  'fileContent rich (html, tasks, diagram)': {
    before:
      'the raw HTML block kept onclick="alert(1)" and the diagram placeholder its comment and 3.16 hash; now onclick and the comment are removed and the hash includes the renderer version. Task checkboxes, data-checkbox-index and data-source-* are unchanged',
    allowedBy: `${D45_SANITIZED}; ${D78_SHA256}`,
    status: 200,
    recordSha256:
      'e3cc9cc9b59a73d1bf927a3e4d4ac82b9d0ba55f34aa1735d6e302d860d20b4b',
  },
  'fileContent svg': {
    before:
      'type svg with the file as content and no html; now also html, the file through the sanitizer',
    allowedBy: `${D62_SVG_HTML}; ${D78_SHA256}`,
    status: 200,
    recordSha256:
      'ea4273c73fe31bca02c9b312a5cb950db81cda66b9c0e28ca48f9da2ae314b96',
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
