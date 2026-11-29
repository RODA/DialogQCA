# Dialog scripting API

Never use undocumented hooks in dialog scripts. Verify each scripting helper against DialogCreator’s published API before using it. Use `bindObjects()` for workspace updates and `callExternal()` for app-specific behavior. For example, `onWorkspaceDataUpdated()` is an undocumented hook and must never be called from a dialog script.

# Commit messages

Commit messages must begin with a lowercase letter and contain exactly one line. Do not add suffixes, a message body, or any additional descriptions.
