/**
 * `jpegOrientation`: the Exif orientation in either byte order, past other segments, and 1 for a file that has none or is damaged.
 *
 * @packageDocumentation
 */
import { describe, expect, it } from 'vitest';

import { exifSegment, withExif } from '../testing/exif.js';
import { jpegOrientation } from './jpegOrientation.js';

const START = Buffer.from([0xff, 0xd8]);
/** An APP0 segment of two bytes, and the start of the picture data. */
const APP0 = Buffer.from([0xff, 0xe0, 0, 4, 1, 2]);
const SCAN = Buffer.from([0xff, 0xda, 0, 2]);
const PLAIN = Buffer.concat([START, APP0, SCAN]);

describe('jpegOrientation', () => {
  it.each([
    ['little-endian', withExif(PLAIN, 6, 'II'), 6],
    ['big-endian', withExif(PLAIN, 3, 'MM'), 3],
    [
      'after another segment',
      Buffer.concat([START, APP0, exifSegment(8, 'II'), SCAN]),
      8,
    ],
    ['none', PLAIN, 1],
    [
      'Exif without one',
      Buffer.concat([START, exifSegment(null, 'II'), SCAN]),
      1,
    ],
    [
      'in the picture data, not a segment',
      Buffer.concat([START, SCAN, exifSegment(8, 'II')]),
      1,
    ],
    ['cut off', withExif(PLAIN, 6, 'II').subarray(0, 24), 1],
    ['empty', Buffer.alloc(0), 1],
  ])('%s', (_name, jpeg, orientation) => {
    expect(jpegOrientation(jpeg)).toBe(orientation);
  });
});
