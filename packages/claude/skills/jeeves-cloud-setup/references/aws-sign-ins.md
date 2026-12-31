# Asking for the AWS sign-ins

jeeves-tools does nothing on AWS without a sign-in profile, and nothing in a session says which accounts a person works in. So always ask, before you draft the script, for whatever the user hasn't told you yet, and wait for the answer. Don't guess an answer, hand over a script with a placeholder in it, or leave the profiles out because nobody mentioned them.

A person may run many fleets of Jeeves instances, in any number of organisations and accounts, some by SSO and some by IAM, and add them one at a time ("set up the Acme fleet in this environment"). Ask about the accounts of the fleets they name, and take nothing from one account to another: each has its own way to sign in and its own permission set, with whatever name its organisation gave it.

First look for what is known: profiles already in this session's `~/.aws/config`, or in the script of the environment you are drafting for. Show them by account and permission set. When the user is adding a fleet, keep them all, unless the user wants one corrected or removed, and ask only about the new one; otherwise ask whether they are the right ones and all of them. Read no other AWS file.

## What to ask

Say why in one line: "jeeves-tools works on your AWS accounts, so your sessions need to know how you sign in to them." Then ask:

1. **Which AWS accounts will you sign in to?** For each, its 12-digit number and what you call it. For one that holds a Jeeves fleet, also the fleet's name and its home region, the one the fleet was set up in.
2. **For each account, is that sign-in SSO or IAM?** SSO: you start at your organisation's own page, such as `https://acme.awsapps.com/start`, and pick the account there. IAM: you sign in to that one account at the AWS console, with a user name and password.
3. **For each SSO account, which permission set?** It is the name listed under the account on that page, and can have any name, so don't suggest one. Someone who uses two in one account gives both.
4. **What is the address of the SSO page?** Once for each organisation, not for each account.

Someone who has these on their own computer can paste the `[sso-session …]` and `[profile …]` parts of `~/.aws/config` instead (on Windows `%USERPROFILE%\.aws\config`), never the file `credentials` beside it, which holds keys. Someone who already has a cloud environment that signs in to AWS can paste the part of its setup script that writes `~/.aws/config`, without any secret: take the accounts from what its lines write, not from the script's own comments, and ask which of them this environment needs, pointing out any whose name says production.

## What to work out yourself

Don't ask for these. Show them with the rest before the script is used, so that the user can correct them.

- **The profiles' names.** jeeves-tools expects no particular name. Take what the user calls the account, in lower case, with `-` for anything but letters and digits, and add the permission set where one account has two (`acme-poweruser`), or the organisation where two accounts would get the same name. Keep the names of profiles the user pasted or already has.
- **No name twice.** The script skips a profile or an `sso-session` whose name is already there. Rename a new or pasted one that clashes, also where another line refers to it, never the one already there.
- **The SSO page's region.** The page names it: `curl -sL <address> | grep -oE 'portal\.sso\.[a-z0-9-]+\.amazonaws' | head -n 1`. An address such as `https://ssoins-1234.portal.eu-west-1.app.aws` holds the region itself. Ask only when neither gives it: it is the "SSO Region" shown by **Access keys**, beside the permission set.
- **Each profile's default region.** The fleet's home region; without a fleet, the SSO page's, or `us-east-1` for an IAM account.

## What to check

- Each account number has 12 digits, and each page's address starts with `https://`. Ask again only for what is missing or looks wrong.
- No value holds a quote or a line break: each goes inside single quotes in the script.
- **No secret goes in.** When someone pastes an access key, a secret key, a password or a session token, don't repeat it or put it in the script; tell them to deactivate or change it, since it is now in this conversation. An IAM account needs no key either (below).
- A pasted profile with `sso_start_url` in it and no `sso_session` is the older form: write it as a sign-in session and a profile. One with `source_profile` needs that profile too.

## What to write

In the jeeves-admin block, beside the lines already there, which stay (a page that has its `sso-session` line needs no second one):

- **SSO:** one `section 'sso-session …'` line for each page, named after the organisation, and one `section 'profile …'` line for each account and permission set (`sso_role_name` is the permission set).
- **IAM:** no session, and this line for each account:

```bash
  section 'profile <profile>' 'region = <region>' || F=1
```

In both kinds, the first line of each profile, right after its name, is a comment that says what it is for, such as `'# Account 111122223333, fleet acme, home region us-east-1'` (no fleet: the account alone). Write the fleet's name as jeeves-tools takes it: two or more lower-case letters, digits or dashes, with a letter or digit at each end (`veterancrowd` for VeteranCrowd), and not a word of its own `fleet` command, such as `all` or `add`. Give a profile already in the script its comment too, once the user has said what it is for. A later session reads it to learn which profile belongs to a fleet, and you read it to show an IAM account's number.

With no SSO account, drop the `sso-session` line.

Before the user uses the script, list the sign-ins in it for them to confirm: account, SSO or IAM, permission set, and the name and regions you chose.

## What to tell the user

In each new session they sign in once Claude needs an account: Claude gives them a link to open. Nothing is stored in the environment.

- **SSO:** the page asks them to confirm a code. Claude carries on by itself once they approve. One sign-in covers every account on the same SSO page.
- **IAM:** the page gives them a code to paste back to Claude. The IAM user needs the AWS policy `SignInLocalDevelopmentAccess`. The sign-in lasts at most 12 hours.

The `jeeves-admin` plugin tells Claude how to do this as the session starts.

Setting up a fleet here gives a session the way to sign in to it. The session itself adds the fleet to jeeves-tools, from the profile and its comment: the script can't, because the plugin installs jeeves-tools only after it has run.

Leave the `section` lines out only when the user, asked, says that they want no sign-in in this environment. Then say plainly that jeeves-tools will be installed there but can't reach any AWS account until one is added.
