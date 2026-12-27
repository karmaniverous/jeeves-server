/**
 * Makes Claude Code log rows, and parts of them, for the tests of `conversationOf`.
 *
 * @packageDocumentation
 */

export const user = (content: unknown, over: object = {}) => ({
  type: 'user',
  uuid: 'u1',
  message: { role: 'user', content },
  ...over,
});
export const claude = (content: unknown, over: object = {}) => ({
  type: 'assistant',
  uuid: 'a1',
  message: { role: 'assistant', model: 'claude-x', content },
  ...over,
});
export const text = (t: string) => ({ type: 'text', text: t });
export const result = (content: unknown) => ({ type: 'tool_result', content });
export const from = (kind: string, isMeta?: boolean) => ({
  origin: { kind },
  ...(isMeta && { isMeta }),
});
