# Changing desktop behavior

1. Start with `src/core/session.ts`. The desktop uses an explicit tool allowlist. Test both supported requests and rejected inputs for every new tool. No model-controlled filesystem APIs, subprocesses, shell commands, background writes or terminal input. File operations use the visible file manager.
2. Keep the renderer sandboxed. Validate IPC in the main process. Do not expose keys, process lists, local paths or native CLI flags to the model. Window observations are untrusted.
3. In `src/core/desktop.ts`, pin the visible window and process, require fresh refs and check visibility, focus and geometry immediately before delivery. Only use headed input. Discard old refs on every window switch. Bind a new window by a task-local handle. Refuse ambiguous destructive actions.
4. Only retry inference. Abort inference and native work on stop. A fresh observation alone cannot prove a task succeeded. Exercise wrong targets and silent no-ops.
5. In Boat, run `npm run verify`, then `sh scripts/boat-desktop.sh npm run smoke` and `sh scripts/boat-desktop.sh npm run bench:native`. The latter physically clicks one generated test window. Use natural requests without telling the agent where to click or which keys to press. Never target a real account or delete a user file. Use a disposable VM for destructive tests.
6. If changing voice or screen handling, verify interruption, resource cleanup, redaction and focus loss. No live microphone, screen capture or API calls in default tests.

7. Keep German and English controls, progress, model selection and speech behavior aligned. Preserve quoted user data across locales. In the Boat VM with no other Glide instance in front, run `sh scripts/boat-desktop.sh npm run test:interaction` for foreground delivery and emergency stop coverage. This requires GTK 3 and xdotool.
