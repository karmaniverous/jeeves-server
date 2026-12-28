/**
 * The Connect page's own transcript setting in real Chromium (server spec 3.23, Design 5): shown and changed, by mouse and keyboard, a change that fails, someone who may not send, and settings that can't be read. The server is a set of mocks.
 */
import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import {
  byTestId,
  click,
  control,
  pageAlert,
  setUpMcpPageTests,
} from '@/test/mcpPageHarness';
import {
  chosen,
  current,
  mountWith,
  NOTHING_SET,
  radio,
  SET,
  status,
} from '@/test/sharingHarness';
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
  transcriptSetting: vi.fn(),
}));
vi.mock('@/lib/server', () => ({ server, client: server }));

setUpMcpPageTests(server);

/** Mark a choice and save it. */
async function save(value: string): Promise<void> {
  await userEvent.click(radio(value)!);
  await click('Save my choice');
}

describe("the person's own setting", () => {
  it('is kept, with a choice marked meanwhile, while another tab is open', async () => {
    await mountWith(server, NOTHING_SET);
    server.transcriptSetting.mockResolvedValue({
      ...NOTHING_SET,
      sharing: 'on',
    });
    await save('on');
    await waitFor(() => {
      expect(current()).toBe('on');
    });
    await userEvent.click(radio('off')!);
    await click('Other AI clients (MCP)');
    expect(byTestId('transcript-sharing')?.checkVisibility()).toBe(false);
    await click('Claude');
    expect([chosen(), current()]).toEqual(['off', 'on']);
  });

  it('is shown, and changed by the button alone', async () => {
    await mountWith(server, NOTHING_SET);
    expect([chosen(), current()]).toEqual(['ask', 'ask']);
    server.transcriptSetting.mockResolvedValue({
      ...NOTHING_SET,
      sharing: 'on',
    });
    await userEvent.click(radio('on')!);
    expect([chosen(), current()]).toEqual(['on', 'ask']);
    expect(server.transcriptSetting).not.toHaveBeenCalled();
    await click('Save my choice');
    await waitFor(() => {
      expect(current()).toBe('on');
    });
    expect(status()?.textContent).not.toBe('');
    expect(server.transcriptSetting).toHaveBeenCalledExactlyOnceWith({
      set: { level: 'person', sharing: 'on' },
    });
  });

  it('is never saved as "always" on the way to "never" with the keyboard', async () => {
    await mountWith(server, NOTHING_SET);
    server.transcriptSetting.mockResolvedValue({
      ...NOTHING_SET,
      sharing: 'off',
    });
    radio('ask')!.focus();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Tab}{Enter}');
    await waitFor(() => {
      expect(current()).toBe('off');
    });
    expect(server.transcriptSetting).toHaveBeenCalledExactlyOnceWith({
      set: { level: 'person', sharing: 'off' },
    });
    expect(document.activeElement).toBe(control('Save my choice'));
  });

  it.each(['ask', 'off'])(
    'leaves %s, marked while another choice is being saved, and says nothing beside it',
    async (later) => {
      await mountWith(server, NOTHING_SET);
      let answer: (after: unknown) => void = () => undefined;
      server.transcriptSetting.mockReturnValue(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
      await save('on');
      await userEvent.click(radio(later)!);
      answer({ ...NOTHING_SET, sharing: 'on' });
      await waitFor(() => {
        expect(current()).toBe('on');
      });
      expect(chosen()).toBe(later);
      expect(status()?.textContent).toBe('');
    },
  );

  it('stays, with the reason, when the change fails, and can be tried again', async () => {
    await mountWith(server, NOTHING_SET);
    server.transcriptSetting.mockRejectedValue(new Error('disk full'));
    await save('off');
    await waitFor(() => {
      expect(pageAlert()).toContain('disk full');
    });
    expect(current()).toBe('ask');
    expect(status()?.textContent).toBe('');
    server.transcriptSetting.mockResolvedValue({
      ...NOTHING_SET,
      sharing: 'off',
    });
    await click('Save my choice');
    await waitFor(() => {
      expect(current()).toBe('off');
    });
    expect(pageAlert()).toBeNull();
    expect(status()?.textContent).not.toBe('');
    // Marking another choice, or a failure, takes back that it was saved.
    await userEvent.click(radio('ask')!);
    expect(status()?.textContent).toBe('');
    server.transcriptSetting.mockRejectedValue(new Error('disk full'));
    await save('ask');
    await waitFor(() => {
      expect(pageAlert()).toContain('disk full');
    });
    expect(status()?.textContent).toBe('');
  });

  it("isn't offered to someone who may not send, nor what they had set", async () => {
    await mountWith(server, { ...SET, sharing: 'denied' });
    expect(byTestId('transcript-sharing')?.textContent).not.toBe('');
    expect(radio('on')).toBeNull();
    expect(byTestId('transcript-exceptions')).toBeNull();
  });

  it("isn't offered when it can't be read", async () => {
    await mountWith(server, null);
    expect(byTestId('transcript-sharing')).toBeNull();
    expect(byTestId('saving-unreadable')).not.toBeNull();
    // It isn't announced: nothing went wrong just now.
    expect(pageAlert()).toBeNull();
  });
});
