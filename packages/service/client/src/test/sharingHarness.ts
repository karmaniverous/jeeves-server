/**
 * What the tests of the Connect page's transcript settings share: settings a person can have, the page mounted with them, and what of the form is shown.
 */
import { expect, type Mock } from 'vitest';

import {
  byTestId,
  KEY,
  mountPage,
  NO_PLUGIN_DASHBOARD,
  reply,
} from '@/test/mcpPageHarness';
import { waitFor } from '@/test/waitFor';

export const NOTHING_SET = { sharing: 'ask', projects: [], sessions: [] };
export const FOLDER = '/j/claude/ann@example.com/';
export const SET = {
  sharing: 'on',
  projects: [{ id: 'proj', sharing: 'off' }],
  sessions: [
    { id: 'yes', sharing: 'on', lastActive: '2026-12-27' },
    { id: 'no', sharing: 'off', lastActive: '2026-12-01' },
  ],
};

/**
 * Mount the page with these settings, and wait for the section.
 *
 * @param server - The mocked server.
 * @param transcriptSharing - The settings; null when they can't be read.
 * @param folder - The person's transcript folder.
 */
export async function mountWith(
  server: { mcpKey: Mock; claudeDashboard: Mock },
  transcriptSharing: unknown,
  folder: string | null = FOLDER,
): Promise<void> {
  server.mcpKey.mockResolvedValue(reply(KEY));
  server.claudeDashboard.mockResolvedValue({
    ...NO_PLUGIN_DASHBOARD,
    transcripts: { folder, lastAt: null, lastFailed: false },
    transcriptSharing,
  });
  await mountPage();
  await waitFor(() => {
    expect(byTestId('transcripts-last')).not.toBeNull();
  });
}

export const radio = (value: string) =>
  document.body.querySelector<HTMLInputElement>(
    `input[name="transcript-sharing"][value="${value}"]`,
  );

/** The choice marked now; saved only by the button. */
export const chosen = () =>
  document.body.querySelector<HTMLInputElement>(
    'input[name="transcript-sharing"]:checked',
  )?.value;

/** The choice shown as the setting. */
export const current = () =>
  [...document.body.querySelectorAll('label')]
    .find((label) => label.textContent.includes('your setting now'))
    ?.querySelector('input')?.value;

export const status = () =>
  document.body.querySelector<HTMLElement>('[role="status"]');
