/**
 * Exif segments for JPEG fixtures: a picture that says how it must be turned. Pure.
 *
 * @packageDocumentation
 */

/**
 * An Exif segment that holds an orientation, after one other tag.
 *
 * @param orientation - 1 to 8, or `null` for the other tag alone.
 * @param order - Byte order: `II` (little-endian) or `MM`.
 * @returns The segment, marker included.
 */
export function exifSegment(
  orientation: number | null,
  order: 'II' | 'MM',
): Buffer {
  const little = order === 'II';
  const u16 = (n: number) => (little ? [n, 0] : [0, n]);
  const tag = (n: number) => (little ? [n & 255, n >> 8] : [n >> 8, n & 255]);
  const u32 = (n: number) => (little ? [n, 0, 0, 0] : [0, 0, 0, n]);
  const short = (id: number, value: number) => [
    ...tag(id),
    ...u16(3),
    ...u32(1),
    ...u16(value),
    0,
    0,
  ];
  const payload = Buffer.from([
    ...Buffer.from(`Exif\0\0${order}`, 'latin1'),
    ...u16(42),
    ...u32(8),
    ...u16(orientation === null ? 1 : 2),
    ...short(0x0103, 6),
    ...(orientation === null ? [] : short(0x0112, orientation)),
    ...u32(0),
  ]);
  return Buffer.concat([
    Buffer.from([0xff, 0xe1, 0, payload.length + 2]),
    payload,
  ]);
}

/**
 * A JPEG with an Exif orientation put in.
 *
 * @param jpeg - The JPEG.
 * @param orientation - 1 to 8.
 * @param order - Byte order (little-endian by default).
 * @returns The new file.
 */
export function withExif(
  jpeg: Buffer,
  orientation: number,
  order: 'II' | 'MM' = 'II',
): Buffer {
  return Buffer.concat([
    jpeg.subarray(0, 2),
    exifSegment(orientation, order),
    jpeg.subarray(2),
  ]);
}
