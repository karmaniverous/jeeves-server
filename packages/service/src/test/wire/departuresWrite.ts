/**
 * Approved wire departures for file writes (`PUT /api/file/*`) and block mutations (`POST /api/file/*`): each departing scenario, what the branch base sent, and the decision that allows the change. The baseline is 3.16.1 (`main` at `5d4bed4`); the entries are the #286 fixes (T5). Pure data.
 *
 * @packageDocumentation
 */

import { D286_MUTATIONS, type WireDeparture } from './departuresCommon.js';

/** Departures of the file-write and block-mutation scenarios. */
export const DEPARTURES_WRITE: Readonly<Record<string, WireDeparture>> = {
  'fileContent after edit-block crlf': {
    before:
      'the edited CRLF file read back with every line ending turned to LF; now each line keeps its CRLF',
    allowedBy: D286_MUTATIONS,
    status: 200,
  },
  'fileContent after toggle-checkbox after fence': {
    before:
      'toggle-checkbox index 0 ticked the task-like line inside the code fence; now it ticks the first rendered checkbox ("- [x] real task") and leaves the fence alone',
    allowedBy: D286_MUTATIONS,
    status: 200,
  },
  'fileMutate insert-block missing file': {
    before:
      '500 Internal Server Error (insert-block read a missing file); now 404 SERVER_NOT_FOUND, like every other action, and no file is created',
    allowedBy: D286_MUTATIONS,
    status: 404,
    code: 'SERVER_NOT_FOUND',
  },
};
