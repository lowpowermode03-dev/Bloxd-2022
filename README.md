# BloxdHop — 2022 rebuild

A playable voxel sandbox that recreates the September 2022 BloxdHop client on
**[noa-engine](https://github.com/fenomas/noa)** + **Babylon.js**, textured with
the packs from **[bloxdy/texture-packs](https://github.com/bloxdy/texture-packs)**.

The look is not modernised: selected stylesheet, font and layout references are
based on the September 2022 archive (`inspiration/bloxdhop-2022/`). The extracted
archive is kept isolated as research material and is not a runtime dependency.

## Project Future audit

The working baseline, verified feature boundaries, asset/reference inventory,
known risks and staged roadmap are documented in
[`docs/PROJECT-FUTURE-ARCHITECTURE-AUDIT.md`](docs/PROJECT-FUTURE-ARCHITECTURE-AUDIT.md).
The offline site references live under `inspiration/bloxdhop-2022/` and
`inspiration/bloxd-io/`; they are research material, not application code.

## Run it

```bash
npm install
npm run dev        # http://localhost:8080
```

```bash
npm run build      # production bundle in dist/
npm run preview    # serve the built bundle
```

> If `npm install` fails with `UNABLE_TO_VERIFY_LEAF_SIGNATURE` (noa pulls two
> deps from GitHub tarballs), run it with the system trust store:
> `NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-certificates.crt npm install`

## Start button → the recovered home page

The app opens on a small launcher: the BloxdHop wordmark over the archived
landing photo and a single gold **Start** button. Start does three things the
2022 client could not do from a cold page: it unlocks the audio context, warms
the texture pack (all 198 PNGs plus both atlases) in the background, and then
fades out to reveal the **actual archived home page**.

That home page is not an approximation. Its structure, class names and copy were
reconstructed with the extracted reference at
`inspiration/bloxdhop-2022/extracted/bloxdhop.io/index.html` and its historical
React bundle `main.82e0f66b.js`, and it is styled by the project's stylesheet
(`public/static/css/bloxd-2022.css`) and fonts:

| Recovered piece | Behaviour |
| --- | --- |
| `Background` / `BackgroundFade` | blurred, 1.1× landing screenshot, cross-fading to the next one every 5 s |
| `EnterName` + `nameError` | names under four characters are refused with *"Enter a name with 4 or more characters"*; Enter plays |
| `ChooseGameWrapper` / `AvailableGame` | seven image tiles — Peaceful, BloxdHop (Parkour), Spleef, Skywars, Bridge, Duels, Race — with the 1.28× selection zoom and a hover description |
| `playAndLobbyWrapper` | gold **Play** and blue **Lobby**; Play is replaced by *"Loading game…"* until the pack is warm |
| `SelectLobby` | the Lobby button opens the archived *Join … Lobby* panel with a lobby-name field and the public-lobby list |
| `LoginDiv` | the Google **Login** button opens a notice explaining that Firebase sign-in is not part of a client-only rebuild |
| `TopRight` icons | sound and fullscreen toggles, drawn with the archived Font Awesome 5.15.4 solid font |
| `HomeScreenBottomRight` | Discord bubble, *Partners & Credits*, *CrazyGames* |

Ads, the cookie banner and the Firebase/analytics keys from the archive are
deliberately left out. **Worlds**, **Options** and **Multiplayer** sit under the
Play row as plain links, and the texture-pack line opens the pack picker.

Only one landing photo survives in the archive (`parkour/big-house-snip.jpg`).
The other tile and backdrop images are captured straight out of this game with
`npm run shots:landing`, which writes the same paths and file names the archived
client used:

```
public/textures/landing_page/<mode>/gamemode_selector.jpg   # tile
public/textures/landing_page/<mode>/screenie-min.jpg        # backdrop
```

The capture script waits for noa's chunk queues *and* its dirty-chunk scan to
settle before shooting, and raises the load radius through the options (noa
loads a **sphere** of chunks, so a wide arena needs a bigger radius than
gameplay uses or its far side never meshes).

## Controls

| Action | Keys |
| --- | --- |
| Move | `W A S D` / arrows |
| Jump | `Space` |
| Run | `Shift` |
| Crouch | `Ctrl` or `C` |
| Break block | Left mouse (hold to repeat) |
| Place block | Right mouse or `E` |
| Pick block | Middle mouse or `Q` |
| Hotbar | `1`–`9`, scroll wheel |
| Blocks / inventory | `Tab` or `I` |
| Fly (Creative Classic only) | `F`, or double-tap `Space` |
| Change perspective | `F5` (first / third / second person) |
| Chat | `T` |
| Player list | `P` |
| Restart minigame | `R` |
| Debug info | `F3` |
| Menu | `Esc` |

On a phone or tablet the keyboard is replaced by on-screen controls — see
[Touch controls](#touch-controls-nipplejs).

## Options

`Esc` → the recycled settings menu. Categories follow the original
(**General**, **Controls**) plus **Video**, **Texture Packs**, **Skin**,
**Sound** and **Multiplayer**.

* **General** — horizontal/vertical chunk load distance, show coordinates, show
  FPS, use old movement, disable bunny hopping, camera perspective, touch
  controls (auto/on/off), nametags, reset to defaults.
* **Controls** — mouse sensitivity, touchscreen sensitivity, invert Y, and the
  archived key-binding table.
* **Video** — field of view, clouds.
* **Texture Packs** — all eight packs, each with its own preview image and author
  credit. **Default is the default.** Picking one re-skins the live world
  instantly, with no reload and no remeshing.
* **Skin** — all 18 recovered character parts with live previews.
* **Sound** — on/off and volume (default `0.4`, the archived music volume).
* **Multiplayer** — server URL, lobby, transport, connect/disconnect and the
  connection status. See [Multiplayer](#multiplayer-client-only).

Options persist in `localStorage` under `bloxd2022.options`.

### Texture packs

| Pack | Author |
| --- | --- |
| Default | Bloxd |
| Default 2 (early access) | Harry |
| Simple Better | L16_F51620 |
| Tiny Bits | L16_F51620 |
| H4des | zero.red.eyes |
| JamBloxds | januaryboy |
| January 16x16 | januaryboy |
| Bare blox bones | a_i_x32 |

`npm run textures` re-fetches them. It clones/reads the texture-packs repo,
copies only the ~198 textures the block table needs, and bakes the `default`
pack in as a fallback for any file a pack doesn't override — so every pack is
complete. Each pack's `preview.jpg` comes from its own `_json/<id>.json`
`metaData.previewImage`.

## Worlds

Three world slots (`Esc` → Exit Game → **Worlds**, or the home screen). Terrain is
generated deterministically from a seed, so a save only stores the seed plus the
blocks you changed — saves stay tiny and a pack switch or reload never loses the
world. Stored under `bloxd2022.world.<slot>`.

## Skins

The archived client's cosmetics registry (`819.97c9cf86.chunk.js`) names 18
character parts across three slots, plus the `skinColour` tint each head uses.
Those names and colours are recovered verbatim in `src/game/skins.js`:

| Slot | Parts |
| --- | --- |
| Head | Bob, Emma, Leo, Isabel, Sanjay, Sara |
| Body | Bob, Emma, Light Blue Polo, Green Top With Rolled Up Sleeves, Khakis, Light Blue Crop Top |
| Legs | Bob, Emma, Navy Blue Jeans, Tan Shorts, Khakis, Navy Blue Denim Shorts |

The skin PNGs themselves are **not** in bloxdy/texture-packs — that repo ships
block textures and a few props, no player textures and no humanoid model. So each
part is drawn procedurally into the archived `componentAtlas` layout (a 3×2 grid
of 16 px tiles: front, back, top, bottom, left, right) using the recovered skin
tones, and mapped onto a six-piece avatar (head, body, two arms, two legs) that
walks, swings and turns its head with you.

Drop real files into `public/skins/<texture>.png` (e.g. `Bob.png`) and they are
picked up at boot and used instead of the drawn ones — no code change needed.

`Esc` → **Skin** lists all 18 cells with previews; picking one re-textures the
avatar immediately and persists to `bloxd2022.options.cosmetic`. Remote players
use the same atlas, so their chosen cosmetics show up on their avatars.

## Camera perspectives

`F5` cycles **first → third → second** person; the same three choices are chips
in General settings, and the choice persists.

* **First** — noa's eye camera, your own avatar hidden.
* **Third** — 4.2 blocks behind you, avatar visible.
* **Second** — 3.6 blocks *in front* of you with the camera yawed 180°, so you
  look back at your own face. The distance shortens automatically when terrain
  would clip the lens.

The second-person rig is applied after noa's own camera update
(`scene.onBeforeRenderObservable`), because noa only sweeps for collisions
behind the player.

## Touch controls (nipplejs)

Built on **[nipplejs](https://github.com/yoannmoinet/nipplejs)** — the same
library the 2022 client bundled. Enabled automatically on touch devices
(`ontouchstart` / `maxTouchPoints` / mobile UA), or forced with
General → **Touch Controls**: Auto / On / Off.

* **Left thumb** — a dynamic joystick that appears wherever you press; push past
  ~85% to sprint.
* **Right half of the screen** — drag to look, scaled by the archived
  touchscreen sensitivity.
* **Buttons** — break and place (hold to repeat), jump, perspective, blocks, and flight in Creative Classic only.

Touch play never takes pointer lock, and the stick releases itself whenever a
menu opens so nothing stays stuck down. (nipplejs 1.x names the stick element
`.joystick` and hands its payload over as `evt.data`; the code accepts the older
0.9 shape too.)

## Minigames

Six original arenas, in the spirit of the mode list in
[Bloxdy/schematics](https://github.com/Bloxdy/schematics). **No schematic files
are copied into this project** — that repo's licence forbids use outside
Bloxd.io, so every block here is placed by our own generator in `src/game/maps.js`.

| Mode | Arena | Objective |
| --- | --- | --- |
| Parkour | Sky Steps | a 34-step spiral with 6 checkpoints and a gold finish pad |
| Spleef | Collapse | three shrinking discs — break the floor, don't fall |
| Skywars | Ring Islands | six spawn islands around a centre island, void between |
| Bridge | Two Sides | bridge the gap and reach the enemy portal, first to 5 |
| Duels | Pit Arena | walled arena, cover pillars, lava moat |
| Race | Loop Circuit | three laps through six gates, in order |

Pick a mode from the chips on the home screen, or open **Games** for the
descriptions. Arenas load into a void world (`worldgen.voidMode` +
`setOverlay()`), so only the map exists — no terrain, no trees, nothing to walk
off into. The rules engine (`src/game/minigames.js`) runs checkpoints, laps,
goals, the timer and the objective HUD; `R` restarts, and falling out of the
world respawns you at your last checkpoint (or eliminates you in Spleef).
Choosing **Classic** returns you to the endless terrain world with your edits
intact. Set **Settings → General → Play Style → Survival** to show the health
bar, take damage from hard falls, slowly regenerate health after staying safe,
and respawn at the world spawn if health reaches zero. Flight is available in
Creative Classic only—not Survival or any minigame. This is a survival foundation, not a
complete adventure system yet: there are no hostile mobs, hunger, or survival
crafting progression. Health/damage are currently client-side, including when
connected to the server.

## Multiplayer

This repository now includes an independently implemented, separately deployable Colyseus server for the **Classic shared sandbox**. The server is in `server/`; it does not connect to Bloxd.io or use private/proprietary services. It currently supports player state/movement replication, cosmetics, chat, range-checked block changes, and persisted shared-world edits. Only `classic` is registered as a server lobby; other client-side minigames are not yet network game modes.

Start the server with Node.js 20+:

```sh
cd server
npm ci
npm test
npm start
```

It listens on `0.0.0.0:2567` and stores world changes under `server/data/worlds/` by default. Set `DATA_DIR` to a persistent mounted directory when deploying. Deploy this long-running process separately from the static frontend (including Vercel); use a WebSocket-capable host/reverse proxy with TLS for public access. Details and Docker instructions are in [`server/README.md`](server/README.md).

In the app, open **Multiplayer** and enter the server endpoint (for local development `ws://localhost:2567`), lobby `classic`, and your player name, then connect. `VITE_GAME_SERVER_URL` can prefill the endpoint at frontend build time. The app switches to the room's deterministic world seed and isolates online edits from the user's existing local save; disconnecting restores the local world. Online shared edits are persisted by the server.

The client retains the recovered message names and ordering in `src/game/net.js`, plus its remote avatar, nametag, chat, and block-sync handling. Plain WebSocket framing remains a client transport option, but this included server currently implements Colyseus only.

The server is a small self-hosted implementation, not an anti-cheat platform: the legacy client simulates movement locally, so competitive modes need input-authoritative simulation and additional security work. Do not point it at third-party services without authorization. This project is independent of Bloxd.io; official service authentication and compatibility are out of scope.

`npm run test:server` launches the real server and connects both Colyseus clients and the actual `BloxdNet` app adapter. It verifies peer synchronization, chat, movement, block updates, and persistence across room recreation. Existing fake-socket browser tests remain useful for UI behavior, but are not the real-server verification.

## How it fits together

```
src/main.js              boot: options -> pack -> atlas -> engine
src/ui/ui.js             home screen, settings, inventory, worlds, HUD
src/game/
  blocks.js              183 blocks, 8 categories, per-face texture mapping
  textures.js            pack PNGs -> two vertical-strip atlases (opaque/alpha)
  register.js            noa block + material registration, plant cross-meshes
  worldgen.js            7 biomes, ores, caves, trees, flora, spawn search
  noise.js               seeded simplex/value noise, point grids
  engine.js              noa options (archived values), sky/fog/clouds
  player.js              movement, creative flight, health/fall damage, block actions
  storage.js             seed + edits persistence, 3 slots
  icons.js               isometric block icons drawn from the pack PNGs
  sound.js               procedural WebAudio SFX
  settings.js            defaults, slider ranges, key bindings
  skins.js               18 recovered cosmetics -> procedural skin atlases
  avatar.js              six-piece player model, walk/swing/head animation
  viewmode.js            first / third / second person camera rigs
  maps.js                six original minigame arenas
  minigames.js           arena rules: checkpoints, laps, goals, respawns
  net.js                 recovered protocol + Colyseus / WebSocket client
  remote.js              remote avatars, nametags, position interpolation
src/ui/
  touch.js               nipplejs joystick, look zone, touch buttons
```

**Atlases.** noa 0.33 merges every atlased block face into one mesh per chunk. Two
strips are built — 150 opaque tiles and 29 cut-out tiles (leaves, glass), each tile
normalised to 16×16. Plants, water and light-emitting blocks get their own Babylon
materials, registered with noa as `renderMaterial`.

**Avatars.** noa replaces Babylon's mesh selection with its own octree, so a mesh
added straight to the scene is never drawn. Avatar parts are registered with
`rendering.addMeshToScene(mesh, false)` (dynamic content) and placed in noa's
*local* frame — the engine rebases the world origin as you travel, so global
coordinates would draw them kilometres away. `CreateBox` also winds its back and
side faces from the top edge, so those tiles need their V range swapped to keep
hair above the chin.

**Live pack swap.** noa has no `Engine.dispose()`, so the engine is never rebuilt.
Instead the new pack's pixels are pushed straight into the existing
`RawTexture2DArray` objects (the tile layout is identical across packs), and the
non-atlased materials are re-pointed at the new PNGs.

## Tests

```bash
npm test           # headless worldgen/block-table checks (Node, no browser)
npm run test:browser   # boots the real game in Chromium and plays it
npm run shots      # writes screenshots/ for eyeballing
npm run shots:landing  # re-captures the home-page tiles and backdrops
```

`test:browser` needs a dev server running. It runs three suites:

1. `smoke-test.mjs` — the main play-through: the Start gate, the recovered home
   page (backdrop, all seven tiles and their artwork, the four-character name
   rule, the Lobby and Login panels, hover tooltips, a 390 px phone layout),
   then block face materials, break/place, inventory, every settings category,
   a live pack swap and back, walking, jumping, Creative Classic flight, persistence.
2. `draglook-test.mjs` — a pointer-lock-denied run that checks the drag-to-look
   fallback.
3. `features-test.mjs` — the newer features: all 18 skin parts and a live skin
   swap, the three camera rigs, the nipplejs stick actually moving the player,
   all six arenas (checkpoints, void falls, breakable spleef floors, skywars
   islands), terrain generation at 10 000 / 25 000 / 120 000 blocks out, and the
   multiplayer client against an injected fake WebSocket — join, peers,
   cosmetics, nametags, chat, block sync, player list, disconnect and the
   unreachable-server error path. **No server is started.**

Each suite also asserts that no page errors were logged, and writes
`screenshots/feat-*.png` for eyeballing. They use `@sparticuz/chromium` and unpack
the NSS/NSPR libraries that package ships with, so they work on a plain Linux box.

Run one on its own with e.g. `npm run test:features`.

Headless Chromium rasterises WebGL in software, so the suite asserts on the CPU
cost of a frame rather than wall-clock fps.

## Embedded / no pointer lock

If pointer lock is refused — a sandboxed iframe, or a browser that doesn't support
it — the game falls back to the 2022 client's `dragCameraOutsidePointerLock`
behaviour: **drag to look around, click to break, right-click to place.** A hint
appears at the top of the screen. Nothing else changes.

## Credits

Original game by Arthur (bloxd.io). Voxel engine: noa-engine by Andy Hall (MIT) —
also what the original client used. Rendering: Babylon.js. Textures:
bloxdy/texture-packs contributors. Touch controls: nipplejs by Yoann Moinet (MIT).
Multiplayer client: colyseus.js (MIT). Fonts: PixelIntv and FFFFORWA, from the
archived client.

The minigame arenas are original work inspired by the mode names in
Bloxdy/schematics; none of those schematic files are included, as their licence
(Bloxd.io Community Schematic License v1.0) restricts use to Bloxd.io itself.
