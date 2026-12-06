/**
 * Where a `fileEdit` changed a text (Decision 115): regions that map each changed stretch of the original to its replacement in the edited text, kept up to date as each edit replaces spans of the current text. The diff is built from them (`fileEditDiff.ts`). Pure.
 *
 * @packageDocumentation
 */

/** A changed stretch of text: where it was, and where its replacement is. */
export interface EditRegion {
  /** Start in the original text. */
  origStart: number;
  /** End (exclusive) in the original text. */
  origEnd: number;
  /** Start in the edited text. */
  newStart: number;
  /** End (exclusive) in the edited text. */
  newEnd: number;
}

/** A span of the current text that one edit replaces. */
export interface Span {
  start: number;
  end: number;
}

/**
 * The regions after one edit replaced `spans` of the current text, each by
 * `length` characters. A span that overlaps or touches earlier regions is
 * merged with them, so each region still maps a stretch of the original to
 * a stretch of the current text. One pass over both lists: the cost of an
 * edit grows with its matches and the regions, not their product.
 *
 * @param regions - The regions so far, in order.
 * @param spans - The replaced spans, in order, never overlapping.
 * @param length - The replacement's length.
 * @returns The new regions, in order.
 */
export function recordReplacements(
  regions: readonly EditRegion[],
  spans: readonly Span[],
  length: number,
): EditRegion[] {
  const out: EditRegion[] = [];
  let r = 0;
  let s = 0;
  // How far the regions passed have moved the text, and this edit's spans.
  let moved = 0;
  let shift = 0;
  while (r < regions.length || s < spans.length) {
    const region = regions.at(r);
    const span = spans.at(s);
    // A cluster starts at whichever comes first and takes in everything
    // that overlaps or touches it.
    const regionFirst =
      region !== undefined &&
      (span === undefined || region.newStart <= span.start);
    const first = regionFirst ? region : span;
    if (first === undefined) break;
    const start = regionFirst ? region.newStart : (span?.start ?? 0);
    let end = regionFirst ? region.newEnd : (span?.end ?? 0);
    const origStart = regionFirst ? region.origStart : start - moved;
    let origEnd = regionFirst ? region.origEnd : end - moved;
    let delta = 0;
    for (;;) {
      const nextRegion = regions.at(r);
      const nextSpan = spans.at(s);
      if (nextRegion && nextRegion.newStart <= end) {
        // Past this region the original lies as far back as it moved the
        // text.
        moved = nextRegion.newEnd - nextRegion.origEnd;
        if (nextRegion.newEnd >= end) {
          end = nextRegion.newEnd;
          origEnd = nextRegion.origEnd;
        } else origEnd = end - moved;
        r++;
      } else if (nextSpan && nextSpan.start <= end) {
        if (nextSpan.end > end) {
          origEnd = nextSpan.end - moved;
          end = nextSpan.end;
        }
        delta += length - (nextSpan.end - nextSpan.start);
        s++;
      } else break;
    }
    out.push({
      origStart,
      origEnd,
      newStart: start + shift,
      newEnd: end + shift + delta,
    });
    shift += delta;
  }
  return out;
}
