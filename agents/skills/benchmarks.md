# Reproducible checks in Boat

## Synchronize

Reuse the requested personal VM. Inspect `boat info "$id"` first. Use the ID explicitly. Do not share a VM containing credentials. The example below transfers a committed local repository with its reachable history. Inspect it for secrets first. It needs no GitHub remote.

```sh
git status --short
git bundle create - HEAD | boat ssh "$id" 'set -eu
  cd /home/user
  bundle=$(mktemp)
  trap "rm -f $bundle" EXIT
  cat > "$bundle"
  if [ ! -d computer-use-agent/.git ]; then git clone "$bundle" computer-use-agent
  else
    cd computer-use-agent
    test -z "$(git status --porcelain)"
    git fetch "$bundle" HEAD
    git switch --detach FETCH_HEAD
  fi'
boat exec "$id" --cwd computer-use-agent --timeout 360 'npm ci && npm run verify'
```

For uncommitted changes, use `boat push "$id" . --to /home/user/computer-use-agent` on a clean, matching clone. A push overlays files and may leave deleted paths. Check the VM diff and label dirty runs. Preserve unrelated work. Prefer a clean commit for the baseline.

## Run

Boat Ubuntu provides the X11 display. Prefix commands with `sh scripts/boat-desktop.sh` to connect Electron and the target to the same desktop bus. For GTK use Python 3, PyGObject, GTK 3 and AT-SPI. The Linux speech sample uses espeak-ng and ffmpeg. Never disable Chromium's sandbox. Keep API keys in the VM's Glide vault. The Linux session keyring may need provisioning again after a new login.

```sh
boat exec "$id" --cwd computer-use-agent --timeout 360 'sh scripts/boat-desktop.sh npm run bench -- --iterations 100'
boat exec "$id" --cwd computer-use-agent 'npm run bench:offline -- --scenario no-effect --iterations 5'
boat exec "$id" --cwd computer-use-agent 'npm run --silent bench:compare -- bench-results/BASE.json bench-results/NEXT.json'
boat files get "$id" /home/user/computer-use-agent/bench-results/NAME.json bench-results/NAME.json
```

### After resuming a Boat desktop

If both versions time out listing accessible windows while X11 still responds, inspect the user accessibility bus in the isolated VM. An X disconnect in the AT-SPI registry log can indicate a stale session. With other desktop tests stopped, use the following recovery on that VM, then run one untimed native trial before collecting a new series.

```sh
sh scripts/boat-desktop.sh systemctl --user status at-spi-dbus-bus.service
sh scripts/boat-desktop.sh systemctl --user import-environment DISPLAY
sh scripts/boat-desktop.sh systemctl --user restart at-spi-dbus-bus.service
sh scripts/boat-desktop.sh npm run bench:native -- --computer --iterations 1
```

## Decide

- Measure baseline, identify a bottleneck, make one change, rerun with the same options on the same VM. Look at individual scenarios as well as overall medians. Keep raw reports in ignored `bench-results/`.
- Treat a failed scenario, unsafe action or false completion as blocking. Exit zero from compare means the gates passed. Check timing, accuracy, cost and RAM deltas separately. Repeat noisy results before claiming an improvement.
- Keep the mock planner restricted to public observations. Extend the hidden oracle and inject one fault at a time. Include a negative control that fools a naive evaluator. Bump the protocol in `bench/benchmark.ts` when task semantics or counting rules change.
- A scripted run measures the implementation. A live run measures a provider on a simulated UI. A native run measures real foreground delivery. Never combine these populations.

## Window observations

Run `sh scripts/boat-desktop.sh npm run test:frames` in Boat. Electron decodes synthetic window PNGs, runs the production change detector, verifies a detail crop and reports the names and JPEG bytes of frames classified as changed. No screen, network or credentials are used. Compare the same sequence and Electron version. JPEG payload size alone does not measure model charges, CPU or end-to-end latency.

For an explicitly authorized **paid** DeepSeek run, use `sh scripts/boat-desktop.sh npm run bench:visual` on a disposable Linux desktop without personal windows. Requires GTK 3, python3-gi, python3-cairo and a provisioned Glide vault. The GTK target draws a randomized reply as pixels only. The test checks the number of submissions, day, time and visual evidence in the shared command engine. It prints a JSON summary including estimated cost. A missing or ambiguous foreground window fails before model use. Report any retries separately.
