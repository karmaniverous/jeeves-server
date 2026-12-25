# Asking for the AWS sign-ins

jeeves-tools does nothing on AWS without a sign-in profile, and nothing in a session says which ones a person needs. So always ask, before you draft the script, and wait for the answer. Don't guess a value, hand over a script with a placeholder in it, or leave the profiles out because nobody mentioned them.

First look for what is known: profiles already in this session's `~/.aws/config`, or in the script of the environment you are drafting for. Show them by name, account and role, and ask whether they are the right ones and all of them. Read no other AWS file.

## What to ask

Say why in one line: "jeeves-tools works on your AWS accounts, so your sessions need to know where you sign in." Then offer the two ways to answer.

**The quick way,** for someone who already uses jeeves-tools or the AWS command line on their computer: open the file `config` in the folder `.aws` in their home folder (`~/.aws/config`; on Windows `%USERPROFILE%\.aws\config`) and paste the parts that start with `[sso-session …]` and `[profile …]`. Not the file `credentials` beside it: that one holds keys.

**Question by question,** for everyone else. Questions 2 to 5 are answered by the page where they sign in to AWS (the "AWS access portal"). Ask for one sign-in for each AWS account they run instances in, and a second one for the same account when they use two roles there, such as one for daily work and one for setting up a fleet:

1. **A short name for this sign-in,** such as `acme`. When it has a name on your own computer, use the same one. Letters, digits, `-` and `_`.
2. **The address of the page where you sign in to AWS,** such as `https://acme.awsapps.com/start`.
3. **The region of that page.** Open the account there and, beside the role, select **Access keys**: it is the value beside **SSO Region**, such as `us-east-1`. Copy nothing else from that window, because it also shows keys.
4. **The account's number:** the 12 digits beside its name.
5. **The role you use there:** the name listed under the account, such as `JeevesUser`.
6. **The region your instances are in** (the fleet's home region), such as `us-east-1`. It can differ from the one in question 3.

Several sign-ins on the same page need questions 2 and 3 only once.

## What to check

- The address starts with `https://`, the account number has 12 digits, and both regions look like `us-east-1`. Ask again only for what is missing or looks wrong.
- No answer holds a quote or a line break: each goes inside single quotes in the script.
- **No secret goes in.** When someone pastes an access key, a secret key or a session token, don't repeat it or put it in the script; tell them to deactivate it, since it is now in this conversation. A profile that works by access keys can't be used here: ask for the sign-in page's values for that account.
- A pasted profile with `sso_start_url` in it and no `sso_session` is the older form: write it as a sign-in session and a profile. One with `source_profile` needs that profile too.

## What to write

In the jeeves-admin block, one `section 'sso-session …'` line for each sign-in page and one `section 'profile …'` line for each sign-in. Name the page's section after the organisation, such as `acme`.

Before you hand the script over, list the sign-ins in it, by name, account number and role, for the user to confirm.

Leave the `section` lines out only when the user, asked, says that they want no sign-in in this environment. Then say plainly that jeeves-tools will be installed there but can't reach any AWS account until one is added.
