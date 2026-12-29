import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import {
  click,
  control,
  pageAlert,
  setUpMcpPageTests,
} from '@/test/mcpPageHarness';
import {
  current,
  mountWith,
  NOTHING_SET,
  radio,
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
  it(
    'is never saved as "always" on the way to "never" with the keyboard',
    {
      meta: {
        harm: 'access',
        catches:
          'Moving through the choices with the keyboard saves "always" on the way.',
      },
    },
    async () => {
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
    },
  );

  it(
    'stays, with the reason, when the change fails, and can be tried again',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A choice about saving conversations that failed looks as if it had been taken over.',
      },
    },
    async () => {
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
    },
  );
});
