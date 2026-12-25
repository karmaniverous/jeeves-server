---
title: The Claude Plugin (Operators)
---

# The Claude plugin: for operators

From 3.20.0 an instance generates and serves its own Claude plugin, `jeeves-<instance>`, and `jeeves-skills`, the skills every instance serves alike. This guide is for whoever runs the instance: what it needs, where the plugin comes from, and what administering the host means. People who use the plugin follow the user guide that ships with it.

## What the instance serves

| Route | What it is |
| --- | --- |
| `GET /claude/marketplace.json` | A Claude Code marketplace named `jeeves-<instance>`, listing `jeeves-<instance>` and `jeeves-skills`, each with a version-named zip and its `sha256`. People add it with `/plugin marketplace add <publicUrl>/claude/marketplace.json`. |
| `GET /claude/jeeves-<instance>-<version>.zip` | The instance's plugin, for claude.ai's plugin upload or the marketplace. |
| `GET /claude/jeeves-skills-<version>.zip` | `jeeves-skills`, the same bytes from every instance on the same versions. |

All three are public: they carry no secret, and a plugin connects to the instance's `/mcp`, where the person signs in. `GET /status` and the MCP tool `server_status` carry a `claude` object, `{ publicHost, marketplaceUrl, plugin: { name, version }, skills: { name, version } }`: the versions served now, which the plugin compares with its own to tell people when an update is out. While no plugin is served, the routes answer 404 and the object is absent.

## What it needs

1. **`publicUrl`**, an `https` URL with no query or fragment. The plugin's name comes from its host (`jeeves.example.com` gives `jeeves-example-com`) and its MCP server points at `<publicUrl>/mcp`. Without `publicUrl` nothing is generated. **`branding.name`** names the instance in every plugin (`Jeeves (jeeves.example.com)`); renaming it later keeps the plugin's name and tool names, while a new domain is a new plugin.
2. **`@karmaniverous/jeeves-server-claude`**, installed globally beside the service (`npm install -g @karmaniverous/jeeves-server-claude`), in the range the service names (`>=0.1.0-0`: 3.20.0 capped it at `<0.2.0`, so on 3.20.0 install `@karmaniverous/jeeves-server-claude@0.1` or update the service first; later releases set no upper bound). The service also checks its own version against the range the package names (its `jeevesServer` field), so the package, not the service, says which services a plugin release supports. A package that is missing or out of either range means no plugin, and the log and the dashboard say why. A source checkout serving its own `packages/claude` skips both checks, since the two come from one commit, and logs that it did.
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

A new release of `@karmaniverous/jeeves-server-claude` (new hooks, the researcher, the package's own skills) needs no release of jeeves-server. The service doesn't bundle the package: it declares it as an optional peer dependency with no upper bound (`>=0.1.0-0`, from the release after 3.20.0; 3.20.0 accepts `<0.2.0` only) and loads whatever copy is installed beside it, or the one in `claude.pluginDir`, at start, once both range checks pass ([What it needs](#what-it-needs), item 2).

```bash
npm view @karmaniverous/jeeves-server-claude@latest jeevesServer    # must include the running service's version; on 3.20.0 (capped at <0.2.0): update the service first, or run the install below with @0.1 in place of @latest
npm install -g @karmaniverous/jeeves-server-claude@latest
jeeves-server service restart    # or: nssm restart JeevesServer / systemctl restart jeeves-server
```

With `claude.pluginDir` set, update the package in that folder instead of the global install. The restart regenerates both plugins, each with a new version (the package's version plus a hash of that plugin's files), so both zips are re-uploaded (below). Claude Code sessions with the instance's plugin show an update notice at their next start.

**Check the range first.** A release out of either range (its `jeevesServer` leaves out the running service, or on 3.20.0 any release from 0.2.0 on) is refused at start, and unlike a failed generation the instance then serves **no** plugin, not the last good build: the marketplace and the zips answer 404 and `/status` loses its `claude` object. The log and the dashboard say why. Update the service, or reinstall the previous package version, and restart.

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

## Transcripts and records

The plugin sends each insider's Claude transcripts (`claude-transcript`) and records (`claude-record`, also from `server_record`) to `/event` as that insider ([Event Gateway](./event-gateway.md#insider-routes)). Nothing files them until the instance has insider routes of those names: [jeeves-scripts-core](https://github.com/karmaniverous/jeeves-scripts-core)'s route config block adds both, with the drain that files them under its root, one folder per insider. Set `claude.transcriptRoot` to that root's browse path so the dashboard can link each insider's folder, and give insiders scopes so that each one's folder is readable only by whoever should read it: an insider whose scopes cover the root can read every transcript through `server_search` and `server_browse`.

## The dashboard

Every insider's **Connect** page opens with **Claude**: what each plugin holds and its zip to download, the versions served, the setup steps for a Team or Enterprise Owner, a team member, and one person with or without transcripts (a connector added by hand beside `jeeves-skills` alone, at the instance's `/mcp`), the marketplace URL with Claude Code's commands and where a marketplace can be added by URL, cloud environments (the Default first), and the last generation error or why no plugin is served (a missing or refused package says how to install one). An Owner can set up their organisation from it alone. Everyone sees what went wrong in plain words; only an admin sees the error's own message, since it can name the host's paths. Its **Your transcripts** section says when the insider's last Claude transcript arrived, from the event log's `claude-transcript` entries (filing it counts as failed only once its retries are spent), and links their folder when `claude.transcriptRoot` names the drain's root (the folder is `<transcriptRoot>/<email>/`). The page reads `GET /api/claude`, which only a browser session can call.

## Security

What an instance serves runs on its insiders' machines: the plugin's hooks run Node with each person's privileges, and its skills steer Claude. So **administering the host means shipping code to every insider's machine**:

- Anyone who can change the host's installed packages (`@karmaniverous/jeeves-server-claude`, `@karmaniverous/jeeves`) or the server's config, or who controls the instance's domain or its TLS certificate, changes what is served.
- The generator lets config change only names, the URL, the description and the privacy policy's URL in the plugins, written into fixed places as text, never code. Two `claude` keys are as sensitive as the global installs, though: `claude.pluginDir` chooses the package the service imports and runs at its next start, and `claude.jeevesDir` chooses the skills shipped to every insider. Whoever can write the config file, or apply config as an admin, can point either at a folder they control.
- Everything is served over HTTPS, and the marketplace pins each zip's `sha256`. The pin comes from the same host, so it guards against a corrupted download, not a compromised host.
- A shared cloud environment sends events with an unscoped insider's MCP key as its network secret (`X-Jeeves-Event-Key`), so whatever runs in it posts as that insider. When the insider leaves, or their key is rotated, replace the secret with another unscoped insider's key.
- With auto-update on, a compromised host can push code to every machine within minutes. An organisation that wants to review each version leaves auto-update off and updates by hand.

The control on the package is its release review; the control on the host is who can administer it.
