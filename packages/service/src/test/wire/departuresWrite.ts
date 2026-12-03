/**
 * Approved wire departures for file writes (`PUT /api/file/*`) and block mutations (`POST /api/file/*`): each departing scenario, what the branch base sent, and the decision that allows the change. The baseline is 3.16.1 (`main` at `5d4bed4`); the entries are the #286 fixes (T5). Pure data.
 *
 * @packageDocumentation
 */

import {
  D78_SHA256,
  D286_MUTATIONS,
  type WireDeparture,
} from './departuresCommon.js';

/** Departures of the file-write and block-mutation scenarios. */
export const DEPARTURES_WRITE: Readonly<Record<string, WireDeparture>> = {
  'fileContent after edit-block crlf': {
    before:
      'the edited CRLF file read back with every line ending turned to LF; now each line keeps its CRLF',
    allowedBy: `${D286_MUTATIONS}; ${D78_SHA256}`,
    status: 200,
    recordSha256:
      '609f6c497dcda3bed3ba86eb55f59f1d5dd3d596d68e3fdf92cfa78d040d02cb',
  },
  'fileContent after toggle-checkbox after fence': {
    before:
      'toggle-checkbox index 0 ticked the task-like line inside the code fence; now it ticks the first rendered checkbox ("- [x] real task") and leaves the fence alone',
    allowedBy: `${D286_MUTATIONS}; ${D78_SHA256}`,
    status: 200,
    recordSha256:
      'e53a661aa47c495a6361c0dadca68daf8a183a425a6b784f232ca663d6d5153b',
  },
  'fileMutate insert-block missing file': {
    before:
      '500 Internal Server Error (insert-block read a missing file); now 404 SERVER_NOT_FOUND, like every other action, and no file is created',
    allowedBy: D286_MUTATIONS,
    status: 404,
    recordSha256:
      'f214f2f1dc5b632f62462c6589a195037cad2fec87f144e7fb644e9bf5ab7391',
    code: 'SERVER_NOT_FOUND',
  },
};
