# PROJECT FUTURE — Repository Architecture Audit

**Audit date:** 2026-11-28 (UTC)  
**Working tree:** `arena/04ed0da5-bloxd-2022`  
**Purpose:** establish a verified baseline before staged expansion. This is an engineering inventory, not a claim that archived material is licensed for reuse.

## 1. Inputs actually available

The workspace is an existing Vite application, not the two repository ZIPs named in the project brief. Those files (`Bloxd-2022-main.zip` and `Bloxd-2022-arena-04ed0da5-bloxd-2022.zip`) were not found under `/home/user`, so a byte-for-byte comparison of those repository snapshots remains outstanding. Do not infer that the 2022 BloxdHop page or the other archive is a 2024 snapshot.

The September 2022 site archive is kept under `inspiration/bloxdhop-2022/`; its extracted reference copy is at `inspiration/bloxdhop-2022/extracted/` and ignored by Git. Its ZIP has 82 entries and the extracted reference tree has 45 files. It contains the archived page and bundled scripts/styles, plus downloader artifacts and third-party advertising/Firebase-related files. The reference tree is not an application dependency. Historical configuration and keys in archive bundles must never be copied into the new runtime. The app's own source/configuration was separately checked; no Firebase/ad credentials were found there.

The bloxd.io offline archive and recovered JavaScript files were found on the updated `origin/main` after fetching it, without switching branches, then copied into `inspiration/bloxd-io/`. The ZIP is about 13.47 MB, has 525 entries / 317 files (about 33.4 MB expanded), passed CRC validation, and contains no nested archives, path-traversal names or symlinks. Its 317-file extraction is at `inspiration/bloxd-io/extracted/` and ignored by Git. The folder also contains all 53 `restored*.js` files from `origin/main` (about 18.4 MB) under `restored-js/`. These are historical research inputs, not runtime modules; their licenses and provenance still require review before any reuse.

## 2. Repository shape and dependencies

The tracked application has 1,649 files. Main folders are `src/game/` (voxel/game systems), `src/ui/` (menus and touch input), `public/packs/` (texture packs), `public/textures/` (game and landing art), `public/static/` (fonts and historical stylesheet), and `scripts/` (tests, screenshots and texture utility). `dist/`, `node_modules/`, `screenshots/`, and extracted references are generated or research output, not core source. The production output is ignored.

There are no bundled GLTF/GLB/OBJ/FBX models or audio files. The avatar and block icons are generated procedurally; sound effects are generated with Web Audio.

Declared dependencies:

- Runtime: `noa-engine` 0.33.0; Babylon.js core 6.x (installed 6.49.0); `colyseus.js` 0.16.22; `nipplejs` 1.0.4.
- Build/test: Vite 5.4.21; Playwright Core 1.65.1; `@sparticuz/chromium` 158.0.0.
- Frontend deployment is Vite static output. Vite is configured to bind on `0.0.0.0`, supports the preview host, and builds to `dist/`.

## 3. What is implemented and verified

| Area | Actual implementation | Boundary / caveat |
| --- | --- | --- |
| Boot and home | Start gate then reconstructed September 2022-style home; name validation; seven image tiles; lobby-name, login notice, home links, options and loading state | Login is an explanatory notice, not authentication. The lobby picker does not provide a live server directory. |
| Voxel engine | noa + Babylon.js; chunk world; noa's terrain mesher; 24-block chunks; chunk streaming around the player; ambient occlusion; sky/fog/clouds; texture atlases | No custom greedy mesher, explicit frustum/occlusion system, WebGPU backend policy, shadow pipeline, or renderer benchmark suite has been added. Babylon/noa own the current rendering path. |
| Blocks and textures | 183-block registry, 8 categories, per-face materials; opaque/alpha atlases; plants and special materials; live pack swap | 8 packs with 199 files each (198 texture images plus preview per pack); provenance/redistribution rights need a dedicated check before expanding or redistributing. |
| Terrain | Seeded procedural terrain; 7 biomes; caves, ores, trees, flowers, water level, safe spawn search; bounded per-chunk generation work queue | Not worker-thread generation; no biome/structure authoring tools or versioned generator migration layer. |
| Player | noa movement, keyboard binds, sprint/crouch/jump, flight, block break/place/pick, 9-slot hotbar, water movement, sounds | No health, damage, hunger, survival inventory/economy, or authoritative server physics. Flight/creative behavior is local. |
| Inventory and saves | Search/category inventory and hotbar; 3 browser-local world slots; deterministic seed + changed-block map in localStorage | No account/cloud sync, cross-device/world export, IndexedDB quota strategy, schema version/migration, or collaborative persistence. Large save data can exceed localStorage quota. |
| Appearance/camera | Procedurally drawn skin atlas (18 head/body/leg choices), optional PNG overrides; six-box avatar; first/third/second person; nametags | No import/publish workflow, skin moderation, animation rig, or model format. |
| Touch | nipplejs virtual joystick, drag-look, jump/mine/place/fly/view/inventory buttons | Touch UI has no dedicated sprint button or user-configurable button layout. Desktop and mobile have automated smoke/feature coverage, but device/browser matrix remains incomplete. |
| Modes | Six original local maps: Parkour, Spleef, SkyWars, Bridge, Duels, Race; procedural map builders, checkpoints, laps, void reset, local Bridge goal counter | Peaceful/Classic is the generated sandbox, not a match. PvP, elimination, teams, loot, round lifecycle and scoring are not implemented as complete multiplayer rules. The mode labels are not evidence of multiplayer support. |
| Networking | Client protocol tables (28 C2S / 50 S2C), Colyseus join client and plain JSON WebSocket transport; move updates, simple chat, remote cosmetic avatars, incoming block changes | There is no game server in the repository. Integration tests use a fake WebSocket only. No authority, validation, matchmaking service, reconnection, persistence, moderation or security boundary exists yet. Do not describe this as production multiplayer. |
| Options and UI | General, controls, video, sound, texture packs, skin and multiplayer panels; FPS/coordinates; pause, chat/player list, credits, worlds, objective HUD | Friends, public server browser, profiles/accounts, publish/share, roadmap, feedback and community systems are absent. |

## 4. Existing game mechanics and maps

- **Peaceful / Classic:** endless locally generated terrain with block edits, local save slots, inventory and creative flight.
- **Parkour:** 34-step route, checkpoints, timer and finish condition.
- **Spleef:** breakable platform and local fall elimination/restart.
- **SkyWars:** six islands plus center island and void reset; no implemented kit/loot/last-player match lifecycle.
- **Bridge:** two sides and portal-like goals, local counter; not team assignment or a complete competitive match.
- **Duels:** arena geometry only; no health, attacks or winner adjudication.
- **Race:** oval route, six ordered gates, three-lap progress and timer.

Map definitions are generated in `src/game/maps.js`. No Bloxdy schematic files are included. The requested BedWars, Survival, Creative-as-a-separate-mode, OneBlock, Skyblock, Evil Tower, DoodleCube, Greenville and Cube Warfare are not implemented as real modes. No fake buttons for these are present.

## 5. UI and historical-reference boundary

`index.html` and `src/ui/ui.js` implement the Start gate and a functional local home/game UI. The live app does not run the archived React bundle. It uses the archived 2022 class vocabulary/copy as research, plus a stylesheet/fonts under `public/static/` and landing-page images under `public/textures/landing_page/`. Those assets' licenses/provenance are not yet fully documented. No 2024 bloxd.io archive was available for comparison. Archived script bundles, account systems, ads, analytics, and Firebase configuration remain outside runtime source and must not be copied into it.

## 6. Networking protocol reality

`src/game/net.js` declares protocol name arrays and derives numeric indices in order. The client can attempt Colyseus `joinOrCreate` or a plain WebSocket endpoint, send position/chat/block/cosmetic events and consume selected player/chat/block/teleport events. `src/game/remote.js` interpolates remote avatars and positions nametags. The current code does not define a compatible server schema, authority or trust model; the exact legacy protocol is only partially adapted and must be treated as an unverified interoperability surface until an owned server is running.

## 7. Bugs and engineering risks

### Fixed in this Phase 1 pass

- Entering a local minigame previously cleared `WorldStore.edits`; temporary player saves could then overwrite the classic save with an empty/arena edit map. World transitions now suspend persistence, use a temporary edit map, and restore the classic edit map, position and hotbar. Browser regressions verify the edit remains saved during arena play and is restored on return.
- Spleef's post-elimination tick previously treated the same player as falling on every frame. Finished games now stop repeating that fall transition; a regression asserts one elimination.

### Remaining, prioritized

1. **Save robustness:** localStorage is synchronous and quota failures are silently swallowed; no versioned schema or recovery/export exists.
2. **Mode lifetime:** start/stop/restart transitions need more full-state tests, especially exiting to home mid-arena and interacting with maps while connected.
3. **Multiplayer security:** all gameplay is client-authoritative; server-side validation and rate limits are absent because there is no server.
4. **Rendering scope:** requested renderer improvements (greedy mesh, culling controls, improved lighting/AO, shadows, water, WebGPU/WebGL2 selection) have not been implemented or benchmarked.
5. **Asset rights/provenance:** record the origin/license for every texture pack, font, CSS and generated/recovered image before enabling user redistribution or bundling more archive material.
6. **Deployment:** static Vercel frontend is suitable; persistent game servers need a separately operated host. No server deployment configuration exists.
7. **Performance:** one main-thread world-generation queue is time-sliced; worker generation, memory budgets, unload pressure and low-end phone baselines remain to be measured.

## 8. Baseline checks

After the Phase 1 changes, `npm test`, `npm run build`, and `npm run test:browser` passed. The browser chain covers the Start/home flow, desktop and phone smoke checks, drag-look, movement, inventory, packs, skins, camera modes, touch controls, local maps, the world-save regressions, Spleef elimination, and the fake-socket multiplayer client. The socket test remains a client-only simulation and does not validate an actual server.

Available test commands: `npm test`, `npm run test:browser`, `npm run test:features`, `npm run shots`, and `npm run shots:landing`. The browser network tests mock a socket and must not be presented as evidence of a real multiplayer server.

## 9. Staged roadmap

1. **Phase 1 — repository integration and engine stability:** preserve world state across mode/UI transitions; version and safely export saves; define asset provenance; add reliable regression and mobile performance baselines. (Started in this pass.)
2. **Phase 2 — classic gameplay and historical UI:** keep the working voxel foundation; complete core mode mechanics and accessible UI without copying archived proprietary implementation.
3. **Phase 3 — real multiplayer:** add a separately deployable modular Colyseus server, authoritative movement/block actions, lobby lifecycle, validated chat, reconnect, persistence and real end-to-end tests.
4. **Phase 4 — modes:** add each mode only with mechanics, maps, rules, scores and a verifiable offline/server test; no ornamental mode tiles.
5. **Phase 5 — community:** import/export, custom content APIs, publication, moderation, feedback and roadmap systems with clear rights and safety boundaries.
6. **Phase 6 — rendering/performance:** measurable chunk/mesh optimizations, lighting/water/particles and WebGPU fallback decisions against desktop/mobile baselines.
7. **Phase 7 — release:** security, compatibility, accessibility, production builds, mobile coverage and separate server deployment/runbooks.

The two named repository-snapshot ZIPs must still be provided before they can be individually inventoried or compared. The bloxd.io site archive and restored JavaScript files found on `origin/main` are now available as isolated references.

## 10. Recovered-bundle study and safe reuse

The bloxd.io offline archive's download report records a one-page capture on 2026-11-20, so it is a distinct recent snapshot, not a 2024 archive. Its recovered main bundle defines `availableGameNamesWithVariation` groups (including Survival, Creative, OneBlock, BedWars, SkyWars, Greenville and other names); this is useful for a future mode taxonomy, not evidence that those modes are implemented in this client. A large restored chunk also exposes Colyseus entity-shaped fields including `x/y/z`, `name`, `type` and `pose`, plus gamemode API names in documentation strings.

The restored files contain no project license or reuse grant. The companion `restored_decrypt .js` is not a decryption implementation: it is a generic Babel parse/generate pass with an empty AST visitor and a hard-coded personal macOS path. It is not imported or executed. To use the recovered material without copying proprietary implementation, `src/game/net.js` now preserves optional `type`, `pose` and `gamemode` fields from Colyseus schema entities; the browser regression covers that adapter. Future mode mechanics should be rewritten in the project's own modules, and archive keys, analytics, ad code, authentication code and bundled source must stay out of runtime code until reuse rights are verified.