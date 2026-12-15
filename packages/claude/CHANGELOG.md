# Changelog

All notable changes to this project will be documented in this file.

## [0.1.0] - 2026-12-15

### 🚀 Features

- *(claude)* Add the plugin package with the contracts and fixtures
- *(claude)* Skills, researcher and the plugins' static files
- *(claude)* Generate() builds the instance plugin and jeeves-skills
- *(claude)* Add the hook foundation
- *(claude)* Send hook requests through the proxy from code, on Node 24.14+
- *(claude)* Ground sessions, remind to search first, and guard tool calls

### 🐛 Bug Fixes

- *(claude)* Close the contract gaps the review found
- *(claude)* Pin the copied client's edges to Decision 181
- *(claude)* The review's findings on the generator
- *(claude)* Say which part of publicUrl is refused
- Answer the independent review of insider routes and server_record
- *(claude)* Break a stale hook lock by moving it aside, and release only your own
- *(claude)* Let the hooks run on any Node from 24.5.0
- *(claude)* Fail open at the process level, and retry a busy state rename
- *(claude)* One lock breaker at a time; clean up a failed lock write
- *(claude)* Pre-check before a break turn; test the purity scan
- *(claude)* Remove a lock whose handle fails to close; skip a turn on a gone lock
- *(claude)* Keep the first error when a lock cleanup fails
- *(claude)* Tighten the fetch and path guards after review
- *(claude)* Match quoted program paths in the command guards

### 🚜 Refactor

- *(claude)* Share the hooks' JSON parsing and the continuing-session rule
- *(claude)* Make the hook settings schema-first, and read a plain option as a list
- *(claude)* Read the own-name context from state in one place

### 📚 Documentation

- *(claude)* Say a discarded lock file has no live holder
- *(claude)* Describe the hooks, sign-in and limits
- *(claude)* Say when the update notice and the reminder apply

### 🧪 Testing

- *(claude)* Pin the version to the files without the manifest's version
- *(claude)* Say why the skills named but not shipped stay out
- *(claude)* Keep the Node check's script free of dependencies; document the name rule
- *(claude)* Count side-effect imports and re-exports in the Node check's purity test
- *(claude)* Make the command-scan timing test catch overlapping runs
- *(claude)* State the linear-scan reason exactly; shorten the timing input
