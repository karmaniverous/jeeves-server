/**
 * The Link menu's copy action: page and raw links come from a share of the
 * path; the Event link is the webhook URL the server signs with the admin's
 * own key (`eventLink`), with the menu's expiry but never depth or
 * directories (#298, Decision 74). The absolute URL goes to the clipboard.
 */

import { server } from './server';
import {
  deriveShareLink,
  expiryFromSetting,
  type LinkType,
  shareDepthOptions,
  type ShareSettings,
} from './shareLinks';

/**
 * Copy a link of `type` for `path` to the clipboard.
 *
 * @param path - The path (`/<root>/<path>`).
 * @param settings - The menu's share settings.
 * @param type - Which link.
 * @param isDirectory - Whether the path is a directory.
 */
export async function copyShareLink(
  path: string,
  settings: ShareSettings,
  type: LinkType,
  isDirectory?: boolean,
): Promise<void> {
  const expiry = expiryFromSetting(settings.expiry);
  const expiryOption = expiry === undefined ? {} : { expiry };
  const origin = window.location.origin;

  const url =
    type === 'event'
      ? (await server.eventLink(expiryOption)).url
      : deriveShareLink(
          origin,
          (
            await server.share({
              path,
              ...expiryOption,
              ...shareDepthOptions(settings, isDirectory),
            })
          ).url,
          type,
        );
  if (!url) throw new Error('No URL returned');

  await navigator.clipboard.writeText(new URL(url, origin).toString());
}
