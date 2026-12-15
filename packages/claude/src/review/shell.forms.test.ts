import { describe, expect, it } from 'vitest';

import { commandActions, NO_ACTIONS } from './shell.js';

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
    'nohup sudo -u git git push',
    'timeout 60 sudo -u git git -C /r push',
    "env -S'git push'",
    'env --split-string=git push',
    "env -u FOO -S 'git push'",
    "env -C /repo -S 'git push origin'",
    "env -iS 'git push'",
    'env -uSSH_AUTH_SOCK git push',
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

  it.each([
    'sudo apt install git',
    'cmd /c',
    'cmd dir',
    'timeout 5',
    'env -i',
    'sudo A=1 echo git push',
    "env A=1 git commit -S -m 'git push'",
  ])('reads %j as no push', (command) => {
    expect(commandActions(command, true).pushes).toBe(false);
  });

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

  it('reads a pull request opened through env and curl as a create', () => {
    expect(
      commandActions(
        `env TOKEN=x curl -s -S -X POST https://api.github.com/repos/o/r/pulls -d '{"title":"t"}'`,
      ).creates,
    ).toBe(true);
  });

  it.each([
    "gh pr create --draft --title t --body-file - <<'EOF'\nThen run gh pr ready when done\nEOF",
    "cat <<'EOF' | gh pr create --draft --title t --body-file -\nThen gh pr ready\nEOF",
    "<<'EOF' gh pr create --draft --body-file -\nThen gh pr ready\nEOF",
    "cat > /tmp/b.md <<'EOF'\nAfter review, run gh pr ready.\nEOF\ngh pr create --draft -F /tmp/b.md",
    "cat <<'EOF' > /tmp/b.md && gh pr create --draft -F /tmp/b.md\ngh pr ready\nEOF",
    "cat <<'EOF' | sed 's/x/y/' | gh pr create --draft -F -\ngh pr ready\nEOF",
    "cat <<'EOF' || gh pr create --draft -F -\ngh pr ready\nEOF",
    'body=\'After review, run gh pr ready.\'\ngh pr create --draft --body "$body"',
    "git commit -m 'Run gh pr ready after review' && gh pr create --draft --fill",
    'git add -A && git commit -m "ci: run checks on ready_for_review events" && gh pr create --draft --fill',
    'sudo git commit -m "markPullRequestReadyForReview" && gh pr create --draft --fill',
    "git commit -F - <<'EOF' && gh pr create --draft --fill\nci: run on ready_for_review\nEOF",
    'gh pr create --draft --fill\n# after review: gh pr ready',
    '# after review: gh pr ready\ngh pr create --draft --fill',
  ])(
    'leaves out text that cannot act on GitHub beside a create in %j',
    (command) => {
      expect(commandActions(command)).toEqual({ ...NO_ACTIONS, creates: true });
    },
  );

  it.each([
    "gh pr create --title t --body-file - <<'EOF' && gh pr ready\nbody\nEOF",
    "gh pr create --draft --fill && cat <<'EOF' | bash\ngh pr ready\nEOF",
    "gh pr create --draft --fill && cat <<'EOF' |& sed s/x/y/ | sh\ngh pr ready\nEOF",
    "gh pr create --draft --fill && sh <<'EOF'\ngh pr ready\nEOF",
    "cat <<'EOF' | gh pr create -F - && gh pr ready\nbody\nEOF",
  ])(
    'reads %j, ready text a shell runs beside a create, as marking ready',
    (command) => {
      expect(commandActions(command).marksReady).toBe(true);
    },
  );

  it('reads ready text in a heredoc no command takes as marking ready', () => {
    expect(commandActions("<<'EOF'\ngh pr ready\nEOF")).toEqual({
      ...NO_ACTIONS,
      marksReady: true,
    });
  });

  it('reads ready text in a heredoc body as marking ready when nothing opens a pull request', () => {
    expect(
      commandActions("cat > /tmp/b.md <<'EOF'\ngh pr ready\nEOF").marksReady,
    ).toBe(true);
  });

  it('reads a PowerShell GraphQL query in a variable beside a create as marking ready', () => {
    expect(
      commandActions(
        `$q = @'\nmutation { markPullRequestReadyForReview(input: {pullRequestId: "X"}) { clientMutationId } }\n'@\ngh pr create --draft --fill\ngh api graphql -f query=$q`,
        true,
      ).marksReady,
    ).toBe(true);
  });

  it.each([
    "$body = @'\nAfter review, run gh pr ready.\n'@\ngh pr create --draft --title t --body $body",
    "@'\nAfter review, run gh pr ready.\n'@ | Set-Content body.md\ngh pr create --draft --title t --body-file body.md",
    'gh pr create --draft --fill\n# after review: gh pr ready',
  ])('leaves out a PowerShell PR body beside a create in %j', (command) => {
    expect(commandActions(command, true)).toEqual({
      ...NO_ACTIONS,
      creates: true,
    });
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
    `gh pr create --body "$(cat <<'EOF'\nbody\nEOF\n)" && gh api graphql -F query=@q -f op=markPullRequestReadyForReview`,
    `gh pr create --draft --fill && gh api graphql --input - <<'EOF'\n{"query":"mutation { markPullRequestReadyForReview(input:{}) { clientMutationId } }"}\nEOF`,
    `gh pr create --draft --fill && curl -X POST https://api.github.com/graphql -d @- <<'EOF'\n{"query":"mutation { markPullRequestReadyForReview }"}\nEOF`,
    'gh pr create --draft --fill && bash -c "$(cat <<\'EOF\'\ngh pr ready\nEOF\n)"',
    'gh pr create --draft --fill && echo ready_for_review',
    `q='mutation { markPullRequestReadyForReview(input: {pullRequestId: "X"}) { clientMutationId } }'\ngh pr create --draft --fill && gh api graphql -f query="$q"`,
  ])(
    'reads %j, ready text chained after a create, as marking ready',
    (command) => {
      expect(commandActions(command).marksReady).toBe(true);
    },
  );
});
