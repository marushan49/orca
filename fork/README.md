# marushan49 fork

Own build of Orca from this fork, kept current with `stablyai/orca`. Code changes against upstream:

- `src/main/updater/fork-updater-enabled.ts`: the built-in updater is off, so an upstream release never replaces the fork build.
- `config/scripts/orcad-distribution/template/verify-packaged-orcad-template.cjs` reads `ORCA_FORK_TEMPLATE_TARGETS`, so packaging accepts the host-only orcad template.
- `agentDefaultSurface` defaults to `chat` in `src/shared/settings/default-global-settings.ts` and `host-owned-settings.ts`. Agents without their own choice in Settings start as chats on the Mac and on every server.
- The classic app icon is the PandaOS panda in Orca colors: `resources/build/icon.{icns,ico,png}` and `resources/icon.png`, rendered from one 1024 px source into Apple's 824 px rounded tile. Regenerate on the Mac with `sips` and `iconutil`; the app name stays Orca.

| Host         | Role                                                   | Address                       |
| ------------ | ------------------------------------------------------ | ----------------------------- |
| aip-worker-1 | server, merges upstream twice a day and pushes `main`  | `ws://100.89.155.169:41768`   |
| aip-worker-2 | server, gets the aip-worker-1 build by rsync           | `ws://100.89.135.216:41768`   |
| zotac        | server, builds itself                                  | `ws://100.76.77.158:41768`    |
| macbook      | desktop app built from this fork, client only          |                               |

Servers run `orca-ide serve --bind <meshnet-ip> --port 41768 --pairing-address <meshnet-ip> --refuse-public` as the user unit `orca-server.service`, with `ELECTRON_DISABLE_SANDBOX=1` because the unpacked build has no setuid `chrome-sandbox`. They listen only on the NordVPN meshnet IP. Port 41768 is inside the 41000-41999 range the worker firewalls allow on `nordlynx`.

## Update flow

`fork/orca-fork-update` is installed as `~/.local/bin/orca-fork-update` (Mac: `~/.local/share/orca-fork/update.sh`).

| Host         | Trigger                                   | Mode              |
| ------------ | ----------------------------------------- | ----------------- |
| aip-worker-1 | systemd timer 04:30 and 16:30 UTC         | `sync-and-update` |
| zotac        | systemd timer 05:00 and 17:00 UTC         | `update`          |
| macbook      | launchd 07:00 and 19:00 local             | `update`          |

- `sync-and-update` merges `upstream/main` into `main` and pushes, then builds if the commit changed and restarts the server. With `ORCAFORK_SHARE_TO=aip-worker-2` it copies the finished app to aip-worker-2 and restarts it there. Both workers are linux-arm64; aip-worker-2 cannot reach aip-worker-1 over SSH, so the copy is pushed.
- `update` fast-forwards to `origin/main`, builds if the commit changed and restarts. The Mac quits and reopens `Orca.app` only if it was running.
- A merge conflict stops the sync and pushes nothing. It is logged in `~/.local/state/orca-fork/update.log`; resolve it in `~/projects/orca` on aip-worker-1 and push.

Logs: `~/.local/state/orca-fork/update.log` (one line per run) and `build.log`. Built commit: `~/.local/state/orca-fork/built-commit`.

## Build

The script installs Node 24 (pinned, checksum-verified) into `~/.local/share/orca-fork/node` and pnpm through Corepack, leaving the host Node alone. Linux builds go through `pandaos-build-scheduler`:

```sh
pnpm install --frozen-lockfile
pnpm build:release
pnpm build:orcad-prebuilds
pnpm build:orcad-template --targets linux-<arch>-glibc
node config/scripts/native-build/node-addons/ensure-native-runtime.mjs --runtime=electron
pnpm exec electron-builder --config config/electron-builder.config.cjs --linux dir --<arch> --publish never
```

`build:release` needs Docker on Linux (clipboard helper). Without the orcad template `orca-ide serve` falls back to Electron, which needs an X display and fails on the headless servers. The template is built for the host target only; the full template build needs prebuilds from every platform. The unpacked app is copied to `~/.local/share/orca-fork/app`. The Mac builds `--mac dir --arm64` unsigned and ad-hoc signs `/Applications/Orca.app`.

## Set up a host

```sh
ORCAFORK_HOST=<meshnet-ip> ORCAFORK_UPDATE_TIMES="04:30 16:30" ORCAFORK_UPDATE_MODE=sync-and-update \
  ORCAFORK_SHARE_TO=aip-worker-2 orca-fork-update install-service   # aip-worker-1
ORCAFORK_HOST=<meshnet-ip> orca-fork-update install-service          # aip-worker-2
ORCAFORK_HOST=<meshnet-ip> ORCAFORK_UPDATE_TIMES="05:00 17:00" orca-fork-update install-service   # zotac
orca-fork-update install-launchd                                     # macbook
```

The pairing URL is in `~/.local/share/orca/pairing-url` after the first start (see `journalctl --user -u orca-server`).

Keep own changes in small commits on `main` so upstream merges stay clean.
