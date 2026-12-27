/**
 * `conversationOf(row)`: what of a Claude Code log row belongs to the conversation between a person and Claude. The hooks send only that, and the drain files only that. Kept: what the person writes, Claude's text, Claude's posts, questions and plans (which are tool calls), the person's answers to them (which are tool results), and messages relayed from other sessions. Left out: every other tool call and result, reasoning, subagents, and what Claude Code adds by itself. A row it doesn't recognise is kept. Pure.
 *
 * @packageDocumentation
 */

import {
  answeredSchema,
  type Block,
  type Content,
  type MessageRow,
  messageRowSchema,
  queuedRowSchema,
} from './logRow.js';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** Why a row, or a part of it, is not conversation. */
export type LeftOut =
  | 'subagent'
  | 'tool call'
  | 'tool result'
  | 'reasoning'
  | 'notice'
  | 'system row'
  | 'bookkeeping';

/** What `conversationOf` found. */
export type Conversation =
  | {
      /** Something of the row is conversation. */
      keep: true;
      /** The row to file: the one given, or a copy with the rest left out. */
      row: Record<string, unknown>;
      /** False when the row is kept because its form is not known. */
      recognised: boolean;
    }
  | {
      /** Nothing of the row is conversation. */
      keep: false;
      /** The reason, or the first of several. */
      why: LeftOut;
    };

/** The tools Claude speaks to the person through. */
const SPEAKS =
  /^(?:AskUserQuestion|ExitPlanMode|SendUserMessage|SendUserFile|mcp__.+__(?:post_message|edit_message|post_widget|request_decision|ask_decision))$/;

/**
 * How a tool result begins that passes on a person's words: why they
 * refused the call, or the plan as they changed it.
 */
const WITH_WORDS =
  /^\s*(?:The user doesn't want to proceed with this tool use\.[\s\S]*the user said:|User has approved [\s\S]*(?:\(edited by user\)|as the user edited it:))/;

/** How text begins that Claude Code adds by itself. */
const ADDED =
  /^\s*(?:<task-notification\b|<local-command-(?:stdout|stderr|caveat)>|<bash-(?:stdout|stderr)>|\[Request interrupted by user)/;

/**
 * What Claude Code adds beside a person's words, and nothing else: the code
 * they selected, the file they have open, a terminal or a browser page.
 */
const BESIDE =
  /^\s*(?:(?=<ide_\w+>The user |<(?:terminal name|browser tabGroupId)="|<browser_instruction>)<(ide_selection|ide_opened_file|terminal|browser|browser_instruction)\b(?:(?!<\/\1>)[\s\S])*<\/\1>\s*)+$/;

/** A message passed on from a person or another session, in its envelope. */
const PASSED_ON = /<relay from=|<wake\b[^>]*>[\s\S]*<message\b/;

/** A subagent's final report, delivered as another session's message. */
const HANDED_BACK =
  /<agent-message from="[^"]*">[\s\S]{0,1000}?^\s*\[Subagent hand-back\] The text below is the final report of a subagent/m;

/** The origins Claude Code gives a row, as far as this function knows them. */
const ORIGINS = new Set(['human', 'peer', 'task-notification']);

const textOf = (content: unknown): string =>
  typeof content === 'string'
    ? content
    : Array.isArray(content)
      ? content
          .map((b: unknown) =>
            isRecord(b) && typeof b.text === 'string' ? b.text : '',
          )
          .join('\n')
      : '';

const isHuman = (row: MessageRow): boolean => row.origin?.kind === 'human';

/** Why a block is left out, or `undefined` to keep it. */
const leftOutBlock = (block: Block, row: MessageRow): LeftOut | undefined => {
  if (block.type.endsWith('thinking')) return 'reasoning';
  if (block.type.endsWith('tool_use'))
    return SPEAKS.test(block.name ?? '') ? undefined : 'tool call';
  if (block.type.endsWith('tool_result'))
    return answeredSchema.safeParse(row.toolUseResult).success ||
      WITH_WORDS.test(textOf(block.content))
      ? undefined
      : 'tool result';
  if (row.type === 'user' && BESIDE.test(block.text ?? '')) return 'notice';
  if (row.type === 'user' && !isHuman(row) && ADDED.test(block.text ?? ''))
    return 'notice';
  return undefined;
};

/** Whether a user row's words, as far as they are kept, were added by Claude Code or a subagent. */
const isNotice = (row: MessageRow, content: Content): boolean => {
  if (row.isCompactSummary) return true;
  if (isHuman(row)) return false;
  if (typeof content === 'string' && ADDED.test(content)) return true;
  const text = textOf(content);
  if (row.origin?.kind === 'peer') return HANDED_BACK.test(text);
  if (PASSED_ON.test(text)) return false;
  return row.origin
    ? row.origin.kind === 'task-notification'
    : row.isMeta === true;
};

const known = (row: MessageRow): boolean =>
  row.type === 'assistant' || !row.origin || ORIGINS.has(row.origin.kind);

const fromMessage = (
  given: Record<string, unknown>,
  row: MessageRow,
): Conversation => {
  const { content } = row.message;
  let kept: Content = content;
  if (typeof content !== 'string') {
    const reasons = content.map((block) => leftOutBlock(block, row));
    const first = reasons.find((why) => why !== undefined);
    kept = content.filter((_block, i) => reasons[i] === undefined);
    if (first && kept.length === 0) return { keep: false, why: first };
  }
  const added =
    row.type === 'assistant'
      ? row.isApiErrorMessage === true || row.message.model === '<synthetic>'
      : isNotice(row, kept);
  if (added) return { keep: false, why: 'notice' };
  const { toolUseResult, ...rest } = row;
  // What marks a tool result as a person's words stays with it, so that a
  // second pass over the row finds the same. A tool's own data goes.
  const answered = answeredSchema.safeParse(toolUseResult).success;
  if (kept.length === content.length && (answered || toolUseResult == null))
    return { keep: true, row: given, recognised: known(row) };
  return {
    keep: true,
    row: {
      ...rest,
      ...(answered && { toolUseResult }),
      message: { ...row.message, content: kept },
    },
    recognised: known(row),
  };
};

/** Whether a row holds a message that was sent while Claude was at work. */
const isQueued = (row: Record<string, unknown>): boolean =>
  row.type === 'attachment' &&
  isRecord(row.attachment) &&
  row.attachment.type === 'queued_command';

/** Such a message, as the user row it stands for. */
const fromQueue = (row: Record<string, unknown>): Conversation => {
  const read = queuedRowSchema.safeParse(row);
  if (!read.success) return { keep: true, row, recognised: false };
  const { attachment, ...rest } = read.data;
  const origin =
    attachment.origin ??
    (attachment.commandMode === 'task-notification'
      ? { kind: 'task-notification' }
      : undefined);
  const said = {
    ...rest,
    type: 'user' as const,
    message: { role: 'user', content: attachment.prompt },
    ...(origin && { origin }),
    ...(attachment.isMeta !== undefined && { isMeta: attachment.isMeta }),
  };
  return fromMessage(said, said);
};

/**
 * What of a log row belongs to the conversation.
 *
 * @param row - The row, as parsed from the log.
 * @returns The row to file, whole or in part, or why nothing of it is filed.
 */
export const conversationOf = (row: Record<string, unknown>): Conversation => {
  if (row.type === 'system') return { keep: false, why: 'system row' };
  if (row.isSidechain === true) return { keep: false, why: 'subagent' };
  if (isQueued(row)) return fromQueue(row);
  if (row.type !== 'user' && row.type !== 'assistant')
    return { keep: false, why: 'bookkeeping' };
  const read = messageRowSchema.safeParse(row);
  if (!read.success) return { keep: true, row, recognised: false };
  return fromMessage(row, read.data);
};
