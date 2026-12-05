/**
 * The public document pages (readme, privacy, terms; #356): their header shows the caller's real auth state, as every other page's does (search, the key menu and the Runner link for an insider; none of them for a visitor), and the page's title as its breadcrumb.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  AuthStatusContext,
  type AuthStatusState,
} from '@/lib/AuthStatusContext';
import {
  createElement,
  MemoryRouter,
  mountComponent,
} from '@/test/reactHarness';

// The frame is what these tests read: the document never arrives.
const server = vi.hoisted(() => ({
  publicContent: vi.fn(() => new Promise(() => undefined)),
}));
vi.mock('@/lib/server', () => ({ server, client: server }));

const { PublicContent } = await import('./PublicContent');

let unmount: () => Promise<void> = () => Promise.resolve();

afterEach(async () => {
  await unmount();
});

/** Mount a public page under an auth status; returns its header. */
async function headerFor(auth: Partial<AuthStatusState>, slug = 'privacy') {
  const value: AuthStatusState = {
    isInsider: false,
    isAdmin: false,
    loaded: true,
    searchEnabled: false,
    rotateKey: () => Promise.resolve(),
    ...auth,
  };
  const page = await mountComponent(
    () =>
      createElement(
        MemoryRouter,
        null,
        createElement(
          AuthStatusContext.Provider,
          { value },
          createElement(PublicContent, { slug }),
        ),
      ),
    {},
  );
  unmount = page.unmount;
  return page.container.querySelector('header') as HTMLElement;
}

/** The titles of the header's controls. */
const titles = (header: HTMLElement) =>
  [...header.querySelectorAll('[title]')].map((el) => el.getAttribute('title'));

const INSIDER_ONLY = [
  'Search (Ctrl+K)',
  'Keys and sessions',
  'Runner Dashboard',
];

describe('a public document page', () => {
  it('shows an insider the header controls every other page shows', async () => {
    const header = await headerFor({
      isInsider: true,
      searchEnabled: true,
      keyCreatedAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
    });
    expect(titles(header)).toEqual(expect.arrayContaining(INSIDER_ONLY));
    expect(header.textContent).toContain('3d');
  });

  it('shows a visitor none of the insider controls', async () => {
    const header = await headerFor({});
    for (const title of INSIDER_ONLY)
      expect(titles(header)).not.toContain(title);
    expect(titles(header)).toContain('README');
  });

  it.each([
    ['privacy', 'Privacy Policy'],
    ['terms', 'Terms of Service'],
    ['readme', 'User Guide'],
  ])('names /%s in its breadcrumb', async (slug, title) => {
    const header = await headerFor({}, slug);
    expect(header.querySelector('nav')?.textContent).toBe(`/${title}`);
    expect(server.publicContent).toHaveBeenCalledWith({ slug });
  });
});
