/**
 * The Connect page's `jeeves-admin` part in real Chromium (spec 3.22 Designs 5 and 6): the zip and both versions, the upload to one's own account; an install command made only when the button is pressed, with its expiry, and a refusal said plainly; an administrator's error with a build offered or none; and no trace of it for a reader the server doesn't tell. The server is a set of mocks.
 */
import { expect, it, vi } from 'vitest';

import {
  byTestId,
  click,
  control,
  KEY,
  keyShown,
  mountPage,
  NO_PLUGIN_DASHBOARD,
  pageAlert,
  reply,
  serverError,
  setUpMcpPageTests,
} from '@/test/mcpPageHarness';
import { waitFor } from '@/test/waitFor';

const server = vi.hoisted(() => ({
  mcpKey: vi.fn(),
  mcpKeyCreate: vi.fn(),
  mcpKeyRotate: vi.fn(),
  grants: vi.fn(() => Promise.resolve([])),
  grantRevoke: vi.fn(),
  authStatus: vi.fn(),
  claudeDashboard: vi.fn(),
  status: vi.fn(),
  downloadLink: vi.fn(),
}));
vi.mock('@/lib/server', () => ({ server, client: server }));

setUpMcpPageTests(server);

const SERVED = {
  name: 'jeeves-admin',
  version: '0.13.0+abcd1234',
  tools: { version: '0.13.0', policyVersion: 1 },
  pluginUrl:
    'https://jeeves.test/jeeves-tools/jeeves-admin-0.13.0%2Babcd1234.zip',
  toolsUrl: 'https://jeeves.test/jeeves-tools/jeeves-tools-0.13.0.tgz',
};
const ERROR = {
  code: 'TOOLS_OUT_OF_RANGE',
  message: 'jeeves-tools 0.12.0 is not supported.',
  at: '2026-12-25T03:00:00.000Z',
};
const LINK = `${SERVED.toolsUrl}?k=abc&exp=1`;
const EXP = Date.parse('2026-12-25T05:00:00.000Z');
const BUTTON = 'Make an install command';

/** Mount the page with this `admin`, and wait until the dashboard shows. */
async function mountWith(admin?: object): Promise<void> {
  server.mcpKey.mockResolvedValue(reply(KEY));
  server.claudeDashboard.mockResolvedValue({
    ...NO_PLUGIN_DASHBOARD,
    ...(admin ? { admin } : {}),
  });
  await mountPage();
  await keyShown();
  await waitFor(() => {
    expect(byTestId('claude-none')).not.toBeNull();
  });
}

it('offers the zip, with both versions and the upload to one’s own account', async () => {
  await mountWith({ served: SERVED });
  const download = byTestId('admin-download');
  expect(download?.textContent).toContain('jeeves-admin (0.13.0+abcd1234)');
  expect(download?.textContent).toContain('jeeves-tools 0.13.0');
  const link = download?.querySelector('a');
  expect(link?.getAttribute('href')).toBe(SERVED.pluginUrl);
  expect(link?.hasAttribute('download')).toBe(true);
  expect(link?.textContent).toBe('jeeves-admin-0.13.0+abcd1234.zip');
  const text = document.body.textContent;
  expect(text).toContain('Upload the zip to your own claude.ai account');
  expect(text).toContain('Never upload it for your organisation');
  expect(text).toContain('Start a new session.');
  expect(byTestId('admin-error')).toBeNull();
});

it('makes the install command when asked, and not before', async () => {
  server.downloadLink.mockResolvedValue({ url: LINK, exp: String(EXP) });
  await mountWith({ served: SERVED });
  expect(server.downloadLink).not.toHaveBeenCalled();
  expect(byTestId('admin-install')).toBeNull();
  await click(BUTTON);
  await waitFor(() => {
    expect(byTestId('admin-install')?.textContent).toBe(
      `npm install -g "${LINK}"`,
    );
  });
  expect(server.downloadLink).toHaveBeenCalledExactlyOnceWith({
    '*': 'jeeves-tools/jeeves-tools-0.13.0.tgz',
  });
  expect(control('Copy install command')).toBeDefined();
  expect(document.body.textContent).toContain(
    `Works until ${new Date(EXP).toLocaleString()}.`,
  );
  expect(document.body.textContent).toContain(
    'anyone who has the link can fetch the file until then',
  );
});

it('says why no command could be made, in place of an earlier one', async () => {
  server.downloadLink.mockResolvedValueOnce({ url: LINK, exp: String(EXP) });
  await mountWith({ served: SERVED });
  await click(BUTTON);
  await waitFor(() => {
    expect(byTestId('admin-install')).not.toBeNull();
  });
  server.downloadLink.mockRejectedValueOnce(
    serverError(404, 'SERVER_NOT_FOUND', 'This instance offers no such file.'),
  );
  await click(BUTTON);
  await waitFor(() => {
    expect(pageAlert()).toBe('This instance offers no such file.');
  });
  expect(byTestId('admin-install')).toBeNull();
});

it('tells an administrator why nothing is offered, or that a build is the previous one', async () => {
  await mountWith({ served: null, error: ERROR });
  expect(byTestId('admin-error')?.textContent).toContain(
    'jeeves-tools is not offered. jeeves-tools 0.12.0 is not supported.',
  );
  expect(byTestId('admin-download')).toBeNull();
  expect(control(BUTTON)).toBeUndefined();
});

it('keeps the offer beside the error of a later build', async () => {
  await mountWith({ served: SERVED, error: ERROR });
  expect(byTestId('admin-error')?.textContent).toContain('previous build');
  expect(byTestId('admin-download')).not.toBeNull();
});

it('shows no trace of it to a reader the server doesn’t tell', async () => {
  await mountWith();
  expect(document.body.textContent).not.toContain('jeeves-admin');
  expect(document.body.textContent).not.toContain('jeeves-tools');
});
