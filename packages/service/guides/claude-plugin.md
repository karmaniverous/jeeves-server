---
title: The Claude Plugin (Operators)
---

# The Claude plugin: for operators

From 3.20.0 an instance generates and serves its own Claude plugin, `jeeves-<instance>`, and `jeeves-skills`, the skills every instance serves alike. This guide is for whoever runs the instance: what it needs, where the plugin comes from, and what administering the host means. People who use the plugin follow the user guide that ships with it. From 3.22.0 it can also offer a third, `jeeves-admin`, with jeeves-tools, to the people who manage instances: [Offering jeeves-tools](#offering-jeeves-tools).

## What the instance serves

| Route | What it is |
| --- | --- |
| `GET /claude/marketplace.json` | A Claude Code marketplace named `jeeves-<instance>`, listing `jeeves-<instance>` and `jeeves-skills`, each with a version-named zip and its `sha256`. People add it with `/plugin marketplace add <publicUrl>/claude/marketplace.json`. |
| `GET /claude/jeeves-<instance>-<version>.zip` | The instance's plugin, for claude.ai's plugin upload or the marketplace. |
| `GET /claude/jeeves-skills-<version>.zip` | `jeeves-skills`, the same bytes from every instance on the same versions. |

These three are public: they carry no secret, and a plugin connects to the instance's `/mcp`, where the person signs in. `GET /status` and the MCP tool `server_status` carry a `claude` object, `{ publicHost, marketplaceUrl, plugin: { name, version }, skills: { name, version } }`: the versions served now, which the plugin compares with its own to tell people when an update is out. While no plugin is served, the routes answer 404 and the object is absent. While the instance offers jeeves-tools, the object also has `admin`, `{ name, version, tools: { version, policyVersion? } }`.

## What it needs

1. **`publicUrl`**, an `https` URL with no query or fragment. The plugin's name comes from its host (`jeeves.example.com` gives `jeeves-example-com`) and its MCP server points at `<publicUrl>/mcp`. Without `publicUrl` nothing is generated. **`branding.name`** names the instance in every plugin (`Jeeves (jeeves.example.com)`); renaming it later keeps the plugin's name and tool names, while a new domain is a new plugin.
2. **`@karmaniverous/jeeves-server-claude`**, installed globally beside the service (`npm install -g @karmaniverous/jeeves-server-claude`), any version whose `jeevesServer` field names the running service: the package, not the service, says which services a plugin release supports (3.20.0 alone also refuses 0.2.0 and later, so on 3.20.0 install `@karmaniverous/jeeves-server-claude@0.1` or update the service first). A package that is missing or doesn't support the service means no plugin, and the log and the dashboard say why. A source checkout serving its own `packages/claude` skips the check, since the two come from one commit, and logs that it did.
3. **`@karmaniverous/jeeves`**, installed globally (`npm install -g @karmaniverous/jeeves`): its `skills/general/` skills go into `jeeves-skills`. The service looks beside its own package scope first (the global root, for a global install), then under `npm root -g`.
4. **The `claude` block** (optional, every key in [Setup](./setup.md#event-queue-storage)'s table):
   - `description`: what the corpus holds, at most 600 characters, written into the instance's plugin. Left out, the plugin says a generic line naming the instance and pointing at `server_search_facets`; set it to say what your corpus is for.
   - `orientationFile`: a Markdown file served as the **This instance** section of `server_guide`, read on every call, so a change reaches Claude at once without a new plugin.
   - `privacyPolicyUrl`: written into the instance plugin's manifest.
   - `pluginDir` and `jeevesDir`: load either package from that folder instead (a test instance on a shared host, so its packages stay out of the host's global installs).

## When it generates

- At start and on each config reload (a config apply, an edit of the config file, a key rotation), from the package's files, the general skills, `publicUrl`, `branding.name`, the description and the privacy policy's URL. A build whose inputs haven't changed is skipped, so `/status` always reports what is served.
- **Updating either package takes a service restart** ([Updating](#updating)).
- Each build is kept on disk in a folder beside the event queue named after it (`event-queue.jsonl.claude/` for `event-queue.jsonl`, so two instances whose queues share a folder keep separate caches), so a restart serves the last good one at once. A new build replaces it; the previous build's zips stay served for a day, so someone who read the marketplace just before can still download. Older builds are deleted at start and on each generation.
- A failed generation (no `publicUrl`, no global `@karmaniverous/jeeves`, two skills of one name, a plugin over claude.ai's limits of 5,000 files and 200 MB) leaves the last good build served, and the log names the error.

## Updating

The two common updates each take a global install and a service restart, and neither takes a release of jeeves-server. The service reads both packages only at start: a config reload reuses what it read then, so it picks neither up.

### Updating the general skills

New or changed general skills ship in `@karmaniverous/jeeves`, which `jeeves-skills` takes them from. No release of jeeves-server or of `@karmaniverous/jeeves-server-claude` is needed.

```bash
npm install -g @karmaniverous/jeeves@latest
jeeves-server service restart    # or: nssm restart JeevesServer / systemctl restart jeeves-server
```

With `claude.jeevesDir` set, update the package in that folder instead of the global install. The restart serves a new `jeeves-skills` version (its version carries a hash of its files) and leaves the instance's plugin as it was, so only the `jeeves-skills` zip is re-uploaded (below). Nothing announces a skills-only update at a session's start, since the instance's plugin compares only its own version: `jeeves-status` shows it when someone runs it (in chat and Cowork, as the version served, to compare with the one uploaded).

### Updating the Claude plugin

A new release of `@karmaniverous/jeeves-server-claude` (new hooks, the researcher, the package's own skills) needs no release of jeeves-server. The service doesn't bundle the package: it loads whatever copy is installed beside it, or the one in `claude.pluginDir`, at start, once the package's `jeevesServer` range names the service ([What it needs](#what-it-needs), item 2).

```bash
npm view @karmaniverous/jeeves-server-claude@latest jeevesServer    # must include the running service's version; on 3.20.0 (capped at <0.2.0): update the service first, or run the install below with @0.1 in place of @latest
npm install -g @karmaniverous/jeeves-server-claude@latest
jeeves-server service restart    # or: nssm restart JeevesServer / systemctl restart jeeves-server
```

With `claude.pluginDir` set, update the package in that folder instead of the global install. The restart regenerates both plugins, each with a new version (the package's version plus a hash of that plugin's files), so both zips are re-uploaded (below). Claude Code sessions with the instance's plugin show an update notice at their next start.

**Check the range first.** A release whose `jeevesServer` leaves out the running service (or on 3.20.0 any release from 0.2.0 on) is refused at start, and unlike a failed generation the instance then serves **no** plugin, not the last good build: the marketplace and the zips answer 404 and `/status` loses its `claude` object. The log and the dashboard say why. Update the service, or reinstall the previous package version, and restart.

### Who picks the update up

Once the instance serves the new versions, each copy installed elsewhere is updated where it was installed:

| Where it was installed | Who updates it, and how |
| --- | --- |
| claude.ai organisation (Team or Enterprise) | An Owner downloads the new zip from the Connect page and uploads it in the organisation's plugin settings as an update to the existing plugin, under the same name. Members get it with no step of their own, and the connector keeps its sign-in. |
| claude.ai personal account, or a member's own upload | That person downloads and uploads the new zip the same way. |
| Claude Code from the marketplace | Nothing to do with auto-update on for the instance's marketplace; otherwise each person updates it from `/plugin`. |
| A cloud environment's setup script | Nothing in the script: it installs whatever the marketplace serves when a container is built. Whoever made the claude.ai upload (an Owner, for an organisation) updates it above, so the two match. A container built before the update keeps the old copy until `claude plugin update` is run for each plugin in a session there. |
| Claude Code's `@synced` copies | Nothing: they follow the claude.ai upload. |

After the general skills, that is the `jeeves-skills` zip alone; after the Claude plugin, both zips. A session already running keeps the old copy until `/reload-plugins` or a new session. The [user guide](https://github.com/karmaniverous/jeeves-server/blob/main/packages/claude/guides/user-guide.md#updates) has each surface's detail.

## Offering jeeves-tools

[jeeves-tools](https://github.com/karmaniverous/jeeves-tools) is the command-line tool that creates, checks and manages Jeeves instances. Its npm package and repository are private. An instance can hand it to the people who need it, so that none of them needs an npm account: as `jeeves-admin`, a Claude plugin that carries jeeves-tools and its skills, and as an npm package file. Both are built from the one copy you install on the host.

This protects the code of jeeves-tools. It doesn't protect the instances it manages: each person's AWS permissions do that.

### Before you install it: who gets it

Anyone whose scopes allow the path `/jeeves-tools` gets both files as soon as the service has restarted, whatever they use: a browser, a machine key, an MCP key or a connected app. [Sharing → jeeves-tools](./sharing.md#jeeves-tools) has the table. So first:

1. **Look through the insiders.** Everyone without scopes gets it. So does everyone whose scopes only deny other paths: add `/jeeves-tools/**` to that `deny` to keep it from them. Someone without scopes stops being an administrator as soon as they get a `deny`. A scoped insider who should have it needs `/jeeves-tools/**` in their own `allow`.
2. **Look through the machine keys** in the same way. A `deny` on a key without scopes also closes the admin, runner and OAuth routes to it. `keys._plugin` and the `key` of an entry under `consumers` always have full access and can't be given scopes.
3. **Check that nobody's scopes cover `<queue>.claude-admin`** (`event-queue.jsonl.claude-admin/` for `event-queue.jsonl`), the folder both files are kept in. File access to it follows scopes: someone whose scopes cover it can read both files, with or without access to `/jeeves-tools`, and can **replace** them, so that others install and run what they put there with their own AWS sign-in. Add its browse path with `/**` to the `deny` of everyone but administrators, such as `/<root>/<path>/event-queue.jsonl.claude-admin/**` (without the `/**` the files inside stay open). Do the same for `<queue>.claude`, the folder of the other two plugins, which run on every insider's machine.
4. **Rename any root called `jeeves-tools`,** in any case. Access to that folder and access to this package would be the same scope, so nothing is offered until it has another name.

### Install it

On the host, with an npm sign-in that can read the private package:

```bash
npm install -g @karmaniverous/jeeves-tools
jeeves-server service restart    # or: nssm restart JeevesServer / systemctl restart jeeves-server
```

- The service looks for it beside itself, in the same global folder, and nowhere else, so a copy you installed elsewhere for your own use is never offered. `claude.toolsDir` names another folder: the package's root, as an absolute path.
- It needs `@karmaniverous/jeeves-server-claude` 0.5.0 or later, and jeeves-tools 0.13.0 or later.
- The Connect page then lists `jeeves-admin` with the other plugins for those who have access, and gives it its own setup, the last tab under **Set up Claude**. Anyone else sees two plugins and no mention of it. `GET /status` shows both versions as `claude.admin`.
- If something is wrong (a folder without the package, a version out of range, a build that fails, a root of that name), the log and the Connect page say so, the page to insiders without scopes only. The instance's own two plugins are served as before. An error at start offers nothing; one on a later rebuild keeps the last good build.

### What it serves

| Address                                    | What it gives                   |
| ------------------------------------------ | ------------------------------- |
| `/jeeves-tools/jeeves-tools.tgz`           | The npm package file served now |
| `/jeeves-tools/jeeves-tools-<version>.tgz` | That version                    |
| `/jeeves-tools/jeeves-admin.zip`           | The plugin served now           |
| `/jeeves-tools/jeeves-admin-<version>.zip` | That version                    |

A version the instance no longer serves answers 404; the one before the current stays for a day. Neither file is in the marketplace or under `/claude/`. A caller without access gets 403, and one without a valid credential 401.

- **People** download the zip from the Connect page and upload it to their **own** claude.ai account. Never add it to an organisation's plugins: every member would get it.
- **A terminal without Claude** uses the page's install command, whose link expires (`files.downloadLinkTtlMinutes`). An MCP client gets such a link from `server_download_link`. Each link made is in the event log as `download_link_issued`.
- **A CI job** uses a machine key of its own (below).

### Install it in a CI job

Give the job a machine key that opens nothing else:

```json
{
  "keys": {
    "ci": {
      "key": "random-seed-string",
      "scopes": { "allow": ["/jeeves-tools/**"] }
    }
  }
}
```

Get the key that goes with that seed, its **insider key**, from the instance:

```bash
curl -H "X-API-Key: random-seed-string" https://jeeves.example.com/insider-key
```

Store the key it answers, never the seed, in the job's secrets, here as `JEEVES_KEY`. In the job:

```sh
echo '//jeeves.example.com/jeeves-tools/:_authToken=${JEEVES_KEY}' >> ~/.npmrc
npm install -g https://jeeves.example.com/jeeves-tools/jeeves-tools.tgz
```

The single quotes matter: npm fills in the variable when it runs, so the key is written to no file, and npm sends it only to addresses under `/jeeves-tools/` on that host. The package's public dependencies come from npm's registry as usual.

The name without a version always gives the version served now. A job that needs one version asks for it by name, and fails with 404 once the instance has moved on. So install jeeves-tools globally in the job and keep it out of a project's lock file, where the next release would break `npm ci`.

### Update it, go back, or remove it

- **Update:** install the new version and restart. Then every copy of `jeeves-admin` says at its next start that this instance serves another version, and each person downloads and uploads it again.
- **When `policyVersion` rises** (the release notes say so, and `/status` shows it), a fleet administrator runs `jeeves-tools fleet init` with the new version **before** you install it on the host. Otherwise people get a jeeves-tools whose AWS permissions aren't there yet.
- **Go back:** install the older version and restart. Copies of the plugin report the difference in the same way.
- **Remove:** uninstall the package (or take out `claude.toolsDir`) and restart. The service empties `<queue>.claude-admin`. A service before 3.22.0 doesn't, so delete that folder by hand when you go back to one.

## Transcripts and records

The plugin sends each insider's Claude transcripts (`claude-transcript`) and records (`claude-record`, also from `server_record`) to `/event` as that insider ([Event Gateway](./event-gateway.md#insider-routes)); where the network of a claude.ai project's main chat shuts the plugin's hooks off, and where they fail, Claude sends the conversation itself through the person's connector, and all that follows holds for it too. Every insider may send, whatever their scopes. To stop one, add `"deny": ["/event"]` directly to their entry in `insiders`; it stops both, and Claude then doesn't offer to save their conversations here. Nothing files them until the instance has insider routes of those names: [jeeves-scripts-core](https://github.com/karmaniverous/jeeves-scripts-core)'s route config block adds both, with the drain that files them under its root, one folder per insider. Set `claude.transcriptRoot` to that root's browse path so the dashboard can link each insider's folder, and give insiders scopes so that each one's folder is readable only by whoever should read it: an insider whose scopes cover the root can read every transcript through `server_search` and `server_browse`.

**People choose whether their conversations are saved.** Since server 3.23, Claude asks in a new conversation or claude.ai project, unless the person has set it to always or never, on the **Connect** page or by telling Claude. With several instances' plugins installed they choose one, and a conversation goes to that one alone. Only what the person and Claude say is sent, under the person's own sign-in; nobody needs a key for it. The settings are in [Event Gateway](./event-gateway.md#insider-routes).

**Before people get the plugin that a 3.23 server offers,** where several clients or teams share the instance, check that:

- each person's transcript folder is readable only by whoever should read it, since many more people will save their conversations;
- everyone who mustn't send has the `deny` above;
- each cloud environment they work in lets its sessions reach this instance's host.

## The dashboard

Every insider's **Connect** page opens on its **Claude** tab: each plugin's version and zip to download, with what it holds; the last generation error or why no plugin is served (a missing or refused package says how to install one); and, under **Set up Claude**, the steps for one's own plan, a team member, a Team or Enterprise Owner, Claude Code (the marketplace URL to copy, alone and in its commands, and where a marketplace can be added by URL) and cloud environments. An Owner can set up their organisation from it alone. Everyone sees what went wrong in plain words; only an admin sees the error's own message, since it can name the host's paths. Its **Saving your conversations** card holds the insider's own setting for saving their conversations (ask, always or never), lists their projects and conversations that are set otherwise, with a way to clear each, and says when the insider's last Claude transcript arrived, from the event log's `claude-transcript` entries (filing it counts as failed only once its retries are spent), and links their folder when `claude.transcriptRoot` names the drain's root (the folder is `<transcriptRoot>/<email>/`). For those with access to `/jeeves-tools`, `jeeves-admin` is the third plugin in the list, and the last tab of **Set up Claude** says how to set it up and makes the install command ([Offering jeeves-tools](#offering-jeeves-tools)). The page reads `GET /api/claude` and changes the setting with `PUT /api/transcript-setting`, which only a browser session can call.

## Security

What an instance serves runs on its insiders' machines: the plugin's hooks run Node with each person's privileges, and its skills steer Claude. So **administering the host means shipping code to every insider's machine**:

- Anyone who can change the host's installed packages (`@karmaniverous/jeeves-server-claude`, `@karmaniverous/jeeves`, `@karmaniverous/jeeves-tools`) or the server's config, or who controls the instance's domain or its TLS certificate, changes what is served.
- The generator lets config change only names, the URL, the description and the privacy policy's URL in the plugins, written into fixed places as text, never code. Three `claude` keys are as sensitive as the global installs, though: `claude.pluginDir` chooses the package the service imports and runs at its next start, `claude.jeevesDir` chooses the skills shipped to every insider, and `claude.toolsDir` chooses the command-line tool that people with access to `/jeeves-tools` install and run with their own AWS sign-in. Whoever can write the config file, or apply config as an admin, can point any of them at a folder they control.
- Everything is served over HTTPS, and the marketplace pins each zip's `sha256`. The pin comes from the same host, so it guards against a corrupted download, not a compromised host.
- A cloud environment set up before 3.23 may still add one insider's MCP key, as a network secret (`X-Jeeves-Event-Key`), to every request to the instance: whatever runs in it posts events as that insider and downloads any file they may read. Plugins from a 3.23 server no longer need it: once everyone who uses the environment has those, [remove it](./migrating-to-3.23.md#cloud-environments-remove-the-key-and-the-two-variables), and rotate the key when nothing else uses it.
- With auto-update on, a compromised host can push code to every machine within minutes. An organisation that wants to review each version leaves auto-update off and updates by hand.

The control on the package is its release review; the control on the host is who can administer it.
