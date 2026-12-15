import { describe, expect, it } from 'vitest';

import { commandWordLists, dropHeredocs } from './words.js';

describe('dropHeredocs', () => {
  it.each([
    ['cat <<EOF\nbody\nEOF\nnext', 'cat <<EOF\nnext'],
    ["cat <<'END'\nbody\n  END\nnext", "cat <<'END'\nnext"],
    ['cat <<-"X" && cat << Y\na\nX\nb\nY\nz', 'cat <<-"X" && cat << Y\nz'],
    ['cat <<EOF\nnever ends', 'cat <<EOF'],
    ['echo a\necho b', 'echo a\necho b'],
  ])('reads %j as %j', (command, kept) => {
    expect(dropHeredocs(command)).toBe(kept);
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
    ['echo a#b # c d\nx', [['echo', 'a#b'], ['x']]],
    ['echo # all', [['echo']]],
    ['echo \\', [['echo']]],
    ['', []],
  ])('reads %j', (command, lists) => {
    expect(commandWordLists(command)).toEqual(lists);
  });

  it.each([
    ['C:\\bin\\gh.exe pr ready', [['C:\\bin\\gh.exe', 'pr', 'ready']]],
    ['echo "a`"b" `;', [['echo', 'a"b', ';']]],
    ['git `\n push', [['git', 'push']]],
  ])('reads PowerShell %j', (command, lists) => {
    expect(commandWordLists(command, true)).toEqual(lists);
  });
});
