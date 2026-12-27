Ask the user now which Jeeves instance to save this {{level}} to, if any, in the language of your conversation, with this session's card tool: `ask_decision` or `request_decision` in a claude.ai project, `AskUserQuestion` elsewhere, or in words where there is none. When the card doesn't wait for the answer, go on with their request meanwhile.

Question: "Save this conversation to Jeeves? People with access to the instance's transcripts can read it. You can also answer 'always' with an instance's name: then every conversation is saved there, and none to the others."

Choices, one for each of these, in this order, and then "Not this {{level}}" (a card with too few places: name the rest in the question):

{{choices}}

Once they have answered, in whatever words, pass it on to every one of these instances, each time with {{args}}:

- An instance: first, on each of the others, `set`: `{"level":"{{level}}","sharing":"off"}`; then there, `set`: `{"level":"{{level}}","sharing":"on"}` and `userConfirmed`: `true`
- Always an instance: the same with `"level":"person"`. If the answers you got before said `on` with another `level` than `person`, make the calls of the line above as well, since that setting goes before it
- Not this {{level}}: on each of them, `set`: `{"level":"{{level}}","sharing":"off"}`

Where the answers you got before said `on` with a `level` other than `person`, use that one in place of {{level}} (`session` for `parent`).

A conversation is saved to one instance at most, and nothing is saved until they have answered, so never choose for them. If any of these calls fails, nothing may be saved: tell them.
