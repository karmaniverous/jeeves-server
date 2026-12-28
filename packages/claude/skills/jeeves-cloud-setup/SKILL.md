---
name: jeeves-cloud-setup
description: Draft the setup script and settings of the Claude Code cloud environments the user's sessions run on (the Default included) for the connected Jeeves instances, so their plugins load in every session. Use in a cloud session when the user asks to set Jeeves up for cloud sessions or a cloud environment, or to add a Jeeves fleet to one.
---

# Setting Jeeves up for cloud environments

Run this in a cloud session a person started, when the user asks to set Jeeves up for cloud sessions or a cloud environment. Propose everything for the user's approval; change nothing without it.

## What the setup adds

The claude.ai upload of the instance's plugin and of `jeeves-skills` stays needed: only the upload brings the connector (the instance's MCP). The setup script adds the hooks, the researcher and the skills to the sessions the upload doesn't reach, such as sessions another session starts.

Cover every environment the user's sessions start on. A session started without choosing an environment runs on the user's Default environment; a claude.ai project's environment setting applies to the threads that project starts. So set up the Default environment as well as each project's or repository's environment. A project's main thread starts in an environment of Claude's own, which the project's setting doesn't apply to and nobody can change, so there is nothing to set up for it; the plugins from the user's claude.ai account and their tools work there. The Default gets the reference script and nothing repository-specific; a repository's own steps stay in that repository's environment. Each environment needs its own settings (step 3): check its network access with the environment tools rather than assuming this session's, since a command that worked here may not reach the network there.

**A connector without the instance's plugin.** When `claude plugin list` shows no `jeeves-<instance>` for a connected instance, the user added its connector by hand. Recommend the plugin instead: they upload it to claude.ai and remove that connector, and whoever wants no conversation saved chooses never on the instance's **Connect** page first. If they would rather leave it as it is, install only `jeeves-skills` from that instance's marketplace, never its `jeeves-<instance>`.

**With `jeeves-admin`.** That plugin carries jeeves-tools, the command-line tool for running instances on AWS. Look for it in `claude plugin list`, or among this session's skills by its `jeeves-admin:` prefix. Only when the user has it, follow the parts of these steps marked **jeeves-admin**; otherwise leave them out and don't mention them. On a shared environment, say that every member's sessions get these tools and the AWS profile names, though not the access: each person signs in to AWS as themselves.

## 1. Learn the instances and ask

Call `server_status` on each connected Jeeves server (tools whose names end in `server_status`). Each `claude` object gives the instance's `publicHost`, its `marketplaceUrl` and its plugin's name (`claude.plugin.name`, `jeeves-<instance>`). A server without a `claude` object serves no plugin: leave it out and say why.

**jeeves-admin:** also ask which AWS accounts the user signs in to, whether each is by SSO or IAM, and with which permission set, as [the questions for the AWS sign-ins](references/aws-sign-ins.md) say, for whatever they haven't told you yet, and wait for the answer before step 2. jeeves-tools can't work on AWS without one.

## 2. Draft the script

Start from [the reference script](references/setup.sh). It has no Node step. The plugins need a newer Node than a cloud session's `node`, and their hooks see to that themselves as a session starts: they use the image's `/opt/node24` when it is new enough, or else download one. They make it the session's `node` too, for everything Claude runs once the session has started. The setup script itself runs before that, on the image's `node`: a step in it that needs Node 24 must bring its own.

**A Node step already in the environment's script** (it links a Node 24 into `/opt/node22/bin`; earlier versions of this skill drafted it) goes on working, and the plugins no longer need it: without it, their hooks make a Node 24 the session's `node`. Before you remove it, check that no later step of the script needs Node 24 (a repository's `npm ci`, say), and leave it when one does or the user isn't sure. Leave it too while a connected instance's `claude.plugin.version` is 0.6.0 or older: that plugin's hooks leave the session's `node` as it is, and up to 0.5.0 they run on it. With an instance at 0.5.0 or older and no Node step, say that its hooks stay off in cloud sessions until its operator updates the server.

**jeeves-admin:** add [the jeeves-admin block](references/admin.sh) before the plugins' block: OpenSSH, the Session Manager plugin, AWS CLI 2.32 or later, and AWS sign-in profiles. The profiles are the user's own and can't be known beforehand: you asked for them in step 1. Write their `section` lines from the answers, as the same reference says, and leave no placeholder. Never write an access key. The block doesn't install jeeves-tools, and neither do you: the plugin's start hook installs the one it carries, and makes it run on a Node that is new enough.

With several instances: one `marketplace add` and one install of its `jeeves-<instance>` per instance (except one the user keeps without its plugin, above), all inside the plugins' block, and `jeeves-skills` from the first instance only.

The script must keep to the environment's limits:

- at most 100 lines, each at most 200 bytes (when it doesn't fit, say so rather than leave something out);
- no step that can fail, since a failing setup script stops sessions from starting: every command's output goes to a log inside a block that cannot fail (the reference's blocks end `|| true` or `|| echo`);
- only commands you have seen work in this session;
- no secrets and no `--config`.

It runs only when a container is built fresh.

## 3. List the settings

Give the user this checklist for each environment, the Default included. Network access is always needed: without it, the plugin's hooks can't save a conversation, and Claude has to send it itself, which costs usage. The setup script is for the sessions that another session starts, which may come up without the plugins, and for jeeves-admin's AWS tools: say so, so that the user can decide whether an environment needs it. In a claude.ai project, the user chooses the environment in the project's settings, under **Environment**; the choice applies to threads started after it, not to the main thread, which Claude saves itself through the connector and which needs no setting.

1. **Network access:** Full (recommended), or at least Limited with each instance's host in Allowed domains and `nodejs.org` (from which the hooks download their Node when the image has none that is new enough). **jeeves-admin:** Limited also needs `*.amazonaws.com` (the AWS services, the sign-in, and the AWS CLI and Session Manager plugin downloads), `registry.npmjs.org` (the start hook's install, and the hooks' Node when `nodejs.org` can't be reached) and `archive.ubuntu.com` and `security.ubuntu.com` (OpenSSH). **Allow package managers**, checked, covers all four. A sign-in by IAM needs `*.signin.aws.amazon.com` in Allowed domains as well.
2. **Setup script:** the one drafted in step 2. Don't ask about transcripts, and never ask for a key: in a session, Claude asks the user whether to save the conversation, and it is sent under their own sign-in.

**Settings from an earlier setup.** Versions of this skill before server 3.23 also had the user add a network secret for each instance's host (header `X-Jeeves-Event-Key`) and the variables `JEEVES_SHARE_TRANSCRIPTS` and `JEEVES_TRANSCRIPT_PROJECTS`. Look for them in each environment's settings, by name, and offer to remove them only when all of this holds:

- **Everything there is new enough.** Every instance whose host has such a secret runs 3.23.0 or later (`server_status`), and the people who use the environment have the plugin it serves now (here: `claude plugin list`; for a shared environment's other members, ask). The variables are for all instances at once, so when one is older, or can't be checked, leave everything: its transcripts still need it.
- **Everyone there is signed in** to each instance's connector on claude.ai (you: `server_auth_status`; other members: ask). Without the key, the conversations of someone who isn't are no longer saved, and nothing tells them.
- **Nobody uses the variables to save less.** You can't always see their values, so ask. `JEEVES_SHARE_TRANSCRIPTS` set to `false` means that nothing is saved from this environment and nobody is asked, and folders narrower than `/home/user` in `JEEVES_TRANSCRIPT_PROJECTS` mean that only those are. Without the variables, Claude asks everywhere, and saves for whoever chose always. When they want to keep that, `JEEVES_SHARE_TRANSCRIPTS=false` stays, or `JEEVES_TRANSCRIPT_PROJECTS` stays alone, and the rest goes.

Not seeing a secret doesn't prove that there is none: only people who may edit the environment see them. Then say what changes:

- Remove the secrets and both variables together, since with `JEEVES_SHARE_TRANSCRIPTS=true` alone a session can go on sending the old way and be refused. Leave every other secret and variable. No tool removes a network secret: the user does it in the environment's settings, under **Network secrets**. So have them remove the variables there too, under **Environment variables**, in one go.
- Do it when no session runs there whose transcript must be complete: a running one may keep the variables, and its sends then fail.
- Claude then asks the people who use the environment whether to save. Whoever wants no question first chooses always or never on the instance's **Connect** page, under **Saving your conversations**. In a shared environment, that goes for every member.
- `curl` on an instance's file addresses then needs a signed link (`server_download_link`, `server_upload_link`).
- If something fails afterwards, putting all of them back together restores the old way. A secret can't be read back: its value is the MCP key of the insider it was set up with, from the instance's dashboard. In a shared environment, that has to be an insider whose scopes cover only what every member may read.

**jeeves-admin:** when the environment's script already has this block, change nothing in it but the `section` lines and their comments: add the ones it lacks and keep every one it has (unless the user asks to correct or remove one), so that a new fleet joins the ones set up before. Tell the user that a session still signs in to AWS, and how, as [the reference](references/aws-sign-ins.md#what-to-tell-the-user) says for SSO and IAM.

## 4. Propose it

Where this session has tools for the cloud environment, read the environment it runs in and propose that environment's script and settings through them. A session can change only its own environment, and can't read another one's script. For each other one (often the Default), look it up (`list_environments`, then `get_environment` with its id) and say which environment each part is for. With no setup script there, print the whole script and the settings for the user to enter. With one, print the blocks to add to it, not a replacement, and ask the user to leave out any block their script already covers (the plugin installs). When the user pastes that script, give back the whole script with the additions in it instead. **jeeves-admin:** when that script may already have the jeeves-admin block, ask the user to paste it, since a second copy of the block is wrong and leaving it out loses the new fleet. Wherever this session has no such tools, print the script and the settings for the user to enter.

## 5. Check it

Ask the user to start a new session on each environment, and a new thread in each project, once its settings are saved: a running session keeps what it started with. What follows is checked in that new session, not in this one.

- At the session's start the hooks say nothing about Node. When one can't get the Node it needs, Claude is told why and tells the user: most often neither `nodejs.org` nor `registry.npmjs.org` is within the environment's network access. `node -v`, run by Claude, prints 24.14.0 or later.
- When an earlier setup's settings were removed: no removed variable is in the session; Claude asks whether to save the conversation (not where the user chose always or never, nor where a variable was kept that rules it out), and after a yes it is in the user's transcript folder from its first message on; `curl -fo` works with a signed link from `server_download_link`, and without one the same address is refused.
- **jeeves-admin:** the user can ask "Which jeeves-tools version is ready?". The answer is the version installed there, or the reason there is none, such as npm's registry being out of reach: fix what it names.
