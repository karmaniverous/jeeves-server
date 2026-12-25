---
name: jeeves-status
description: Report whether each connected Jeeves server is reachable, who is signed in and at what permission level, and whether the installed Jeeves plugins match the versions each instance serves. Use when the user runs it or asks whether Jeeves is connected or up to date.
---

# Jeeves status

Report on every Jeeves server this session can call, then stop. Never change anything: no installs, no sign-ins, no settings.

A Jeeves server is any MCP server with tools whose names end in `server_status` and `server_auth_status`, whatever their prefix.

## For each Jeeves server

1. Call `server_status`. Report the server's version and health, and its `claude` object when it has one: the public host, the marketplace URL, and the versions of the instance's plugin (`claude.plugin`) and of `jeeves-skills` (`claude.skills`) that it serves. Without a `claude` object, say nothing about plugin versions for that server.
2. Call `server_auth_status`. Report the insider signed in, `via` (an MCP key or a grant), the client, and the permission level.
3. If the session started with a notice that an update is available, repeat it.

## Installed plugins

Where a shell can run `claude plugin list --json`, run it and compare, for each server with a `claude` object:

- the installed plugin named `claude.plugin.name` against `claude.plugin.version`;
- the installed `jeeves-skills` against `claude.skills.version`. This is the only update notice `jeeves-skills` gets.

**`jeeves-admin`:** when the list has a plugin of that name, report its version against `claude.admin.version` from the instance it came from (`publicHost` in the `hooks/instance.json` of its install folder says which). When they differ, the fix is to download it again from that instance's Connect page, upload it as an update, and start a new session. A `claude` object without `admin` means the instance doesn't offer it now. Then report the jeeves-tools found: `jeeves-tools --version`, against the version the plugin carries, which is its own version up to the `+`; say so when the command is missing, or when `which -a jeeves-tools` (`where jeeves-tools` on Windows) lists more than one. When `jeeves-admin` isn't installed, say nothing about it, even if an instance serves it.

From the same list, report:

- **Two loaded copies of one instance's plugin:** information when one of them is required by the organisation; a warning when their versions differ. Read the `synced-plugin-shadowed` note, not `enabled`.
- **A synced copy shadowed by a marketplace or setup-script install:** information. This is the recommended setup.
- **A second copy of the same name that Claude Code lists as not loaded, "which is used instead"** (for example `jeeves-skills` uploaded from two instances): information, not an error.
- **A copy required by the organisation that is older than the version its instance serves:** say so, since nothing else will.

Where `claude plugin list` doesn't exist (chat, Cowork), report the servers alone.

## Two servers for one host

If two Jeeves servers report the same `claude.publicHost`, say so: two connections to one instance.

## Output

One block per instance, headed by its public host (or the server's name when it has no `claude` object): the version and health, the sign-in, and the plugin checks. End with anything that needs the user's action.
