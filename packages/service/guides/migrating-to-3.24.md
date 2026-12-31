---
title: Migrating to 3.24
---

# Migrating to 3.24

What changes for existing installations in jeeves-server 3.24.0.

## Before you restart: check the config with the new version

Install the new version, and before you restart the server run:

```bash
jeeves-server config validate -c <path to config.json>
```

It says whether 3.24 can load your config, and warns about scopes that don't do what they seem to. If it finds an error, correct it before the restart: until then the server doesn't start.

## A `scopes` list can't mix names and paths

A list such as `"scopes": ["engineering", "/d/x/**"]` is now refused, for insiders, keys and `outsiderPolicy`. Until now the server kept the names and dropped the paths, without a message. Where the named scopes have only a `deny`, no `allow` was left, and that means everything:

| `scopes`, where `no-secrets` is `{ "deny": ["/d/secrets/**"] }` | What it gave until now |
| --- | --- |
| `["no-secrets", "/d/docs/**"]` | Everything except `/d/secrets`, and not only `/d/docs` |
| `{ "allow": ["/d/docs/**"], "deny": ["/d/secrets/**"] }` | `/d/docs`, as was meant |

Beside a named scope with an `allow`, the dropped path meant less access than was written. So check what each such person or key should reach, and may have reached until now.

The error names the entry and shows the object to write instead: one with everything in it, as in the second row. Don't move the paths to the entry's own `allow` without looking: it wins over what a named scope denies. The object works in 3.23 too, so you can correct the config beforehand.

Lists of names alone or paths alone are read as before.

## A `deny` on `/runner` now counts

Until now scopes had no effect on the Runner page. Now a `deny` directly in a person's own entry closes it to them, and with a level it keeps them from running, enabling and disabling jobs. Look for insiders whose own `deny` covers `/runner`, which a wide one such as `/**` does: they lose the page. Everyone else keeps it, whatever their scopes.

A `deny` that names `/runner` or `/event` inside `scopes`, or in a named scope, has no effect. The start-up log and `config validate` name each one. See [Setup & Configuration → Runner and events](./setup.md#runner-and-events).

## Scopes can have levels

This is new, and nothing changes until you use it: an entry of an `allow` or `deny` list can be `{ "path": "/d/docs/**", "level": "read" }`, for someone who may read a folder and not change it. See [Setup & Configuration → Levels](./setup.md#levels).

**Before you go back to an older version, take the levels out.** 3.23 doesn't know them and doesn't start with such an entry. A path alone gives everything there, so think about who should keep it.

## For programs that call the API

- `fileMutate` also answers `previousSha256` and `sha256`: the file's hash before and after the change.
- `authStatus` takes `check`, and `browse`, `drives` and `fileContent` answer `level` to a caller whose scopes have levels. See [API & Integration](./api-integration.md).
- A 403 `SERVER_OUT_OF_SCOPE` can have another message, which names the missing level. Go by the code, as before.
