import { describe, expect, it } from 'vitest';

import { commandActions, NO_ACTIONS } from './shell.js';

describe('commandActions', () => {
  it.each([
    ['gh pr create --title t --body b', true],
    ['gh pr create --draft --title t', false],
    ['gh pr create -d -t t', false],
    ['git push -u origin x && gh pr create --fill', true],
    ['C:\\bin\\gh.exe pr create --fill', true],
    [`gh api repos/o/r/pulls -f title=t -f head=x -f base=main`, true],
    [`gh api repos/o/r/pulls -f title=t -F draft=true`, false],
    [`gh api -X POST repos/o/r/pulls --input body.json`, false],
    [
      `curl -X POST https://api.github.com/repos/o/r/pulls -d '{"title":"t"}'`,
      true,
    ],
    [
      `curl https://api.github.com/repos/o/r/pulls --json '{"draft": true}'`,
      false,
    ],
    [`curl https://api.github.com/repos/o/r/pulls -d @body.json`, false],
  ])('reads %s as opening a pull request (ready: %s)', (command, ready) => {
    expect(commandActions(command)).toMatchObject({
      creates: true,
      createsReady: ready,
    });
  });

  it.each([
    'gh api repos/o/r/pulls',
    'gh api repos/o/r/pulls?state=open --jq .[].number',
    'gh api -X GET repos/o/r/pulls -f state=open',
    'gh api repos/o/r/pulls/12/comments -f body=x',
    'curl https://api.github.com/repos/o/r/pulls',
    'gh pr list',
    'echo gh pr create',
  ])('reads %s as not opening one', (command) => {
    expect(commandActions(command).creates).toBe(false);
  });

  it.each([
    'gh pr ready 12',
    'gh pr ready',
    'gh api -X POST repos/o/r/pulls/12/ccr/ready_for_review',
    'gh api repos/o/r/pulls/12/ready_for_review -f x=y',
    `gh api graphql -f query='mutation { markPullRequestReadyForReview(input: {pullRequestId: "P"}) { clientMutationId } }'`,
    'curl -X POST https://api.github.com/repos/o/r/pulls/12/ready_for_review',
  ])('reads %s as marking one ready', (command) => {
    expect(commandActions(command).marksReady).toBe(true);
  });

  it.each([
    'gh pr ready 12 --undo',
    'gh api repos/o/r/pulls/12/ccr/ready_for_review',
    'gh api -X POST repos/o/r/pulls/12/ccr/convert_to_draft',
    'echo ready_for_review',
  ])('reads %s as not marking one ready', (command) => {
    expect(commandActions(command).marksReady).toBe(false);
  });

  it.each([
    'git push',
    'git push -u origin feature/x',
    'git -C /repo push',
    'git -c core.sshCommand=ssh --no-pager push origin x',
    'npm test && git push',
    '/usr/bin/git push',
  ])('reads %s as a push', (command) => {
    expect(commandActions(command).pushes).toBe(true);
  });

  it.each([
    'git commit -m "push the fix"',
    'git status',
    'echo git push',
    'git stash push',
    'gitpush',
  ])('reads %s as no push', (command) => {
    expect(commandActions(command).pushes).toBe(false);
  });

  it('reads the flags of each program apart', () => {
    expect(
      commandActions('gh pr create --fill; echo --draft').createsReady,
    ).toBe(true);
  });

  it('reads an unrelated command as nothing', () => {
    expect(commandActions('npm run lint')).toEqual(NO_ACTIONS);
  });
});

describe('commandActions, the first word', () => {
  it.each([
    ['(cd repo && git push)', 'pushes'],
    ['GH_TOKEN=x gh pr ready 3', 'marksReady'],
  ] as const)('reads %s by its program', (command, action) => {
    expect(commandActions(command)[action]).toBe(true);
  });
});
