import { describe, expect, it } from 'vitest';

import { commandActions, NO_ACTIONS } from './shell.js';

describe('commandActions', () => {
  it.each([
    ['gh pr create --title t --body b', true],
    ['gh pr create --draft --title t', false],
    ['gh pr create -d -t t', false],
    ['git push -u origin x && gh pr create --fill', true],
    ['/c/bin/gh.exe pr create --fill', true],
    ['GH pr create --fill', true],
    [`gh api repos/o/r/pulls -f title=t -f head=x -f base=main`, true],
    [`gh api repos/o/r/pulls -f title=t -F draft=true`, false],
    [`gh api --method=POST repos/o/r/pulls`, true],
    [`gh api repos/o/r/pulls -f`, true],
    [`gh api -X POST repos/o/r/pulls --input body.json`, true],
    [
      `curl -X POST https://api.github.com/repos/o/r/pulls -d '{"title":"t"}'`,
      true,
    ],
    [
      `curl https://api.github.com/repos/o/r/pulls --json '{"draft": true}'`,
      false,
    ],
    [`curl https://api.github.com/repos/o/r/pulls -d @body.json`, true],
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
    'gh repo view',
    'gh',
    'then',
    'gh api --method=GET repos/o/r/pulls -f state=open',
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
    'gh api -X POST repos/o/r/pulls/12/ccr/convert_to_draft',
    'gh pr comment 3 --body "mark the PR ready"',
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
    ['npm test & git push', 'pushes'],
    ['if true; then git push; fi', 'pushes'],
    ['for b in a; do gh pr ready 3; done', 'marksReady'],
    ['time git push', 'pushes'],
    ['git \\\n  push', 'pushes'],
    [
      'gh api graphql -f query=\'\n  mutation {\n    markPullRequestReadyForReview(input: {pullRequestId: "P"}) { clientMutationId }\n  }\'',
      'marksReady',
    ],
  ] as const)('reads %s by its program', (command, action) => {
    expect(commandActions(command)[action]).toBe(true);
  });
});

describe('commandActions, text that is not a command', () => {
  it.each([
    `gh pr comment 3 --body "run git push; then git push"`,
    `git commit -m 'fix: git push; git push'`,
    `git commit -F - <<'EOF'\nfix\n\ngit push\nEOF`,
    `cat > notes.md <<EOF\n(cd x && git push)\nEOF\necho done`,
    `echo ok # git push`,
  ])('reads %s as nothing it gates', (command) => {
    expect(commandActions(command)).toEqual(NO_ACTIONS);
  });

  it.each([
    `gh pr comment 3 --body "run gh pr ready 3"`,
    `git commit -m 'fix: gh pr ready'`,
    'gh api repos/o/r/pulls/12/ccr/ready_for_review',
    'echo markPullRequestReadyForReview',
    'gh pr ready 3 --undo; gh pr ready 3',
  ])('reads %s as marking ready, by its text', (command) => {
    expect(commandActions(command)).toEqual({
      ...NO_ACTIONS,
      marksReady: true,
    });
  });

  it('reads a command after a heredoc', () => {
    expect(
      commandActions(`git commit -F - <<EOF\nmsg\nEOF\ngit push`).pushes,
    ).toBe(true);
  });

  it('opens a ready PR whose body names a draft flag', () => {
    expect(
      commandActions(`gh pr create --title t --body "add --draft support"`)
        .createsReady,
    ).toBe(true);
  });
});

describe('commandActions, PowerShell', () => {
  it.each([
    [`& "C:\\Program Files\\GitHub CLI\\gh.exe" pr ready 3`, 'marksReady'],
    ['C:\\bin\\GH.EXE pr create --fill', 'createsReady'],
    ['git `\n  push', 'pushes'],
  ] as const)('reads %s by its program', (command, action) => {
    expect(commandActions(command, true)[action]).toBe(true);
  });

  it('reads a backtick-escaped quote as text', () => {
    expect(
      commandActions('git commit -m "say `"git push`""', true).pushes,
    ).toBe(false);
  });
});

describe('commandActions, nested commands and wrappers', () => {
  it.each([
    [
      'git commit -m "docs: read <<EOF bodies"\ngit push\ngh pr ready 3',
      'marksReady',
    ],
    ['# example: cat <<EOF\ngh pr ready 3', 'marksReady'],
    ['grep x <<<hi\ngit push && gh pr ready 3', 'pushes'],
    ['echo $((1<<2))\ngh pr ready 3', 'marksReady'],
    ['echo "$(gh pr ready 3)"', 'marksReady'],
    ['out=`gh pr ready 3`', 'marksReady'],
    ['`gh pr ready 3`', 'marksReady'],
    ["bash -c 'git push'", 'pushes'],
    ["bash -c 'echo `gh pr ready 3`'", 'marksReady'],
    ["sh -lc 'gh pr ready 3'", 'marksReady'],
    ["eval 'gh pr ready 3'", 'marksReady'],
    ["pwsh -NoProfile -Command 'git push'", 'pushes'],
    ['env GH_TOKEN=x gh pr ready 3', 'marksReady'],
    ['sudo -E git push', 'pushes'],
    ['echo 3 | xargs gh pr ready', 'marksReady'],
    ['git --git-dir .git push', 'pushes'],
    ['git --work-tree w --namespace n push', 'pushes'],
    [
      'curl -X POST https://ghe.example.com/api/v3/repos/o/r/pulls -d x',
      'creates',
    ],
  ] as const)('reads %j', (command, action) => {
    expect(commandActions(command)[action]).toBe(true);
  });

  it.each([
    ["$b = @'\nDon't merge yet\n'@\ngit push; gh pr ready 3", 'marksReady'],
    ['$b = @"\nA 5" screen\n"@\ngit push', 'pushes'],
    ["iex 'gh pr ready 3'", 'marksReady'],
    ["powershell -c 'git push'", 'pushes'],
    ["iex 'C:\\bin\\gh.exe pr ready 3'", 'marksReady'],
  ] as const)('reads PowerShell %j', (command, action) => {
    expect(commandActions(command, true)[action]).toBe(true);
  });

  it.each([
    'gh api repos/o/r/issues/3/comments -f body=https://api.github.com/repos/o/r/pulls',
    'bash -c',
    'bash script.sh',
    'pwsh -File x.ps1',
  ])('reads %j as opening nothing', (command) => {
    expect(commandActions(command)).toEqual(NO_ACTIONS);
  });

  it('reads a heredoc body as text', () => {
    expect(commandActions('cat <<\\EOF\ngit push\nEOF')).toEqual(NO_ACTIONS);
  });
});

describe('commandActions, wrappers with values and other shells', () => {
  it.each([
    'sudo -u root git push',
    'sudo -u git git -C /srv/r push',
    'sudo --chdir /srv/r git push',
    'exec -a name git push',
    'xargs --max-chars 100 git push',
    "env -S 'git push'",
    'xargs -I{} echo git push {}',
    'nice -n 5 git push',
    'echo x | xargs -n 1 git push',
    'timeout 60 git push',
    'env -u VAR git push',
    'function f { git push; }; f',
    'coproc git push',
    'echo "$(echo $(( (1+2))) ; git push )"',
  ])('reads %j as a push', (command) => {
    expect(commandActions(command).pushes).toBe(true);
  });

  it.each([
    "Invoke-Expression -Command 'git push'",
    "pwsh -Com 'git push'",
    'cmd /c "git push"',
    'CMD /K git push',
    '1 | ForEach-Object { git push }',
  ])('reads PowerShell %j as a push', (command) => {
    expect(commandActions(command, true).pushes).toBe(true);
  });

  it.each(['sudo apt install git', 'cmd /c', 'cmd dir', 'timeout 5'])(
    'reads %j as no push',
    (command) => {
      expect(commandActions(command, true).pushes).toBe(false);
    },
  );

  it.each([
    ['eval '.repeat(20) + 'true'],
    ['eval '.repeat(2000) + 'true'],
    ['$('.repeat(5000) + 'true' + ')'.repeat(5000)],
  ])(
    'reads a command nested too deep as pushing and marking ready',
    (command) => {
      expect(commandActions(command)).toMatchObject({
        marksReady: true,
        pushes: true,
      });
    },
  );
});

describe('commandActions, the text check', () => {
  it('reads a pull request opened with ready text in its body by its words', () => {
    expect(
      commandActions(
        `gh pr create --draft --body "$(cat <<'EOF'\nRun gh pr ready after ready_for_review\nEOF\n)"`,
      ),
    ).toEqual({ ...NO_ACTIONS, creates: true });
  });

  it('leaves out the text of each of several creates', () => {
    expect(
      commandActions(
        `gh pr create -b "pr ready" && gh pr create -b "pr ready" -t a-long-title-here`,
      ).marksReady,
    ).toBe(false);
  });

  it('reads a search for ready text as marking ready', () => {
    expect(commandActions('grep -rn ready_for_review .github').marksReady).toBe(
      true,
    );
  });

  it.each([
    'gh pr create --draft --fill && gh pr ready',
    "gh pr create --draft --fill && bash <<'EOF'\ngh pr ready\nEOF",
    'gh pr create --draft --fill && echo "gh pr ready 5" | bash',
    `gh pr create --body "$(cat <<'EOF'\nbody\nEOF\n)" && echo ready_for_review`,
  ])(
    'reads %j, ready text chained after a create, as marking ready',
    (command) => {
      expect(commandActions(command).marksReady).toBe(true);
    },
  );
});
