/**
 * The key submenu (Decision 36; next-sessions.md): Rotate share key and Revoke all sessions open their dialogs; Rotate share key is confirmed before it rotates; Revoke all sessions sends `self` by default, offers All insiders to unscoped insiders only, and sends `all` only once the host name is typed; once done it says so and points to the Connect page for the new key (T9a); a failure stays in the dialog.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  AuthStatusContext,
  type AuthStatusState,
} from '@/lib/AuthStatusContext';
import { createElement, mountComponent, settle } from '@/test/reactHarness';

const server = vi.hoisted(() => ({ revokeSessions: vi.fn() }));
vi.mock('@/lib/server', () => ({ server, client: server }));

const { KeyDialogsProvider } = await import('./KeyDialogs');
const { KeyMenu } = await import('./KeyMenu');

const HOST = 'jeeves.example.com';

afterEach(() => {
  vi.clearAllMocks();
  document.body.innerHTML = '';
});

/** Mount the key menu inside the dialogs provider, for an insider. */
async function mountMenu(isAdmin: boolean) {
  const rotateKey = vi.fn(() => Promise.resolve());
  const auth: AuthStatusState = {
    isInsider: true,
    isAdmin,
    loaded: true,
    searchEnabled: false,
    rotateKey,
  };
  const page = await mountComponent(
    () =>
      createElement(
        AuthStatusContext.Provider,
        { value: auth },
        createElement(
          KeyDialogsProvider,
          null,
          createElement(KeyMenu, { variant: 'header', keyAge: '3d' }),
        ),
      ),
    {},
  );
  document.body.append(page.container);
  return { page, rotateKey };
}

/** Elements matching `selector` whose text includes `text`. */
const byText = (selector: string, text: string) =>
  Array.from(document.body.querySelectorAll<HTMLElement>(selector)).filter(
    (el) => el.textContent.includes(text),
  );

/** Open the key menu and choose an item. */
async function choose(item: string) {
  const trigger = document.body.querySelector<HTMLElement>(
    'button[title="Keys and sessions"]',
  );
  expect(trigger).not.toBeNull();
  await settle(() => {
    trigger!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
  });
  const [menuItem] = byText('[role="menuitem"]', item);
  expect(menuItem).toBeDefined();
  await settle(() => {
    menuItem.click();
  });
}

const dialog = () => document.body.querySelector('[role="alertdialog"]');
const button = (text: string) => byText('button', text)[0];

/** Type into the host field. */
async function typeHost(value: string) {
  const input = document.body.querySelector<HTMLInputElement>(
    'input[aria-label="Host name"]',
  );
  expect(input).not.toBeNull();
  await settle(() => {
    // The prototype's setter, past the one React puts on the element.
    Reflect.set(HTMLInputElement.prototype, 'value', value, input);
    input!.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('key menu', () => {
  it('offers Rotate share key (with the key age) and Revoke all sessions', async () => {
    await mountMenu(false);
    await settle(() => {
      document.body
        .querySelector<HTMLElement>('button[title="Keys and sessions"]')!
        .dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
        );
    });
    expect(
      Array.from(document.body.querySelectorAll('[role="menuitem"]')).map(
        (el) => el.textContent,
      ),
    ).toEqual(['Rotate share key (3d)', 'Revoke all sessions']);
  });

  it('rotates the share key only once confirmed', async () => {
    const { rotateKey } = await mountMenu(false);
    await choose('Rotate share key');
    expect(dialog()?.textContent).toContain('Rotate share key?');
    expect(dialog()?.textContent).toContain(
      'sessions and MCP key are not affected',
    );
    expect(rotateKey).not.toHaveBeenCalled();
    await settle(() => {
      button('Rotate share key').click();
    });
    expect(rotateKey).toHaveBeenCalledTimes(1);
  });
});

describe('Revoke all sessions dialog', () => {
  it('revokes just my sessions, and offers no choice to a scoped insider', async () => {
    server.revokeSessions.mockResolvedValue({ target: 'self' });
    await mountMenu(false);
    await choose('Revoke all sessions');
    expect(dialog()?.textContent).toContain('This browser stays signed in.');
    expect(document.body.querySelector('[role="radiogroup"]')).toBeNull();
    await settle(() => {
      button('Revoke sessions').click();
    });
    expect(server.revokeSessions).toHaveBeenCalledWith({ target: 'self' });
    // T9a: the dialog says it is done and points to the new MCP key.
    expect(dialog()?.textContent).toContain('Sessions revoked');
    expect(dialog()?.textContent).toContain(
      'your MCP key, if you had one, was rotated. This browser is still signed in. If you use an MCP client, give it your new key from the Connect page.',
    );
    expect(button('Open the Connect page')).toBeDefined();
    await settle(() => {
      button('Close').click();
    });
    expect(dialog()).toBeNull();
    // The menu and the dialog both block outside pointer events while
    // open; once both are gone the page must be clickable again.
    await settle(undefined, 100);
    expect(document.body.querySelector('[role="menu"]')).toBeNull();
    expect(document.body.style.pointerEvents).toBe('');
  });

  it('lets an unscoped insider revoke every insider once the host is typed', async () => {
    server.revokeSessions.mockResolvedValue({ target: 'all' });
    vi.stubGlobal(
      'location',
      Object.assign({}, window.location, { hostname: HOST }),
    );
    try {
      await mountMenu(true);
      await choose('Revoke all sessions');
      const radios = Array.from(
        document.body.querySelectorAll<HTMLInputElement>('input[type="radio"]'),
      );
      expect(radios.map((r) => [r.value, r.checked])).toEqual([
        ['self', true],
        ['all', false],
      ]);
      // Both choices point to Rotate share key for leaked links.
      const leaked = 'If links may have leaked, use Rotate share key as well.';
      expect(dialog()?.textContent).toContain(leaked);
      await settle(() => {
        radios[1].click();
      });
      expect(dialog()?.textContent).toContain('Every insider is signed out');
      expect(dialog()?.textContent).toContain(leaked);
      expect(dialog()?.textContent).toContain(HOST);
      expect(button('Revoke sessions').hasAttribute('disabled')).toBe(true);
      await typeHost('other.example.com');
      expect(button('Revoke sessions').hasAttribute('disabled')).toBe(true);
      await typeHost(` ${HOST.toUpperCase()} `);
      expect(button('Revoke sessions').hasAttribute('disabled')).toBe(false);
      await settle(() => {
        button('Revoke sessions').click();
      });
      expect(server.revokeSessions).toHaveBeenCalledWith({
        target: 'all',
        confirmHost: ` ${HOST.toUpperCase()} `,
      });
      expect(dialog()?.textContent).toContain(
        "Every insider's sessions have ended, and every existing MCP key was rotated.",
      );
      expect(button('Open the Connect page')).toBeDefined();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('opens on Just for me again after a cancelled All insiders', async () => {
    await mountMenu(true);
    await choose('Revoke all sessions');
    await settle(() => {
      document.body
        .querySelectorAll<HTMLInputElement>('input[type="radio"]')[1]
        .click();
    });
    await settle(() => {
      button('Cancel').click();
    });
    expect(dialog()).toBeNull();
    await choose('Revoke all sessions');
    expect(
      document.body.querySelector<HTMLInputElement>('input[value="self"]')
        ?.checked,
    ).toBe(true);
    expect(
      document.body.querySelector('input[aria-label="Host name"]'),
    ).toBeNull();
  });

  it('shows a failure and stays open', async () => {
    server.revokeSessions.mockRejectedValue(new Error('Config busy'));
    await mountMenu(false);
    await choose('Revoke all sessions');
    await settle(() => {
      button('Revoke sessions').click();
    });
    expect(dialog()?.querySelector('[role="alert"]')?.textContent).toBe(
      'Config busy',
    );
  });
});
