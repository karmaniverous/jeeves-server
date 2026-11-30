/**
 * #298: the Event link comes from `eventLink` (signed with the admin's own
 * key) with the menu's expiry and never depth or directories; page and raw
 * links still come from a share of the path. Absolute URLs are copied.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const server = vi.hoisted(() => ({ share: vi.fn(), eventLink: vi.fn() }));
vi.mock('./server', () => ({ server }));

const { copyShareLink } = await import('./copyLink');

const writeText = vi.fn();
const NOW = 1_700_000_000_000;
const DEEP = { expiry: '24h', depth: 2, dirs: true };

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  server.share.mockResolvedValue({ url: '/browse/j/a.md?k=pk&exp=1' });
  server.eventLink.mockResolvedValue({ url: '/event?k=ek', exp: null });
  writeText.mockReset();
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('copyShareLink (#298)', () => {
  it('copies the Event link the server signs, with the expiry only', async () => {
    await copyShareLink('/j/a.md', DEEP, 'event', true);
    expect(server.eventLink).toHaveBeenCalledWith({
      expiry: String(NOW + 86_400_000),
    });
    expect(server.share).not.toHaveBeenCalled();
    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/event?k=ek`,
    );
  });

  it('asks for a non-expiring Event link when the menu says never', async () => {
    await copyShareLink('/j/a.md', { ...DEEP, expiry: '' }, 'event');
    expect(server.eventLink).toHaveBeenCalledWith({});
  });

  it('copies a page link from a share of the path, depth included', async () => {
    await copyShareLink('/j/a.md', DEEP, 'page');
    expect(server.share).toHaveBeenCalledWith({
      path: '/j/a.md',
      expiry: String(NOW + 86_400_000),
      depth: 2,
      dirs: true,
    });
    expect(server.eventLink).not.toHaveBeenCalled();
    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/browse/j/a.md?k=pk&exp=1`,
    );
  });

  it('fails when the server returns no URL', async () => {
    server.eventLink.mockResolvedValue({ url: '', exp: null });
    await expect(copyShareLink('/j/a.md', DEEP, 'event')).rejects.toThrow(
      'No URL returned',
    );
    expect(writeText).not.toHaveBeenCalled();
  });
});
