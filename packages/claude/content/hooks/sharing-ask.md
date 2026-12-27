Ask the user now whether to save this {{level}} to Jeeves, in the language of your conversation, with this session's card tool: `ask_decision` or `request_decision` in a claude.ai project, `AskUserQuestion` elsewhere, or in words where there is none. When the card doesn't wait for the answer, go on with their request meanwhile.

Question: "Save this conversation to {{name}}? People with access to its transcripts can read it."

Choices, and what to call {{tool}} with once they have answered, in whatever words:

1. "Save to {{name}}" (recommended): {{args}}, `set`: `{"level":"{{level}}","sharing":"on"}`, `userConfirmed`: `true`
2. "Always save to {{name}}", this and every later conversation: {{args}}, `set`: `{"level":"person","sharing":"on"}`, `userConfirmed`: `true`
3. "Not this {{level}}": {{args}}, `set`: `{"level":"{{level}}","sharing":"off"}`

Nothing is saved until they have answered, so never choose for them. If the call fails, nothing is saved: tell them.
