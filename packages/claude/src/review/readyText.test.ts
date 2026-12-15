import { describe, expect, it } from 'vitest';

import { namesReady } from './readyText.js';
import { readCommands } from './words.js';

/**
 * Whether a Bash command names marking ready, with the commands at the given
 * positions taken as opening a pull request.
 *
 * @param command - The command.
 * @param creating - The positions of the commands that open one.
 * @returns What `namesReady` says.
 */
const check = (command: string, creating: number[]): boolean => {
  const read = readCommands(command, false);
  return namesReady(
    command,
    read,
    read.commands.map((_, index) => creating.includes(index)),
  );
};

describe('namesReady', () => {
  it.each([
    ['echo "gh pr ready"', []],
    ['C; echo "pr ready" | sh', [0]],
    ['C; echo "pr ready" |& sh', [0]],
    ['C; /usr/bin/curl -d ready_for_review', [0]],
    ['C; gh api -f q=ready_for_review', [0]],
    ['C | bash "pr ready"', [0]],
    ['C; echo "$(gh x pr ready)"', [0]],
    ["C; gh api --input - <<'E'\npr ready\nE\n", [0]],
    ["C; <<'E'\npr ready\nE\n", [0]],
    ['C; case x in a) gh pr ready;; esac', [0]],
    ['C; curl -d "pr ready" x', [0]],
    ['C; sudo -u x gh api -f "q=pr ready"', [0]],
    ["q='ready_for_review'; C; gh api -f q=$q", [1]],
    ["C; cat <<'E' > f\nmarkPullRequestReadyForReview\nE\n", [0]],
    ['C; sudo -u x gh api -f q=ready_for_review', [0]],
    [`C; echo "$(gh api --input - <<'E'\npr ready\nE\n)"`, [0]],
  ])('reads %j as naming it', (command, creating) => {
    expect(check(command, creating)).toBe(true);
  });

  it.each([
    ['echo hi', []],
    ['C "pr ready"', [0]],
    ['C; echo "pr ready"', [0]],
    ['x; y "pr ready"', [0]],
    ['C; echo "pr ready" || sh', [0]],
    ['C; echo "pr ready" | tee f', [0]],
    ['C; git commit -m "pr ready"', [0]],
    ['C; git commit -m "ready_for_review"', [0]],
    ["git commit -F - <<'E'; C\nready_for_review\nE\n", [1]],
    ["C; cat > f <<'E'\npr ready\nE\n", [0]],
    ["gh pr create <<'E'\npr ready\nE\n", [0]],
    ['C "$(sh -c x)" "pr ready"', [0]],
    ['C "pr ready" | sh', [0]],
    ['C; # then ready_for_review and pr ready', [0]],
    ["C <<'E'\nready_for_review\nE\n", [0]],
    ["cat <<'E' | C\nready_for_review\nE\n", [1]],
    ['C "ready_for_review"', [0]],
    [`sh -c "$(C 'pr ready')"`, [0]],
  ])('reads %j as not naming it', (command, creating) => {
    expect(check(command, creating)).toBe(false);
  });
});
