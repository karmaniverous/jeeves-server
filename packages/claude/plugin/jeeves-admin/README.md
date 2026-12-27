# Jeeves admin

This plugin is for people who run Jeeves instances and fleets. It carries jeeves-tools and the skills that use it, always at the same version. A Jeeves instance built it from the jeeves-tools its operator installed there.

It brings:

- **The operator skills**, such as `jeeves-admin`: creating, checking, restoring and destroying instances with jeeves-tools.
- **jeeves-tools itself**, as an npm package file in `tools/`. Nobody needs an npm account for it.
- **Hooks**, which need `node` on `PATH`:
  - In a cloud session, the start hook installs the jeeves-tools in `tools/` when that version isn't there. It takes a few seconds, uses no token, and needs npm's registry. jeeves-tools needs Node 24.22.2 or later: when the session's `node` is older, the hook makes the command run on a Node 24 of the plugins' own, which also becomes the session's `node`.
  - On your own computer, it installs nothing. It says when jeeves-tools is missing, another version or there more than once, with the command that fixes it.
  - Either way, it tells Claude which version is ready, or why none is. Ask "Which jeeves-tools version is ready?" In a cloud session it also tells Claude how to sign you in to AWS there: Claude gives you a link to open.
  - It says when the instance serves another version of this plugin.
  - Before a command that runs jeeves-tools' `destroy`, `restore`, `move`, `fleet init` or `fleet retire`, you are asked first, except in bypass-permissions mode. This is a reminder: it doesn't see every way to run one, such as from inside a script. Your AWS permissions and jeeves-tools' own confirmations are the protection.

It holds no secrets and no sign-in: jeeves-tools uses your own AWS profiles.

## Install

Upload the zip to your own claude.ai account (**Customize**, **Plugins**, **Add**, **Upload plugin**), then start a new session. Never upload it for an organisation: every member would get it.

For cloud sessions, also ask Claude to run `jeeves-cloud-setup` (in `jeeves-skills`), which adds what jeeves-tools needs to the environment's setup script. In claude.ai chat the skills load, but nothing there can run jeeves-tools.

## Updates

When a session says the instance serves another version, download the plugin again from the instance's Connect page, upload it as an update to this one, and start a new session.
