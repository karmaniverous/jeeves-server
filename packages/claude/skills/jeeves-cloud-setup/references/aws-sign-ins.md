# Asking for the AWS sign-ins

jeeves-tools does nothing on AWS without a sign-in profile, and nothing in a session says which accounts a person works in. So always ask, before you draft the script, and wait for the answer. Don't guess an answer, hand over a script with a placeholder in it, or leave the profiles out because nobody mentioned them.

A person may run many fleets of Jeeves instances, in any number of organisations and accounts, some by SSO and some by IAM, and add them one at a time ("set up the Acme fleet in this environment"). Ask about the accounts of the fleets they name, and take nothing from one account to another: each has its own way to sign in and its own permission set, with whatever name its organisation gave it.

First look for what is known: profiles already in this session's `~/.aws/config`, or in the script of the environment you are drafting for. Show them by account and permission set. When the user is adding a fleet, keep them all and ask only about the new one; otherwise ask whether they are the right ones and all of them. Read no other AWS file.

## What to ask

Say why in one line: "jeeves-tools works on your AWS accounts, so your sessions need to know how you sign in to them." Then ask:

1. **Which AWS accounts will you sign in to?** For each, its 12-digit number and what you call it.
2. **For each account, is that sign-in SSO or IAM?** SSO: you start at your organisation's own page, such as `https://acme.awsapps.com/start`, and pick the account there. IAM: you sign in to that one account at the AWS console, with a user name and password.
3. **For each SSO account, which permission set?** It is the name listed under the account on that page, and can have any name, so don't suggest one. Someone who uses two in one account gives both.
4. **What is the address of the SSO page?** Once for each organisation, not for each account.

Someone who has these on their own computer can paste the `[sso-session …]` and `[profile …]` parts of `~/.aws/config` instead (on Windows `%USERPROFILE%\.aws\config`), never the file `credentials` beside it, which holds keys. Someone who already has a cloud environment that signs in to AWS can paste the part of its setup script that writes `~/.aws/config`, without any secret: take the accounts from what its lines write, not from its comments, and ask which of them this environment needs, pointing out any whose name says production.

## What to work out yourself

Don't ask for these. Show them with the rest before the script is used, so that the user can correct them.

- **The profiles' names.** jeeves-tools expects no particular name. Take what the user calls the account, in lower case, with `-` for anything but letters and digits, and add the permission set where one account has two (`acme-poweruser`), or the organisation where two accounts would get the same name. Keep the names of profiles the user pasted or already has.
- **The SSO page's region.** The page names it: `curl -sL <address> | grep -oE 'portal\.sso\.[a-z0-9-]+\.amazonaws' | head -n 1`. An address such as `https://ssoins-1234.portal.eu-west-1.app.aws` holds the region itself. Ask only when neither gives it: it is the "SSO Region" shown by **Access keys**, beside the permission set.
- **Each profile's default region.** The one the user said their instances run in, else the SSO page's; for an IAM account, else `us-east-1`. jeeves-tools takes a fleet's own region from the fleet.

## What to check

- Each account number has 12 digits, and each page's address starts with `https://`. Ask again only for what is missing or looks wrong.
- No value holds a quote or a line break: each goes inside single quotes in the script.
- **No secret goes in.** When someone pastes an access key, a secret key, a password or a session token, don't repeat it or put it in the script; tell them to deactivate or change it, since it is now in this conversation. An IAM account needs no key either (below).
- A pasted profile with `sso_start_url` in it and no `sso_session` is the older form: write it as a sign-in session and a profile. One with `source_profile` needs that profile too.

## What to write

In the jeeves-admin block, beside the lines already there, which all stay (a page that has its `sso-session` line needs no second one):

- **SSO:** one `section 'sso-session …'` line for each page, named after the organisation, and one `section 'profile …'` line for each account and permission set (`sso_role_name` is the permission set).
- **IAM:** no session, and this line for each account:

```bash
  section 'profile <profile>' 'region = <region>' || F=1
```

With no SSO account, drop the `sso-session` line.

Before the user uses the script, list the sign-ins in it for them to confirm: account, SSO or IAM, permission set, and the name and regions you chose.

## What to tell the user

In each new session they sign in once Claude needs an account: Claude gives them a link to open. Nothing is stored in the environment.

- **SSO:** the page asks them to confirm a code. Claude carries on by itself once they approve. One sign-in covers every account on the same SSO page.
- **IAM:** the page gives them a code to paste back to Claude. The IAM user needs the AWS policy `SignInLocalDevelopmentAccess`. The sign-in lasts at most 12 hours.

The `jeeves-admin` plugin tells Claude how to do this as the session starts.

Leave the `section` lines out only when the user, asked, says that they want no sign-in in this environment. Then say plainly that jeeves-tools will be installed there but can't reach any AWS account until one is added.
