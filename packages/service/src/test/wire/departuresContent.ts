/**
 * Approved wire departures for drives, browse, file content, raw files and link info: each departing scenario, what the branch base sent, and the decision that allows the change. The baseline is 3.16.1 (`main` at `5d4bed4`) itself, so only 3.17 departures appear. Pure data.
 *
 * @packageDocumentation
 */

import {
  D78_SHA256,
  D294_TAR,
  D299_SHARE_LINKS,
  type WireDeparture,
} from './departuresCommon.js';

/** Departures of the drives, browse, file content, raw files and link info scenarios. */
export const DEPARTURES_CONTENT: Readonly<Record<string, WireDeparture>> = {
  'linkInfo directory': {
    before:
      '200 with exportLinks [zip] for an insider; now [zip, tar], in that order',
    allowedBy: D294_TAR,
    status: 200,
    recordSha256:
      '05c566d196fa12b0ae6fd82efc1ba90df111e8ab9bb4f6666ef6ca8e75587632',
  },
  'fileContent tree share of root': {
    before:
      'links in the rendered document were left as written (sub%20dir/inner.md, image.png), so an outsider following one got 401 although the tree share covers it; now each reads /browse/<root>/<path>?k=<the page key>',
    allowedBy: `${D299_SHARE_LINKS}; ${D78_SHA256}`,
    status: 200,
    recordSha256:
      '787369ecf71ae7677179bf3deb6827235a00be0da8348127d2614a1c2688cc13',
  },
};
