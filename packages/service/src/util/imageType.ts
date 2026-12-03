/**
 * The real type of an image file from its first bytes (Decision 42): PNG, JPEG, GIF or WebP, whatever its extension says. Pure.
 *
 * @packageDocumentation
 */

/** Bytes enough to tell the four types apart. */
export const IMAGE_SIGNATURE_BYTES = 12;

/** One image type: its media type and how its first bytes read. */
interface ImageSignature {
  /** Media type sent with the image. */
  type: string;
  /** Whether the first bytes are this type's. */
  matches: (head: Buffer) => boolean;
}

/** The types `fileImage` returns, by signature. */
const SIGNATURES: readonly ImageSignature[] = [
  {
    type: 'image/png',
    matches: (head) =>
      head
        .subarray(0, 8)
        .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  {
    type: 'image/jpeg',
    matches: (head) =>
      head.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])),
  },
  {
    type: 'image/gif',
    matches: (head) => /^GIF8[79]a$/.test(head.toString('latin1', 0, 6)),
  },
  {
    type: 'image/webp',
    matches: (head) =>
      head.toString('latin1', 0, 4) === 'RIFF' &&
      head.toString('latin1', 8, 12) === 'WEBP',
  },
];

/**
 * The media type of an image, from its first bytes.
 *
 * @param head - The file's first {@link IMAGE_SIGNATURE_BYTES} bytes (or all
 *   of a shorter file).
 * @returns `image/png`, `image/jpeg`, `image/gif` or `image/webp`; `null`
 *   for anything else.
 */
export function imageTypeOf(head: Buffer): string | null {
  return SIGNATURES.find((s) => s.matches(head))?.type ?? null;
}
