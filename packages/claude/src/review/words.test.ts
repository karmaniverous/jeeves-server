import { describe, expect, it } from 'vitest';

import { commandWordLists } from './words.js';

describe('commandWordLists, heredocs', () => {
  it.each([
    ['cat <<EOF\nbody\nEOF\nnext', [['cat'], ['next']]],
    ['cat <<EOF >f\nbody\nEOF', [['cat', '>f']]],
    ["cat <<'END'\nbody\nEND\nnext", [['cat'], ['next']]],
    ['cat <<\\END\nbody\nEND\nnext', [['cat'], ['next']]],
    ['cat <<EOF\n  EOF\nEOF\nnext', [['cat'], ['next']]],
    ['cat <<-EOF\n\tbody\n\tEOF\nnext', [['cat'], ['next']]],
    ['cat <<EOF\r\nbody\r\nEOF\r\nnext', [['cat'], ['next']]],
    ['cat <<-"X" && cat << Y\na\nX\nb\nY\nz', [['cat'], ['cat'], ['z']]],
    ['cat <<EOF\nnever ends', [['cat']]],
    [
      'git commit -m "read <<EOF"\ngit push',
      [
        ['git', 'commit', '-m', 'read <<EOF'],
        ['git', 'push'],
      ],
    ],
    ['# cat <<EOF\ngit push', [['git', 'push']]],
    [
      'grep x <<<hi\ngit push',
      [
        ['grep', 'x', '<<<hi'],
        ['git', 'push'],
      ],
    ],
    [
      'grep x <<< "$v"\ngit push',
      [
        ['grep', 'x', '<<<', '$v'],
        ['git', 'push'],
      ],
    ],
    [
      'echo $((1<<2))\ngit push',
      [
        ['echo', '$((1<<2))'],
        ['git', 'push'],
      ],
    ],
    ['echo $((1\ngit push', [['echo', '$((1\ngit push']]],
    [
      'echo 1<<2\ngit push',
      [
        ['echo', '1<<2'],
        ['git', 'push'],
      ],
    ],
  ])('reads %j', (command, lists) => {
    expect(commandWordLists(command)).toEqual(lists);
  });
});

describe('commandWordLists, substitutions', () => {
  it.each([
    [
      'echo "$(gh pr ready 3)"',
      [
        ['gh', 'pr', 'ready', '3'],
        ['echo', ''],
      ],
    ],
    ['out=`gh pr ready 3`', [['gh', 'pr', 'ready', '3'], ['out=']]],
    ['`gh pr ready 3`', [['gh', 'pr', 'ready', '3'], ['']]],
    [
      'echo "a `b c` d"',
      [
        ['b', 'c'],
        ['echo', 'a  d'],
      ],
    ],
    [
      'x=$( (cd r && git push) ); y',
      [['cd', 'r'], ['git', 'push'], ['x='], ['y']],
    ],
    ['echo $(a', [['a'], ['echo', '']]],
    ['echo $HOME', [['echo', '$HOME']]],
    ['echo "a\\`b"', [['echo', 'a`b']]],
    ["echo '$(gh pr ready 3)'", [['echo', '$(gh pr ready 3)']]],
    ["echo @'\ngh pr ready 3\n'", [['echo', '@\ngh pr ready 3\n']]],
    ['x=$( (a) b ) c', [['a'], ['b'], ['x=', 'c']]],
  ])('reads %j', (command, lists) => {
    expect(commandWordLists(command)).toEqual(lists);
  });
});

describe('commandWordLists', () => {
  it.each([
    ['git push', [['git', 'push']]],
    ['a; b && c || d | e & f', [['a'], ['b'], ['c'], ['d'], ['e'], ['f']]],
    ['(cd x && y)', [['cd', 'x'], ['y']]],
    ['a\nb', [['a'], ['b']]],
    [`echo "a b" 'c;d' e"f g"h`, [['echo', 'a b', 'c;d', 'ef gh']]],
    [`echo "" ''`, [['echo', '', '']]],
    [`echo "a\\"b\\$c\\\\d\\e"`, [['echo', 'a"b$c\\d\\e']]],
    [`echo "a\\\nb"`, [['echo', 'ab']]],
    [`echo 'a\\b'`, [['echo', 'a\\b']]],
    ['echo a\\ b \\&', [['echo', 'a b', '&']]],
    ['git \\\n push', [['git', 'push']]],
    ['git \\\r\n push', [['git', 'push']]],
    ['echo a#b # c d\nx', [['echo', 'a#b'], ['x']]],
    ['echo # all', [['echo']]],
    ['echo \\', [['echo']]],
    ['echo "a\\', [['echo', 'a']]],
    ['', []],
  ])('reads %j', (command, lists) => {
    expect(commandWordLists(command)).toEqual(lists);
  });

  it.each([
    ['C:\\bin\\gh.exe pr ready', [['C:\\bin\\gh.exe', 'pr', 'ready']]],
    ['echo "a`"b" `;', [['echo', 'a"b', ';']]],
    ['git `\n push', [['git', 'push']]],
    ['git `\r\n push', [['git', 'push']]],
    [
      "$b = @'\nDon't merge\n'@\ngit push",
      [
        ['$b', '=', ''],
        ['git', 'push'],
      ],
    ],
    [
      '$b = @"\nA 5" screen\n"@; gh pr ready 3',
      [
        ['$b', '=', ''],
        ['gh', 'pr', 'ready', '3'],
      ],
    ],
    ["$b = @'\nnever ends", [['$b', '=', '']]],
    ["x@'y'", [['x@y']]],
    ["x@'\ny'", [['x@\ny']]],
    [
      'echo x <<EOF\ngit push',
      [
        ['echo', 'x', '<<EOF'],
        ['git', 'push'],
      ],
    ],
    [
      'echo "$(gh pr ready 3)"',
      [
        ['gh', 'pr', 'ready', '3'],
        ['echo', ''],
      ],
    ],
  ])('reads PowerShell %j', (command, lists) => {
    expect(commandWordLists(command, true)).toEqual(lists);
  });
});
