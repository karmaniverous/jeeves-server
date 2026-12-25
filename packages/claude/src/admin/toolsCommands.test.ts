import { describe, expect, it } from 'vitest';

import { guardedCommands } from './toolsCommands.js';

describe('guardedCommands', () => {
  it.each([
    ['jeeves-tools instance acme destroy', 'destroy'],
    ['jeeves-tools instance acme destroy --snapshots --yes', 'destroy'],
    ['jeeves-tools instance "a, b" destroy', 'destroy'],
    ['jeeves-tools --profile ops --json instance acme destroy', 'destroy'],
    ['jeeves-tools --fleet=vc instance acme restore', 'restore'],
    ['jeeves-tools instance --region us-east-1 acme restore', 'restore'],
    ['jeeves-tools move ./a acme:/b', 'move'],
    ['jeeves-tools fleet init', 'fleet init'],
    ['jeeves-tools fleet vc init --profile admin', 'fleet init'],
    ['jeeves-tools fleet --fleet vc retire', 'fleet retire'],
    ['jeeves-tools fleet all init', 'fleet init'],
    // However it is started.
    ['cd /x && AWS_PROFILE=p /opt/n/bin/jeeves-tools move a b', 'move'],
    ['sudo --unknown v jeeves-tools move a b', 'move'],
    ['timeout 60 jeeves-tools instance acme destroy | tee log', 'destroy'],
    ["bash -lc 'jeeves-tools instance acme destroy'", 'destroy'],
    ['echo "$(jeeves-tools fleet init)"', 'fleet init'],
    ['npx -y @karmaniverous/jeeves-tools@0.13.0 fleet init', 'fleet init'],
    ['npx -p @karmaniverous/jeeves-tools jeeves-tools move a b', 'move'],
    ['npm exec -- jeeves-tools move a b', 'move'],
    ['node dist/cli/jeeves-tools/index.js move a b', 'move'],
    ['npx -p @karmaniverous/jeeves-tools -- jeeves-tools move a b', 'move'],
    [
      'npm exec --package=@karmaniverous/jeeves-tools -- jeeves-tools fleet init',
      'fleet init',
    ],
    ['npx -p jeeves-tools -c "jeeves-tools fleet init"', 'fleet init'],
    ["npm exec --call='jeeves-tools move a b'", 'move'],
    ['pnpm dlx jeeves-tools move a b', 'move'],
    ['yarn jeeves-tools move a b', 'move'],
    ['npx.cmd jeeves-tools move a b', 'move'],
    ['nvm exec 24 jeeves-tools move a b', 'move'],
    ['bun run jeeves-tools move a b', 'move'],
    ['pnpm -C dir jeeves-tools move a b', 'move'],
    ["npx -yc 'jeeves-tools move a b'", 'move'],
    ['npx -- @karmaniverous/jeeves-tools@0.13.0 move a b', 'move'],
    ['aws-vault exec ops -- npx jeeves-tools move a b', 'move'],
    ['aws-vault exec ops -- bash -c "jeeves-tools move a b"', 'move'],
    ["pwsh -Command - <<'E'\n$r = jeeves-tools move a b\nE", 'move'],
    ["pwsh <<'E'\nif ($x) {jeeves-tools move a b}\nE", 'move'],
    ['aws-vault exec ops -- jeeves-tools instance acme destroy', 'destroy'],
    ["bash <<'EOF'\nset -e\njeeves-tools move a b\nEOF", 'move'],
    ['jeeves-tools --profile -h instance acme destroy', 'destroy'],
  ])('sees %s', (command, guarded) => {
    expect(guardedCommands(command, false)).toEqual([guarded]);
  });

  it.each([
    // Help.
    'jeeves-tools instance acme destroy --help',
    'jeeves-tools fleet init -h',
    'jeeves-tools instance help destroy',
    'jeeves-tools fleet help init',
    'jeeves-tools help move',
    // Commands that only read, or that aren't guarded.
    'jeeves-tools',
    'jeeves-tools instance acme status',
    'jeeves-tools instance destroy status',
    'jeeves-tools instance acme config get destroy',
    'jeeves-tools --profile move fleet list',
    'jeeves-tools fleet instances',
    'jeeves-tools copy a b',
    // Text, and other programs.
    'git commit -m "jeeves-tools instance acme destroy"',
    'grep -rn jeeves-tools instance acme destroy',
    'cat <<EOF\njeeves-tools instance acme destroy\nEOF',
    'npm install -g ./jeeves-tools-0.13.0.tgz',
    'npm run move jeeves-tools',
    'npm view @karmaniverous/jeeves-tools move',
    'npm test -w jeeves-tools move',
    'npx -c',
    "bash -c 'cat' <<E\njeeves-tools move a b\nE",
    'grep -c "jeeves-tools move a b" log',
    'node other.js',
    'terraform destroy',
  ])('passes %s', (command) => {
    expect(guardedCommands(command, false)).toEqual([]);
  });

  it.each([
    ['$r = jeeves-tools fleet init --json', ['fleet init']],
    ['$r = npx jeeves-tools fleet init', ['fleet init']],
    ['$r = 1; jeeves-tools --version', []],
  ])('reads what a PowerShell assignment runs: %s', (command, guarded) => {
    expect(guardedCommands(command, true)).toEqual(guarded);
  });

  it.each([
    `jeeves-tools ${'$('.repeat(100_000)}`,
    `a ${'-- '.repeat(20_000)}jeeves-tools move a b`,
  ])("gives nothing for a command it can't read", (command) => {
    expect(guardedCommands(command, false)).toEqual([]);
  });
});
