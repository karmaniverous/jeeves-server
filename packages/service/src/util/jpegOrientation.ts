/**
 * A JPEG's Exif orientation, read from its bytes: how a viewer must turn the picture, which phone cameras store instead of turning it themselves. Browsers obey it and Word doesn't. Pure.
 *
 * @packageDocumentation
 */

/** Start of an Exif segment's payload. */
const EXIF = Buffer.from('Exif\0\0', 'latin1');

/** The Exif tag that holds the orientation. */
const ORIENTATION_TAG = 0x0112;

/** The orientation in a TIFF block (an Exif segment past its name). */
function tiffOrientation(tiff: Buffer): number {
  const little = tiff.toString('latin1', 0, 2) === 'II';
  const u16 = (at: number) =>
    little ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at);
  const ifd = little ? tiff.readUInt32LE(4) : tiff.readUInt32BE(4);
  const count = u16(ifd);
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12;
    if (u16(entry) === ORIENTATION_TAG) return u16(entry + 8);
  }
  return 1;
}

/**
 * The Exif orientation of a JPEG.
 *
 * @param jpeg - The file's bytes.
 * @returns 1 (as stored) to 8; 1 when the file has none or is damaged.
 */
export function jpegOrientation(jpeg: Buffer): number {
  try {
    // Segments follow the two-byte start marker: marker, length, payload.
    let at = 2;
    while (jpeg[at] === 0xff && jpeg[at + 1] !== 0xda) {
      const end = at + 2 + jpeg.readUInt16BE(at + 2);
      const payload = jpeg.subarray(at + 4, end);
      if (
        jpeg[at + 1] === 0xe1 &&
        payload.subarray(0, EXIF.length).equals(EXIF)
      )
        return tiffOrientation(payload.subarray(EXIF.length));
      at = end;
    }
  } catch {
    // A length or offset past the end: a damaged file.
  }
  return 1;
}
