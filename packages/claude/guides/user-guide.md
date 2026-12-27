---
title: User Guide
---

# Jeeves for Claude: user guide

Each Jeeves instance serves two Claude plugins: its own, `jeeves-<instance>` (the instance's MCP server, its hooks and the read-only `researcher`), and `jeeves-skills` (every Jeeves skill and the PR review hooks, the same from every instance). Install one `jeeves-<instance>` for each instance you use, and one `jeeves-skills` for all of them. An instance may also offer a third, [`jeeves-admin`](#jeeves-admin), to the people who run instances with jeeves-tools.

- **`jeeves-<instance>`** brings the instance's connector (its MCP tools, signed in as you), hooks that tell Claude what the corpus holds, ask you before a delete, move or rename, and send your transcripts only when you turn sharing on, and the read-only `researcher` agent.
- **`jeeves-skills`** brings the Jeeves skills (`jeeves-corpus-gateway`, `jeeves-status`, `jeeves-record`, `jeeves-cloud-setup`, and engineering and spec practice) and the [PR review hooks](#pr-review-hooks). It is the same from every instance.

The instance's **Connect** page, under **Claude**, has both as `.zip` downloads, this instance's marketplace, and a short form of the setups below.

## Choose your setup

| You are | You install | Transcripts |
| --- | --- | --- |
| [A Team or Enterprise Owner](#a-team-or-enterprise-owner) | Both zips for the organisation, and the organisation's connector | Each member's choice |
| [A Team or Enterprise member](#a-team-or-enterprise-member) | Whatever the Owner gave you, or both zips for yourself | Your choice |
| [On your own plan, with transcripts](#on-your-own-plan-with-transcripts) | Both zips | Yes |
| [On your own plan, without transcripts](#on-your-own-plan-without-transcripts) | A connector you add by hand, and `jeeves-skills` alone | Never |

Whichever you are, set up your [cloud environments](#cloud-environments) too if you use cloud sessions, your Default environment first.

### A Team or Enterprise Owner

1. **Upload both zips** for everyone: Organization settings, **Plugins & skills**, **Add**, **Upload a plugin**. The first upload makes a marketplace; put the second in the same one (**Add to an existing marketplace**). Uploads are limited to 200 MB; each zip is about 0.1 MB.
2. **Choose each plugin's default access** (the **Inventory** tab, the plugin's menu, **Default access**):
   - **Required:** every member has it, always on; they can't turn it off. It also syncs into the Claude Code of each member signed in with their Claude account, where it can't be disabled.
   - **Installed by default:** every member has it and can turn it off. It syncs into Claude Code too.
   - **Available to install:** members find it on the plugins page and add it themselves.
   - **Not available:** hidden.

   Give both plugins the same access. Either required or available works: a required copy can't be shadowed by a member's own marketplace install, but its settings can still be set (`claude plugin configure jeeves-<instance>@synced`), so members can share transcripts from it.

3. **Add the connector for the organisation.** On a Team or Enterprise plan, a plugin's connector always belongs to the organisation, never to one member, whoever installed the plugin; only an Owner (or, on Enterprise, a role that manages the organisation's libraries) can add it. Open the plugin from **Customize**, **Plugins**, and add its connector under **Connectors** if it shows **Not added**. Don't add a separate custom connector to the instance as well: members would get the instance twice. Adding it signs no one in: every member, the Owner included, then connects it with their own sign-in, and works within their own scopes.
4. **Shared cloud environments** (Organization settings, **Cloud environments**) need the same setup as anyone's ([Cloud environments](#cloud-environments)). Their variables and network secret apply to every member's sessions, and the secret is one insider's MCP key. Every session there can download whatever that insider may read, so use an insider whose scopes cover only what every member may read, never an administrator. Replace it when that insider leaves or their key is rotated. Members' Default environments are their own, so each member sets theirs up. If you set an organisation default environment (Organization settings, **Claude Code**), members' sessions start there until they pick their own; if you turn personal environments off (which needs that default), members' sessions run on the shared ones only.
5. **Updates:** when the instance's dashboard shows a new version, upload the new zip with the same plugin name. It becomes a new version, and members get it automatically. Earlier versions are kept, and you can go back to one.
6. Then follow the member's steps for yourself.

### A Team or Enterprise member

1. **Get both plugins** in **Customize**, **Plugins**. A required or installed-by-default plugin is already there; an available one, select and **Add**. If your organisation offers neither, upload both zips yourself (**Add**, **Upload plugin**): they install for you alone, but their connector still has to be added by an Owner for the organisation, as on every Team or Enterprise plan. Ask one.
2. **Sign in to the connector.** Having the plugin isn't enough: until you connect, Claude has the skills but can't reach the instance. In **Customize**, **Connectors**, find `jeeves-<instance>`, the custom connector at the instance's host, select **Connect**, sign in to the instance, and choose what Claude may do (`read`, `write` or `destructive`).
3. **Claude Code on your computer:** signed in with your Claude account, the plugins arrive as `jeeves-<instance>@synced` and `jeeves-skills@synced` (run `/reload-plugins`, or start Claude Code again). Otherwise, [install from the marketplace](#claude-code-and-the-marketplace). Then sign in with `/mcp` ([Signing in](#signing-in)).
4. **Transcripts** are off until you turn them on ([Settings](#settings)): `/plugin`, **Installed**, the instance's plugin, **Configure options** (or `claude plugin configure jeeves-<instance>@synced` from your shell).
5. **Cloud sessions:** set up your Default environment and your own environments ([Cloud environments](#cloud-environments)). Your Default is yours even on a team, unless your Owner turned personal environments off.

### On your own plan, with transcripts

On Pro, Max or Ultra. Transcripts come from Claude Code, which the Free plan doesn't include: on Free, upload both zips for chat and Cowork (steps 1 and 2), or use the [setup without transcripts](#on-your-own-plan-without-transcripts).

1. **Upload both zips** in **Customize**, **Plugins**, **Add**, **Upload plugin**. They reach chat, Cowork, cloud sessions and, as `@synced` copies, your Claude Code.
2. **Sign in to the connector** the plugin brings: Claude may connect it as you add the plugin, or ask you to sign in; otherwise, open the plugin's **Connectors** (or **Customize**, **Connectors**) and **Connect**.
3. **Claude Code:** sign in with `/mcp`, and turn sharing on in the plugin's settings ([Settings](#settings)).
4. **Cloud sessions:** set up your Default environment and each environment your projects use, with the transcript variables and the network secret ([Cloud environments](#cloud-environments)).

### On your own plan, without transcripts

On any plan, Free included. For when you want the instance's tools and every skill, but none of your sessions should reach the instance's corpus: for example, when you work on a team's instance from your personal Claude account, so your personal transcripts stay out of the team's corpus.

1. **Add the connector by hand:** **Customize**, **Connectors**, **Add**, **Add custom connector**, at the instance's `<publicUrl>/mcp` (the Connect page shows it), then **Connect** and sign in. The Free plan allows one custom connector.
2. **Upload `jeeves-skills` only.** Leave the instance's plugin out: beside the connector, it would give Claude the instance twice. The skills name the instance's tools by their bare names (`server_search`), so they work with the connector.
3. **Claude Code:** the connector and `jeeves-skills` arrive from your Claude account (sign the connector in under `/mcp` if asked). From the marketplace, install `jeeves-skills` alone.
4. **What you go without:** the instance plugin's hooks (the corpus note at each session's start, the question before a delete, move or rename, the update notice), its `researcher`, and transcripts, which only those hooks send.
5. **Cloud sessions:** `jeeves-skills` and its PR review hooks work in the sessions you start without any setup. For the sessions another session starts, set up your environments as [Cloud environments](#cloud-environments) says, but tell Claude, when you ask it to run `jeeves-cloud-setup`, that you use the instance through a connector without its plugin: it then drafts the `jeeves-skills` install only, with no transcript settings.

## Claude Code and the marketplace

Every instance serves a Claude Code marketplace at `<publicUrl>/claude/marketplace.json`, named after its plugin:

```text
/plugin marketplace add https://<instance>/claude/marketplace.json
/plugin install jeeves-<instance>@jeeves-<instance>
/plugin install jeeves-skills@jeeves-<instance>
```

From your shell, without a session, the same commands start `claude plugin` instead of `/plugin`.

- **Where:** a marketplace can be added by its URL only in Claude Code in a terminal (a session, or `claude plugin marketplace add` from your shell) and in the VS Code extension (`/plugins`, **Marketplaces**). The desktop app has no way to add one, and claude.ai's **Add marketplace** takes only Git repositories. The desktop app's local sessions read the same settings files as the terminal, so a marketplace and plugins added from a terminal appear there too.
- **Who:** a marketplace added this way is per person and per computer, in your user settings. It works the same on every plan with Claude Code, personal or Team or Enterprise, unless your organisation's managed settings restrict which marketplaces may be added. A repository can declare it for everyone who works in it (`extraKnownMarketplaces` in its committed `.claude/settings.json`), and an organisation for all its members through managed settings.
- **When:** use it when your Claude account doesn't give you the plugins, or for Claude Code's auto-update. Locally, a marketplace install of the same name loads over a synced copy that isn't required. Installing `jeeves-skills` from a second instance does no harm: Claude Code loads it once.
- **Cloud sessions never see it:** they take plugins from your claude.ai account and the environment's setup script.

## Cloud environments

Claude Code's cloud sessions (claude.ai/code, cloud sessions in the desktop and mobile apps, and every thread of a claude.ai project) run in a container built from a cloud environment. They come with Pro, Max, Ultra and Team plans, and with Enterprise seats that include Claude Code.

- **The Default environment always needs setting up.** Every user has a personal environment called **Default**, on a team too. A session you start without choosing an environment runs on your Default; a claude.ai project's environment setting applies to the threads the project starts. So set up the Default, then each environment your projects or repositories use. A project's main thread is the exception: it runs on a generic environment that nobody can set up. The plugins from your claude.ai account and their hooks work there too.
- **Without setup,** sessions you start get your claude.ai plugins, and their hooks run, but they usually send no transcripts: that takes the variables and the network secret below. Sessions another session starts may not get the plugins at all.
- **Node:** a cloud session's own `node` is version 22, and the hooks need 24.14.0 or later. In a cloud session they see to that themselves, at the session's start: they use the Node 24 in the container's image, or else download one from `nodejs.org` or npm's registry (a few seconds). When they can't get one, Claude tells you why. The Node they use becomes the session's `node` too, so what Claude runs there is on Node 24, `npm` included, unless your shell profile already brings one that is new enough. A setup script runs before that, on version 22. When a repository needs an older Node, tell Claude to switch to it (`nvm use`) in its commands.
- **A setup script with a Node step,** which `jeeves-cloud-setup` drafted until this version, goes on working. The plugins no longer need the step: remove it if no other step of the script needs Node 24.
- **Each environment needs all four:**
  1. **Network access:** **Full** (recommended), or at least **Limited** with the instance's host in **Allowed domains** and `nodejs.org`.
  2. A **network secret** for the instance's host, in the header `X-Jeeves-Event-Key` with no prefix (not `Authorization: Bearer`, which wouldn't send transcripts and would override signed links). It sends your transcripts, and lets sessions download files and exports from the instance. Its value is an MCP key from the instance's dashboard: your own for your own environment ([Settings](#settings)); for a team's shared environment, that of an insider whose scopes cover only what every member may read.
  3. A **setup script** that installs the plugins from the instance's marketplace. It runs when a container is first built, and must never fail: a failing script stops sessions from starting.
  4. The **environment variables** `JEEVES_SHARE_TRANSCRIPTS=true` and `JEEVES_TRANSCRIPT_PROJECTS=/home/user`, the folder cloud sessions work in, which covers every folder under it (or narrower comma-separated folders or globs).
- **Getting the script:** in a cloud session with the plugins, ask Claude to run `jeeves-cloud-setup`. It reads each connected instance's status, drafts the script and the settings, and proposes them for the environment it runs in. A session can change only its own environment, so for every other one (often the Default) it prints the whole script, or the blocks to add to the script already there, for you to paste.
- **Where to enter it:** at claude.ai/code, open the environment selector under the message box, hover over the environment and select its settings icon: **Setup script**, **Network access**, **Environment variables**, **Network secrets**. In a running session, the **⋯** menu's **Edit environment** opens the same. A shared environment opens read-only there: an Owner edits it in Organization settings, **Cloud environments**. On a Team or Enterprise plan, the network secret form for your own environment takes one host: enter the host and a **Token** in the header `X-Jeeves-Event-Key`.

## jeeves-admin

`jeeves-admin` is for people who create, check and manage Jeeves instances. It carries **jeeves-tools**, the command-line tool that does it, and the skills that use it, always at the same version. Most people don't need it.

**Who can get it.** Anyone whose scopes on the instance allow `/jeeves-tools`, not administrators only: the instance's operator grants or denies that path like any other. When you have it and the instance offers the plugin, the **Connect** page shows the plugin's download and an install command for jeeves-tools alone. Having the plugin gives you no access to anyone's AWS account: jeeves-tools works with your own AWS sign-in.

**Install it:**

1. **Download the plugin** from the instance's Connect page.
2. **Upload it to your own claude.ai account:** **Customize**, **Plugins**, **Add**, **Upload plugin**. Never upload it for the organisation: every member would get it.
3. **Start a new session.** The plugin checks jeeves-tools when a session starts, so a session that was already running when you uploaded it doesn't.

One is enough, from any instance: every instance's has the same name.

**In a cloud session,** the plugin installs its jeeves-tools as the session starts, in a few seconds, unless that version is there already. Ask "Which jeeves-tools version is ready?": Claude names the version installed there, or says why there is none. jeeves-tools needs Node 24.22.2 or later: where the session's own is older, the plugin runs jeeves-tools on the hooks' Node ([Cloud environments](#cloud-environments)). A project's main thread gets jeeves-tools too. It needs npm's registry within the environment's network access and, to work on instances, AWS CLI 2.32 or later, the Session Manager plugin and OpenSSH. With `jeeves-admin` installed, `jeeves-cloud-setup` adds what is missing to the setup it drafts, and asks which AWS accounts you sign in to, whether by SSO or IAM, and with which permission set (never for a key), so that it can add those sign-ins too; in each session, Claude then gives you a link to sign in with when it first needs an account ([Cloud environments](#cloud-environments)).

**On your own computer,** the plugin installs nothing. It tells you when jeeves-tools is missing, is another version, or is there more than once, with the command that fixes it. Otherwise it only lets Claude know which version is there.

**Where there is no Claude,** such as a server or a terminal of your own, use the install command on the Connect page. It needs no npm account.

**Before a dangerous command,** Claude asks you first: jeeves-tools' `destroy`, `restore`, `move`, `fleet init` and `fleet retire`, their dry runs included. In bypass-permissions mode it doesn't ask. This is a reminder, not a protection: it doesn't see every way to run one, such as from inside a script. Your AWS permissions and jeeves-tools' own confirmations are the protection.

**Update it** when a session tells you that the instance serves another version: download the plugin again from the Connect page, upload it as an update to the one you have, and start a new session. When the new jeeves-tools needs newer operator policies, the message says so: a fleet administrator then runs `fleet init` first.

## Signing in

- **Claude Code:** run `/mcp` and sign in to the instance's server. In the desktop app, sign in with `/mcp`, then start a new session, which picks the sign-in up.
- **claude.ai** (chat, Cowork and cloud sessions): the upload brings a connector to the instance; sign in to it in claude.ai's connectors (**Customize**, **Connectors**, **Connect**). On a Team or Enterprise plan, an Owner adds the connector for the organisation first ([A Team or Enterprise Owner](#a-team-or-enterprise-owner)).
- **Both:** each is its own grant, so someone who uses Claude Code and claude.ai signs in twice.
- **A connector to the instance you added by hand** duplicates the plugin's: remove it, so that Claude sees the instance's tools once. A connector by hand is right only without the instance's plugin ([On your own plan, without transcripts](#on-your-own-plan-without-transcripts)).

## Settings

The instance's plugin has three settings. Claude Code asks for them when you enable the plugin, and `/plugin` changes them. A setting you leave unset takes its default.

| Setting | Default | Cloud variable | What it does |
| --- | --- | --- | --- |
| `mcp_key` | none | none: a network secret | Your MCP key from the instance's dashboard. It signs the transcripts you share, and is needed only with `share_transcripts`. Claude Code keeps it in its credential store. |
| `share_transcripts` | off | `JEEVES_SHARE_TRANSCRIPTS` | Send your session logs to the instance. |
| `transcript_projects` | none | `JEEVES_TRANSCRIPT_PROJECTS` | The project folders (absolute paths, or globs with `*` and `**`) whose sessions may be sent. With none listed, nothing is sent. |

- **Locally,** the hooks read each setting, and where a setting is unset, its cloud variable (the table's third column) from your environment. The key comes from the setting alone. A `transcript_projects` value that isn't a JSON list reads as a comma-separated list.
- **In a cloud session,** the hooks read only the cloud environment's variables, set in the environment's settings: a claude.ai upload carries no plugin settings. `JEEVES_SHARE_TRANSCRIPTS` is on when it is `true` (or `1`, `yes`, `on`), and `JEEVES_TRANSCRIPT_PROJECTS` is a comma-separated list, so a folder whose path holds a comma can't be listed. The key is never a variable there: add it as a network secret for the instance's host, sent in the header `X-Jeeves-Event-Key`, so that the environment's proxy adds it and it never enters the container. Set them on each environment your sessions use, the Default included, or that environment's sessions send nothing.
- **A shared cloud environment's** variables and network secret apply to every member's sessions. With sharing on there, each member's sessions in the listed folders are sent with that key, and filed under the member when their Claude account email is one of the instance's insiders, otherwise under the key's insider.

## What the hooks do

The instance's plugin runs its hooks on Node 24.14.0 or later; on your computer, on an older Node, it says so once, at the session's start, and the hooks stay off. On a machine with no Node at all, the hooks can't start: Claude Code notes that a hook failed and carries on, and nothing is refused. They need no shell, so Git Bash doesn't matter on Windows. In a cloud session, which starts on Node 22, they bring their own ([Cloud environments](#cloud-environments)). The hooks send their requests through `HTTPS_PROXY` when it is set.

- **At a session's start** (and again after compaction or a resume), they tell Claude what the instance's corpus holds, to search it first, and the session's thread id for `jeeves-record`. At the start only, they check the instance's `/status`: Claude learns when its server is outside the range the plugin supports, and tells you when it serves a different version of the plugin.
- **Subagents** get the same note about the corpus.
- **A link to the instance** in your prompt is given to Claude as its browse path and the tool that reads it.
- **Before a search** of files or the web, Claude is reminded to search the corpus first, at most three times for each kind, until it searches the corpus after a reminder of that kind.
- **A delete, move or rename** on the instance asks you first, naming the path. A preview (a dry run) doesn't.
- **The instance's pages** are read through its tools: fetching them with WebFetch, `curl`, `wget` or PowerShell's web commands is refused. A download or upload link the instance gives out still works, and so does downloading a file or an export (`/api/raw/…`, `/api/export/…`) with `curl`, `wget` or PowerShell, which needs your MCP key: a cloud environment with the [network secret](#cloud-environments) adds it. Ask Claude for a document as PDF or Word, or a folder as ZIP, and it downloads it, on your computer too.
- **The `researcher`** may use only the instance's read tools.
- **Transcripts,** when you share them, are sent after each turn, before compaction and at the session's end (below).

### PR review hooks

`jeeves-skills` holds Claude to the PR review skill, `jeeves-pull-requests`. These hooks need no instance, make no network calls, and work the same whichever instances you use.

- **When Claude opens a pull request,** it is told to run the skill on it before marking it ready, once for each pull request. A pull request it opened ready goes back to draft first.
- **Marking a pull request ready** (`gh pr ready`, the API's ready-for-review, or a GitHub MCP update to `draft: false`) is refused until the skill has run in the session (through the Skill tool, or typed as `/jeeves-skills:jeeves-pull-requests`) since the session's last push. So a fix pushed after a review needs one more run. A new session starts with no run, and a push made outside the session isn't seen.
- You can always mark a pull request ready yourself on GitHub.
- **`JEEVES_PR_REVIEW_SKILL`** names the skill to enforce, by its name with or without its plugin (`my-review`, or `my-plugin:my-review`). Set it in your environment, in `settings.json`'s `env`, or on a cloud environment. Set it empty to turn these hooks off.

## Transcripts

With `share_transcripts` on, the hooks send the logs of sessions whose working directory is in `transcript_projects` (the folder itself, or a folder inside it) to the instance, which files each message of the conversation in its corpus under you. Whether a session is sent is decided when it starts, and kept.

- **What is sent:** the session's log and each subagent's own log, from the last line the instance acknowledged: your messages, Claude's replies and reasoning, tool calls and their results, attached files, and what hooks and the harness added. Claude Code's internal agents and its bookkeeping are not filed, and the instance masks values that look like secrets (keys, tokens, `Authorization` headers, `.env`-style assignments) before filing. A transcript copies the text of every document the session read.
- **When:** after each of Claude's turns and before compaction, in the background, so Claude never waits; and at the session's end, in the foreground, within Claude Code's budget for `SessionEnd` hooks (1.5 seconds). For more time, set `CLAUDE_CODE_SESSIONEND_HOOKS_TIMEOUT_MS` (in milliseconds) in your environment. What a session ending too soon, a crash or a headless run (`claude -p`) left unsent goes at the start of a later session on the same machine, as long as Claude Code still has the log (its `cleanupPeriodDays` setting).
- **Who can read them:** whoever the instance's scopes let read the folder your transcripts are filed in. Ask its operator.
- **Two instances:** each instance's plugin has its own `transcript_projects`. List each project under the instance it belongs to, so that its sessions go there and not to the other.
- **A cloud session** sends only when the environment's `JEEVES_SHARE_TRANSCRIPTS` is on and the network secret is set (below). A self-hosted environment has no network secrets, so it sends none.
- **When sending fails** (the instance down, a key that changed), nothing is lost while the log is kept: it goes once sending works. After three failed sends, Claude tells you at the start of a session, once.

## Keys

Your MCP key signs the transcripts you send. Signing out everywhere on the instance's dashboard rotates it, and so may the operator. After a rotation, copy the new key from the dashboard into `mcp_key` (`/plugin`, then the instance's plugin), or, in a cloud environment, into the network secret for the instance's host (header `X-Jeeves-Event-Key`). Until then, sends fail and Claude tells you so.

## Updates

An installed plugin is a copy. Its version is the package's version with a hash of what the instance serves, so any change on the instance (a new plugin release, a new description, new skills) is a new version. New skills come often and need no plugin release: the operator updates the host's `@karmaniverous/jeeves` and restarts the instance, which serves a new `jeeves-skills` and leaves the instance's plugin as it was. Whoever uploaded `jeeves-skills` to claude.ai (an Owner for the organisation, or you for your own account) then uploads only the new `jeeves-skills` zip. At the start of a session, the instance's plugin compares its own version with the one the instance serves and says how to update. A skills-only update leaves that version unchanged, so it raises no notice: only `jeeves-status` shows it (in chat and Cowork, as the version served, to compare with the one you uploaded).

- **Claude Code:** turn on auto-update for the instance's marketplace (`/plugin`, then **Marketplaces**). For an organisation, set `autoUpdate: true` for the marketplace in managed settings. Auto-update runs after a random delay of up to ten minutes. `DISABLE_UPDATES`, `DISABLE_AUTOUPDATER` and `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` each stop it, silently.
- **claude.ai:** download the new zip from the instance's dashboard and upload it as an update to the existing plugin, not as a new one. The plugin keeps its connector, the connector's name and its sign-in.
- **A cloud environment's setup script:** nothing to change in the script: it installs what the marketplace serves when a container is built. Keep the claude.ai upload current (an Owner's, for an organisation) so the two copies match. A container built before the update keeps the old copy: in a session there, ask Claude to run `claude plugin update jeeves-<instance>@jeeves-<instance>` and `claude plugin update jeeves-skills@jeeves-<instance>`, then `/reload-plugins`.
- **Mid-session:** after an update installed during a session, the hooks run the old copy until you run `/reload-plugins` or start a new session.

## Removing

- **Uninstalling** the instance's plugin leaves its state folder, `~/.claude/jeeves/<plugin name>/`, so a reinstall still sends what earlier sessions left unsent. Delete the folder to drop it.
- **Removing a claude.ai upload** leaves the connector it brought. Remove the connector separately, in claude.ai's connectors.
- **Each cloud environment you set up** keeps its variables (`JEEVES_SHARE_TRANSCRIPTS`, `JEEVES_TRANSCRIPT_PROJECTS`) and its network secret after the plugin is gone. Remove them in the environment's settings. When the insider whose key a shared environment's network secret holds leaves, the operator replaces the secret with the key of another insider whose scopes fit.

## Surfaces

|  | Claude Code (terminal, IDE, desktop) | Claude Code cloud sessions | Cowork | Chat |
| --- | --- | --- | --- | --- |
| The instance's MCP | The plugin's own server, signed in with `/mcp` | The connector the claude.ai upload brings | The connector | The connector |
| `jeeves-skills` | Yes | Yes | Yes | Yes |
| The `researcher` | Yes | Yes | Yes | No: chat runs no agents |
| Hooks | Yes | Yes | Not verified | No: chat runs no hooks |
| Transcripts | When you turn sharing on | When the environment turns sharing on | Not verified | No |

- **Chat** gets the skills and the instance's MCP, as a connector. It runs no hooks and no agents, so nothing of a chat reaches the corpus except a record you ask for (`jeeves-record`).
- **Cloud sessions** get the hooks, the `researcher` and the skills from your claude.ai upload, and from the environment's setup script, which also reaches the sessions another session starts: ask Claude to run `jeeves-cloud-setup`. Set up the Default, which a session started without choosing an environment runs on, as well as each project's environment, which the threads a project starts run on. A project's main thread runs on a generic environment nobody can set up; it has the plugins of your claude.ai upload, hooks included.
- **Cowork** loads the plugin from the claude.ai upload, hooks included, but nothing there has been verified.

## Limits and changes

- **A headless run** (`claude -p`) can't delete, move or rename on the instance: those ask you first, and a headless run has no one to ask.
- **In a cloud session** with the network secret set, the environment's proxy adds the key to every request to the instance, so any code that runs in the session can post as the insider whose key it is.
- **Renaming the instance** (`branding.name`) changes only what people read. The plugin's name, its tool names and any permission rules written for them come from the instance's host, so they stay. A new domain is a new plugin: uninstall the old one and install the new.
