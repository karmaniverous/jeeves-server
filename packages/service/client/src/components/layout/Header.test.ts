/**
 * #299: under a share link the header's breadcrumbs keep the page's auth
 * query, so a crumb followed under an outsider share still opens when
 * refreshed or copied; session browsing gets bare routes.
 */
import { describe, expect, it } from 'vitest';

import { AuthStatusContext } from '@/lib/AuthStatusContext';
import {
  createElement,
  MemoryRouter,
  mountComponent,
} from '@/test/reactHarness';

import { Header } from './Header';

const CRUMBS = [
  { label: 'j', path: 'j' },
  { label: 'docs', path: 'j/docs' },
  { label: 'a.md', path: 'j/docs/a.md' },
];

/** The breadcrumb links' targets with the page at `entry`. */
async function crumbHrefs(entry: string): Promise<string[]> {
  const mounted = await mountComponent(
    (props: { entry: string }) =>
      createElement(
        MemoryRouter,
        { initialEntries: [props.entry] },
        createElement(Header, {
          breadcrumbs: CRUMBS,
          isInsider: false,
          theme: 'light',
          onToggleTheme: () => undefined,
          disableHomeLink: true,
        }),
      ),
    { entry },
  );
  const hrefs = Array.from(
    mounted.container.querySelectorAll('nav a'),
    (a) => a.getAttribute('href') ?? '',
  );
  await mounted.unmount();
  return hrefs;
}

describe('Header page links', () => {
  it('lead to the Connect page by its name, for an insider session (Decision 212)', async () => {
    const mounted = await mountComponent(
      () =>
        createElement(
          MemoryRouter,
          null,
          createElement(
            AuthStatusContext.Provider,
            {
              value: {
                isInsider: true,
                hasSession: true,
                isAdmin: false,
                loaded: true,
                searchEnabled: false,
                rotateKey: () => Promise.resolve(),
              },
            },
            createElement(Header, {
              isInsider: true,
              theme: 'light',
              onToggleTheme: () => undefined,
            }),
          ),
        ),
      {},
    );
    const link = mounted.container.querySelector('a[href="/connect"]');
    expect(link?.getAttribute('aria-label')).toBe('Connect');
    expect(link?.getAttribute('title')).toBe('Connect');
    await mounted.unmount();
  });
});

describe('Header breadcrumbs (#299)', () => {
  it('keep the share query under a share link', async () => {
    expect(
      await crumbHrefs('/browse/j/docs/a.md?k=abc&exp=1700000000&tab=x'),
    ).toEqual([
      '/browse/j?k=abc&exp=1700000000',
      '/browse/j/docs?k=abc&exp=1700000000',
    ]);
  });

  it('send the legacy key as k', async () => {
    expect(await crumbHrefs('/browse/j/docs/a.md?key=old')).toEqual([
      '/browse/j?k=old',
      '/browse/j/docs?k=old',
    ]);
  });

  it('are bare routes when browsing with a session', async () => {
    expect(await crumbHrefs('/browse/j/docs/a.md')).toEqual([
      '/browse/j',
      '/browse/j/docs',
    ]);
  });
});
