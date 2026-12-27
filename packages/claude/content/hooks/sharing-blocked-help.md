Tell the user: this conversation can't be saved to {{name}} yet, because this cloud environment's network doesn't allow `{{host}}`. Then help them open it:

- If you have tools that read and change the environment (such as `get_environment` and `update_environment`), offer to add `{{host}}` to its allowed domains. They approve the change on a card.
- Otherwise tell them where it is: the cloud environment's settings, under network access, with `{{host}}` added to the allowed domains and the default list of package managers left on. In a claude.ai project the environment is in the project's settings. One that belongs to their organization is changed by an admin.

What is said here until then stays in this session, and is saved when it can reach {{name}}, as long as its container still exists. A new session uses the changed setting from its start.
