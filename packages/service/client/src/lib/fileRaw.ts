/**
 * Reads a file's source, unrendered, with the version it was read from. Calls the API.
 */
import type { FileContent } from './apiTypes';
import { server } from './server';

/** A file's source, unrendered. */
export function getFileRaw(path: string): Promise<FileContent> {
  return server.fileContent({ '*': path, raw: '1' });
}
