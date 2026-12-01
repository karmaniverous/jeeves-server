/**
 * The content-safety allow-list (Decision 54): the elements, attributes,
 * `data-` attributes and URL forms the sanitizer keeps in every HTML
 * fragment the server sends for display. Everything else is removed. Names
 * are lower case: fragments are parsed as HTML, which compares them so.
 * Pure data.
 *
 * @packageDocumentation
 */

/** The names in a whitespace-separated list. */
const names = (list: string): string[] => list.trim().split(/\s+/);

/** A diagram engine name. */
const ENGINE = /^(?:mermaid|plantuml)$/;

/** A source line or checkbox number. */
const NUMBER = /^\d+$/;

/**
 * The `data-` attributes the server's renderer adds and the web client
 * reads (block editing, task checkboxes, diagrams), each with the values
 * the renderer writes: the client puts some of them into markup, so any
 * other value is removed, as is any other `data-` attribute.
 */
export const KEPT_DATA_VALUES: ReadonlyMap<string, RegExp> = new Map([
  ['data-source-start', NUMBER],
  ['data-source-end', NUMBER],
  ['data-checkbox-index', NUMBER],
  ['data-diagram-hash', /^[a-f0-9]{64}$/],
  ['data-diagram-type', ENGINE],
  ['data-render-state', /^(?:ready|auth-required|error)$/],
  ['data-cm', /^[\w-]+$/],
  ['data-type', ENGINE],
]);

/** The kept `data-` attributes. */
export const KEPT_DATA_ATTRIBUTES: readonly string[] = [
  ...KEPT_DATA_VALUES.keys(),
];

/**
 * HTML elements: what Markdown renders, tables, `details`, images, links
 * and common inline and layout elements. `input` survives only as the
 * task-list checkbox (checked by the sanitizer).
 */
const HTML_ELEMENTS = names(`
  a abbr article aside b bdi bdo big blockquote br caption center cite code
  col colgroup dd del details dfn div dl dt em figcaption figure footer
  h1 h2 h3 h4 h5 h6 header hr i img input ins kbd li mark ol p pre q rp rt
  ruby s samp section small span strike strong style sub summary sup table
  tbody td tfoot th thead time tr tt u ul var wbr
`);

/**
 * SVG drawing elements (inline SVG, rendered diagrams, SVG files). No
 * `foreignObject`, no `script`, no animation (`animate`, `set`, …), no
 * `feImage`; `use` only with a same-document reference (checked by the
 * sanitizer).
 */
const SVG_ELEMENTS = names(`
  svg g defs symbol use title desc metadata switch path rect circle ellipse
  line polyline polygon text tspan textpath marker clippath mask pattern
  lineargradient radialgradient stop image filter feblend fecolormatrix
  fecomponenttransfer fecomposite feconvolvematrix fediffuselighting
  fedisplacementmap fedistantlight fedropshadow feflood fefunca fefuncb
  fefuncg fefuncr fegaussianblur femerge femergenode femorphology feoffset
  fepointlight fespecularlighting fespotlight fetile feturbulence
`);

/** Every element the sanitizer keeps. */
export const ALLOWED_ELEMENTS: readonly string[] = [
  ...new Set([...HTML_ELEMENTS, ...SVG_ELEMENTS]),
];

/** HTML attributes. No event handlers (`on*`), no `name`, no `target`. */
const HTML_ATTRIBUTES = names(`
  align alt border cellpadding cellspacing checked cite class colspan
  datetime dir disabled headers height href id lang open reversed role
  rowspan scope span src start style tabindex title type valign value width
`);

/** SVG presentation and geometry attributes. */
const SVG_ATTRIBUTES = names(`
  alignment-baseline baseline-shift clip-path clip-rule clippathunits color
  color-interpolation color-interpolation-filters cx cy d display
  dominant-baseline dx dy fill fill-opacity fill-rule filter filterunits
  flood-color flood-opacity font-family font-size font-size-adjust
  font-stretch font-style font-variant font-weight fr fx fy
  gradienttransform gradientunits in in2 k1 k2 k3 k4 lengthadjust
  letter-spacing marker-end marker-mid marker-start markerheight markerunits
  markerwidth mask maskcontentunits maskunits method mode offset opacity
  operator orient overflow paint-order path pathlength patterncontentunits
  patterntransform patternunits points pointer-events preserveaspectratio
  primitiveunits r radius refx refy result rotate rx ry scale
  shape-rendering side spacing startoffset stddeviation stop-color
  stop-opacity stroke stroke-dasharray stroke-dashoffset stroke-linecap
  stroke-linejoin stroke-miterlimit stroke-opacity stroke-width text-anchor
  text-decoration text-rendering textlength transform transform-origin
  values vector-effect version viewbox visibility word-spacing writing-mode
  x x1 x2 xlink:href xml:space xmlns xmlns:xlink y y1 y2
`);

/** Every attribute the sanitizer keeps (with `aria-*`). */
export const ALLOWED_ATTRIBUTES: readonly string[] = [
  ...new Set([...HTML_ATTRIBUTES, ...SVG_ATTRIBUTES, ...KEPT_DATA_ATTRIBUTES]),
];

/**
 * URL values kept in any attribute: `http:`, `https:`, `mailto:` and
 * relative URLs (no scheme: a scheme is a letter, then letters, digits,
 * `+`, `.` or `-`, then `:`). `data:` URLs are decided by the
 * sanitizer (images only).
 */
export const ALLOWED_URL =
  /^(?:(?:https?|mailto):|[^a-z]|[a-z][a-z\d+.-]*(?:[^a-z\d+.\-:]|$))/i;

/** Attributes that carry a URL. */
export const URL_ATTRIBUTES: ReadonlySet<string> = new Set([
  'href',
  'src',
  'xlink:href',
]);
