/**
 * `loadOrCreateMcpKey` (Decision 35; next-mcp.md, MCP page): it reads the key before creating one, and gives up after three creates that meet another config write (409), rethrowing the 409. The server is a set of mocks.
 */
import { ServerError } from '@karmaniverous/jeeves-server-sdk';
import { afterEach, describe, expect, it, vi } from 'vitest';

const server = vi.hoisted(() => ({ mcpKey: vi.fn(), mcpKeyCreate: vi.fn() }));
vi.mock('@/lib/server', () => ({ server, client: server }));

const { loadOrCreateMcpKey } = await import('./useMcpKey');

afterEach(() => {
  vi.clearAllMocks();
});

const empty = { key: null, createdAt: null, url: null };

describe('loadOrCreateMcpKey', () => {
  it('returns an existing key without creating one', async () => {
    const existing = { key: 'k', createdAt: 't', url: null };
    server.mcpKey.mockResolvedValue(existing);
    await expect(loadOrCreateMcpKey(0)).resolves.toBe(existing);
    expect(server.mcpKeyCreate).not.toHaveBeenCalled();
  });

  it('gives up after three conflicts and rethrows the 409', async () => {
    server.mcpKey.mockResolvedValue(empty);
    server.mcpKeyCreate.mockRejectedValue(
      new ServerError({
        status: 409,
        code: 'SERVER_CONFLICT',
        message: 'Config file is being changed by another write',
      }),
    );
    await expect(loadOrCreateMcpKey(0)).rejects.toMatchObject({
      code: 'SERVER_CONFLICT',
    });
    expect(server.mcpKeyCreate).toHaveBeenCalledTimes(3);
    expect(server.mcpKey).toHaveBeenCalledTimes(3);
  });

  it('rethrows any other failure at once', async () => {
    server.mcpKey.mockResolvedValue(empty);
    server.mcpKeyCreate.mockRejectedValue(
      new ServerError({ status: 500, code: 'SERVER_INTERNAL', message: 'x' }),
    );
    await expect(loadOrCreateMcpKey(0)).rejects.toMatchObject({
      code: 'SERVER_INTERNAL',
    });
    expect(server.mcpKeyCreate).toHaveBeenCalledTimes(1);
  });
});
