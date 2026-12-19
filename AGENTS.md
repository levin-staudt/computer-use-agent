# Glide

Glide is a Node CLI with an Electron desktop interface. Keep the English and German UI responsive and interruptible.
The operator uses this Mac for other work. **Run all app launches, builds, tests and benchmarks
in Boat.** Local editing, Git and the Boat client are fine. Never commandeer the host desktop.

## Start here

- Use Node 24, npm and the checked-in lockfile. In Boat, run `npm ci`, then `npm run verify`.
- [Testing and benchmarks](agents/skills/benchmarks.md) covers sync, display setup, fixtures,
  measurements, comparison rules and how to retrieve results.
- [Desktop changes](agents/skills/desktop.md) covers input scope, window selection, IPC and stopping.
- For performance changes, record a clean revision in Boat with `npm run bench:history`.
  Follow [the measurement protocol](perf/METHOD.md). Commit the two generated files separately.
- Write realistic, goal-only test requests. Keep control names, shortcuts, step sequences,
  success checks and hidden fixture state out of the user prompt. Report interventions and failed attempts.
- Before changing behavior, add a reproducer. Keep production code independent of fixture IDs,
  model scripts and expected answers. Report the commands, environment and limits of each claim.

## Code map

- `src/cli/runtime.ts` owns the command lifecycle for both front ends. Keep Electron, speech models and credentials out of the CLI bundle. Check `npm run build:cli` and `node release/cli/glide.cjs --help` in Boat.
- `src/brain/client.ts` owns the authenticated local session. `src/brain/server.ts` hosts planning and review in a separate process. Keep desktop authority and emergency release in the client. Check the real process boundary with `sh scripts/boat-desktop.sh npm run test:interaction` and `sh scripts/boat-desktop.sh npm run test:gestures`.
- `src/ui` renders the floating React window, voice controls and turn interruption.
- `src/shared.ts` defines the isolated bridge. `src/main/preload.ts` exposes it.
- `src/main` handles windows, permissions, credentials, audio and cancellation.
- `src/core/agent.ts` runs the model loop. `session.ts` limits capabilities. `desktop.ts`
  is the only user-action adapter. Its private drag backend in `pointer.ts` owns press, motion and release as one operation. Do not add a per-action approval or an app picker.
- `bench` exercises production entry points. `tests` covers the product and benchmark logic.

## Rules for this repository

Use a personal sandbox, pass its explicit ID and reuse it across runs. Keep a sandbox the user
asked to leave running. Start with `boat new --personal --no-env` if a new isolated test VM
is needed. Keep user-authorized API keys in the VM vault. No secrets, real user files or accounts in fixtures.
Use the offline suite by default. Live tests require explicit authorization and incur API usage.

## Cloud sandboxes (Boat)

Use a Boat sandbox for builds, tests, untrusted code, Docker, and long jobs. Never run them on this computer.
Docs: https://docs.boat.dev/llms.txt. Prices and limits: run `boat limits`; never quote prices from memory.

- Create: `id=$(boat new --json | jq -r 'select(.event=="ready") | .id')`
- One-shot job: `boat run --push . -- npm test` (new sandbox, run, cost, delete; exits with the test exit code)
- Run: `boat exec "$id" --cwd my-app "npm test"` (30 s timeout; `--timeout 0` = no limit)
- Server: `boat exec "$id" --detach "npm run dev"`, then `boat exec "$id" --status <pid>`
- Copy files: `boat push "$id" ./my-app` (git-tracked files, to /home/user/my-app) or clone the repo inside the sandbox
- Public URL for a port: `boat ssh "$id" "host 3000 --private"`
- Always pass the sandbox id. `current` does not work in a non-interactive shell.
- When done: `boat stop "$id"` (keeps the disk for at least 14 days) or `boat delete "$id" --yes` (erases it)
