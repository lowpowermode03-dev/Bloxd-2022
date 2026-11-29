# BloxdHop independent game server

This is an independently implemented, separately deployable Colyseus server for the Classic sandbox in this repository. It does not connect to Bloxd.io, use its private services, or include its proprietary assets/code. It currently implements player presence and movement replication, chat, cosmetics, guarded block edits, deterministic-world seed metadata, and durable edited blocks. No other lobby names are registered as playable modes.

## Run locally

Requirements: Node.js 20+.

```sh
cd server
npm ci
npm test
npm start
```

The server listens on `0.0.0.0:2567`. World edit data is written atomically under `server/data/worlds/` by default; set `DATA_DIR` to a persistent mounted directory for deployment. `PORT` and `HOST` can also be configured. Runtime data is intentionally git-ignored.

The browser client connects through **Settings → Multiplayer**. Enter `ws://localhost:2567` for local development (use `wss://` with a TLS-terminating proxy for public deployments), choose lobby `classic`, and connect. Vite can supply a prefilled server endpoint via `VITE_GAME_SERVER_URL`; it is only a default, and saved user settings still take precedence. Deploy this process separately from static Vercel hosting. The WebSocket/HTTP server needs a public TCP endpoint and its data volume must persist across restarts.

## Docker

```sh
docker build -t bloxdhop-server ./server
docker run --rm -p 2567:2567 -v bloxdhop-worlds:/data bloxdhop-server
```

For the browser to connect, configure your host or reverse proxy for WebSocket upgrades and TLS, and set the client endpoint to that public `wss://` address. Do not expose the persistent data directory publicly.

## Protocol and limits

The server speaks the named Colyseus 0.16 messages used by `src/game/net.js`. Movement reports are rate-limited and large/implausible position jumps are rejected; block edits are range-, bounds-, and rate-checked. This protocol mirrors the existing legacy client and is **not** a competitive anti-cheat system: the current game client simulates movement locally, and the current Survival health/fall damage is client-side rather than server-authoritative. Production competitive modes require authoritative movement, health, and combat simulation. A single process and local JSON world persistence are intended for a small self-hosted server, not horizontal scaling. Back up the data volume.

## Verification

`npm test` launches a real server process and connects two actual Colyseus clients over WebSocket. It checks synchronized player state, chat, accepted movement, teleport rejection, block edit replication, and persistence after the room is recreated. From the repository root, `npm run test:server` runs that suite and a second real integration test using the app's `BloxdNet` adapter.
