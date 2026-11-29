/**
 * Wires noa + textures + worldgen + player + UI together.
 */

import { createNoa, dressScene, gateInputs } from './engine.js'
import { BlockRegistry } from './register.js'
import { WorldGen, FLOOR } from './worldgen.js'
import { Player } from './player.js'
import { Sound } from './sound.js'
import { WorldStore } from './storage.js'
import { loadPackImages, buildAtlases, swapTerrainAtlases } from './textures.js'
import { clearIconCache, tagImages } from './icons.js'
import { ID } from './blocks.js'
import { Avatar } from './avatar.js'
import { ViewMode } from './viewmode.js'
import { BloxdNet } from './net.js'
import { RemotePlayers } from './remote.js'
import { Minigames } from './minigames.js'
import { VIEW_LABELS } from './viewmode.js'
import { TouchControls } from '../ui/touch.js'
import { loadSkinOverrides, normaliseCosmetic } from './skins.js'


const MAX_Y = 128

export class Game {
    constructor(ui, opts, images, atlases) {
        this.ui = ui
        this.opts = opts
        this.images = images
        this.atlases = atlases

        /** key -> voxel id, handy for the UI and for debugging. */
        this.blockIds = ID

        this.store = new WorldStore()
        this.worldgen = new WorldGen(this.store.seed, 24)
        this.sound = new Sound(opts)

        const start = this.store.player || this.worldgen.findSpawn()
        this.noa = createNoa(document.getElementById('noa-container'), {
            ...opts,
            playerStart: start,
        })

        this.registry = new BlockRegistry(this.noa, opts.texturePack, atlases)
        this.registry.registerAll()

        this.scene = dressScene(this.noa, opts)
        this._wireWorld()

        this.player = new Player(this)
        this.applyMovementOptions()

        ui.attachGame(this)
        this._wirePointerLock()
        this._wireHud()

        // --- avatars, camera, multiplayer, minigames, touch ---------------
        this.skinOverrides = null
        this.avatar = new Avatar(this.noa, normaliseCosmetic(opts.cosmetic), null)
        this.view = new ViewMode(this.noa, opts, () => this.avatar, (mode) => {
            this.ui.renderStatus()
            this.ui.flashMessage(VIEW_LABELS[mode] || mode)
        })
        this.net = new BloxdNet()
        this.remote = new RemotePlayers(this, document.getElementById('nametags'))
        this.minigames = new Minigames(this)
        this.touch = new TouchControls(this, opts)
        this._wireNet()
        this._wireFrame()
        this.touch.refresh()

        // Real skin PNGs, if any have been dropped into public/skins/.
        loadSkinOverrides().then(map => {
            if (!map.size) return
            this.skinOverrides = map
            this.avatar.setCosmetic({ ...this.avatar.cosmetic })
            this.avatar.overrides = map
            for (const e of this.remote.entries.values()) {
                e.avatar.overrides = map
                e.avatar.setCosmetic({ ...e.avatar.cosmetic })
            }
            this.ui.skinOverrides = map
            this.ui.refreshSkinPreview?.()
        })

        if (opts.gamemode) this.minigames.start(opts.gamemode)
        if (opts.autoConnect && opts.serverUrl) {
            this.connectMultiplayer().catch(() => { /* status shown in the UI */ })
        }
    }

    /* --------------------------- helpers ------------------------------ */

    playerPos() { return this.noa.entities.getPosition(this.noa.playerEntity) }

    cycleViewMode() { return this.view.cycle() }

    teleportPlayer(pos) {
        this.noa.entities.setPosition(this.noa.playerEntity, pos[0], pos[1], pos[2])
        const body = this.noa.entities.getPhysics(this.noa.playerEntity).body
        body.velocity[0] = body.velocity[1] = body.velocity[2] = 0
    }

    /** Switch to an empty world containing only the arena blocks. */
    enterVoidWorld(blocks) {
        if (!this._classicWorldState) {
            // Keep the player's actual classic position and edits separate from
            // temporary arena play. A delayed localStorage save must not persist
            // the void world's empty edit map over a real world save.
            this.player.persist()
            this._classicWorldState = {
                edits: this.store.edits,
                player: this.store.player ? [...this.store.player] : null,
                hotbar: this.store.hotbar ? [...this.store.hotbar] : null,
                selected: this.store.selected,
                dirty: this.store._dirty,
            }
            this.store.suspendPersistence(true)
            this.store.edits = new Map()
        }
        this.worldgen.voidMode = true
        this.worldgen.setOverlay(blocks)
        this._invalidateAround()
    }

    leaveVoidWorld() {
        this.worldgen.voidMode = false
        this.worldgen.setOverlay(null)
        this._invalidateAround()

        const classic = this._classicWorldState
        if (classic) {
            this.store.edits = classic.edits
            this.store.player = classic.player
            this.store.hotbar = classic.hotbar
            this.store.selected = classic.selected
            this.store._dirty = classic.dirty
            this.player.hotbar = classic.hotbar ? [...classic.hotbar] : [...this.player.hotbar]
            this.player.selected = classic.selected || 0
            this._classicWorldState = null
            this.teleportPlayer(classic.player || this.worldgen.findSpawn())
            this.ui.renderHotbar()
            this.store.suspendPersistence(false)
            return
        }

        this.store.edits.clear()
        this.teleportPlayer(this.worldgen.findSpawn())
    }

    /**
     * Force every loaded chunk to regenerate. noa's invalidateVoxelsInAABB only
     * reads box.base / box.max, and treats non-finite bounds as literal chunk
     * indexes -- so an infinite box invalidates the whole world.
     */
    _invalidateAround() {
        const inf = Infinity
        this.noa.world.invalidateVoxelsInAABB({
            base: [-inf, -inf, -inf],
            max: [inf, inf, inf],
        })
    }

    /* ------------------------- multiplayer ---------------------------- */

    _enterMultiplayerWorld() {
        if (this._multiplayerWorldState) return
        // Preserve the player's local single-player save and suspend writes while
        // the shared server world is active; reconnecting must not overwrite it.
        this.player.persist()
        this._multiplayerWorldState = {
            edits: this.store.edits,
            player: this.store.player ? [...this.store.player] : null,
            hotbar: this.store.hotbar ? [...this.store.hotbar] : null,
            selected: this.store.selected,
            dirty: this.store._dirty,
            worldgen: this.worldgen,
        }
        this.store.suspendPersistence(true)
        this.store.edits = new Map()
        this.worldgen = new WorldGen(`connecting-${this.store.seed}`, 24)
        this._invalidateAround()
    }

    _leaveMultiplayerWorld() {
        const local = this._multiplayerWorldState
        if (!local) return
        this.store.edits = local.edits
        this.store.player = local.player
        this.store.hotbar = local.hotbar
        this.store.selected = local.selected
        this.store._dirty = local.dirty
        // WorldGen's biome noise caches are shared statics, so construct a
        // fresh local generator rather than reusing the old object after the
        // multiplayer seed has replaced those caches.
        this.worldgen = new WorldGen(this.store.seed, 24)
        this.worldgen.voidMode = local.worldgen.voidMode
        this.worldgen.setOverlay(local.worldgen.overlay)
        this._multiplayerWorldState = null
        this.store.suspendPersistence(false)
        this._invalidateAround()
        if (local.player) this.teleportPlayer(local.player)
        this.ui.renderHotbar()
    }

    async connectMultiplayer() {
        const o = this.opts
        return this.net.connect({
            endpoint: o.serverUrl,
            lobby: o.lobbyName,
            name: o.playerName || 'Player',
            cosmetic: normaliseCosmetic(o.cosmetic),
            gamemode: o.playStyle || 'creative',
            transport: o.netTransport,
            playerId: this.store.seed,
        })
    }

    disconnectMultiplayer() { this.net.disconnect() }

    _wireNet() {
        const net = this.net
        net.on('status', (s, detail) => {
            this.ui.onNetStatus(s, detail)
            if (s === 'offline' || s === 'error') this._leaveMultiplayerWorld()
            // Going online unpauses the world even with a menu up; going offline
            // re-freezes it. Re-apply whatever the current menu state implies.
            if (this.ui.inGame) this.pauseForMenu(this.ui.isMenuOpen())
        })
        net.on('joined', () => {
            this._enterMultiplayerWorld()
            this.ui.flashMessage('Connected')
            this.ui.renderPlayerList()
        })
        net.on('left', () => {
            this.remote.clear()
            this.ui.renderPlayerList()
            this.ui.flashMessage('Disconnected')
        })
        net.on('player', (p) => {
            this.remote.upsert(p)
            this.ui.renderPlayerList()
        })
        net.on('playerLeft', (id) => {
            this.remote.remove(id)
            this.ui.renderPlayerList()
        })
        net.on('swing', (id) => this.remote.swing(id))
        net.on('chat', (m) => this.ui.addChat(m.name, m.message))
        net.on('blocks', (data) => this._applyRemoteBlocks(data))
        net.on('teleport', (data) => {
            const p = data?.pos || data?.position
            if (Array.isArray(p) && p.length === 3) this.teleportPlayer(p)
        })
        net.on('initialInfo', (data) => {
            if (data?.worldSeed && this._multiplayerWorldState) {
                this.worldgen = new WorldGen(data.worldSeed, 24)
                this._invalidateAround()
            }
            if (data?.spawn) this.teleportPlayer(data.spawn)
        })
        net.on('error', (m) => this.ui.flashMessage(String(m).slice(0, 80)))
    }

    _applyRemoteBlocks(data) {
        const list = Array.isArray(data) ? data : (data?.changes || data?.blocks)
        if (!Array.isArray(list)) return
        for (const c of list) {
            const pos = c.pos || c.position || c
            const id = c.toBlock ?? c.id ?? c.block
            if (!Array.isArray(pos) || pos.length < 3) continue
            this.noa.setBlock(id | 0, pos[0], pos[1], pos[2])
            if (this._multiplayerWorldState) this.store.setBlock(pos[0], pos[1], pos[2], id | 0)
        }
    }

    /* ---------------------------- per frame ---------------------------- */

    _wireFrame() {
        const noa = this.noa
        const local = [0, 0, 0]

        noa.on('beforeRender', (dt) => {
            const pos = this.playerPos()
            const body = noa.entities.getPhysics(noa.playerEntity).body
            const speed = Math.hypot(body.velocity[0], body.velocity[2])

            // Own avatar: feet position, facing the camera heading. noa rebases
            // the world origin as you travel, so Babylon needs local coords.
            noa.globalToLocal(pos, null, local)
            this.avatar.update(local, noa.camera.heading, noa.camera.pitch, speed, dt)

            this.remote.update(dt)
            this.net.tickMove(dt, pos, noa.camera.heading, noa.camera.pitch, { flying: this.player.flying })
            if (this.minigames.running) this.minigames.tick(dt, pos)
        })
    }

    /* --------------------------- world data -------------------------- */

    _wireWorld() {
        const noa = this.noa
        const queue = []
        /** Exposed so tests/capture scripts can wait for generation to settle. */
        this._genQueue = queue

        noa.world.on('worldDataNeeded', (id, array, x, y, z) => {
            queue.push({ id, array, x, y, z })
        })

        // Generate on a time budget: a chunk costs a few ms, so filling a fixed
        // count per interval would starve the render loop on slower machines.
        const BUDGET_MS = 4
        this._genTimer = setInterval(() => {
            if (!queue.length) return
            const deadline = performance.now() + BUDGET_MS
            do {
                const req = queue.shift()
                if (!req) return
                const size = req.array.shape[0]
                if (req.y > MAX_Y) {
                    noa.world.setChunkData(req.id, req.array, null, 0)
                } else if (req.y + size <= FLOOR) {
                    noa.world.setChunkData(req.id, req.array, null, ID.bedrock)
                } else {
                    this.worldgen.generate(req.array, req.x, req.y, req.z, this.store.edits)
                    noa.world.setChunkData(req.id, req.array)
                }
            } while (queue.length && performance.now() < deadline)
        }, 10)
    }

    /* ------------------------ pause / resume ------------------------- */

    /**
     * True when we're playing without pointer lock, so mouse presses mean
     * "drag to look" and block actions resolve on release instead of on press.
     */
    get dragLookActive() {
        return this.ui.inGame && !this.ui.isMenuOpen() &&
            !this.touch.enabled && !this.noa.container.hasPointerLock
    }

    /**
     * Freeze the world and release the mouse while a menu is up.
     * Online the world keeps ticking -- other players keep moving and our own
     * position keeps streaming -- but input stays gated until the menu closes.
     * Touch mode never takes pointer lock: the on-screen stick owns the pointer.
     */
    pauseForMenu(paused) {
        const online = !!this.net?.connected
        this.noa.setPaused(paused && !online)
        gateInputs(this.noa, !paused)
        this.noa.container.setPointerLock(!paused && !this.touch?.enabled)
    }

    /* ------------------------- pointer lock -------------------------- */

    _wirePointerLock() {
        const noa = this.noa
        const el = noa.container.element

        // This event is emitted by the container, not the engine.
        noa.container.on('lostPointerLock', () => {
            // Touch play has no pointer lock at all, so losing it isn't a menu request.
            if (this.touch.enabled) return
            if (this.ui.inGame && !this.ui.isMenuOpen()) this.ui.openSettings()
        })
        noa.container.on('gainedPointerLock', () => {
            noa.camera.sensitivityMultOutsidePointerlock = 0
            this.ui.setDragLook(false)
        })

        // Pointer lock can be refused (sandboxed iframe, some mobile browsers).
        // The 2022 client had `dragCameraOutsidePointerLock`, so fall back to
        // drag-to-look rather than leaving the camera stuck.
        let dragging = false, moved = 0, button = 0

        const noLock = () => this.ui.inGame && !this.ui.isMenuOpen() &&
            !this.touch.enabled && !noa.container.hasPointerLock

        // Capture phase, so this runs before game-inputs turns the press into a
        // `fire` event that would break a block.
        el.addEventListener('pointerdown', (ev) => {
            if (!noLock()) return
            dragging = true
            moved = 0
            button = ev.button
            noa.camera.sensitivityMultOutsidePointerlock = 1
            this.ui.setDragLook(true)
        }, { capture: true })
        window.addEventListener('pointermove', (ev) => {
            if (!dragging) return
            moved += Math.abs(ev.movementX || 0) + Math.abs(ev.movementY || 0)
        })
        window.addEventListener('pointerup', () => {
            if (!dragging) return
            dragging = false
            noa.camera.sensitivityMultOutsidePointerlock = 0
            // A drag looks around; a click still breaks / places.
            if (moved < 6 && noLock()) {
                const tgt = noa.targetedBlock
                if (tgt) {
                    if (button === 0) this.player.breakBlock(tgt)
                    else if (button === 2) this.player.placeBlock(tgt)
                    else if (button === 1) this.player.pickBlock()
                }
            }
        })

        // Clicking back into the world tries to re-lock the pointer.
        el.addEventListener('mousedown', () => {
            if (noLock()) noa.container.setPointerLock(true)
        })
    }

    /* ------------------------------ HUD ------------------------------ */

    _wireHud() {
        const noa = this.noa
        let acc = 0
        noa.on('beforeRender', (dt) => {
            acc += dt
            const fps = noa.rendering.engine.getFps()
            this.ui.tickFps(dt, fps)
            if (acc < 180) return
            acc = 0
            const pos = noa.entities.getPosition(noa.playerEntity)
            const col = this.worldgen.column(Math.floor(pos[0]), Math.floor(pos[2]))
            this.ui.updateCoords(pos, col.biome.name)
            if (this.ui.debug) {
                const body = noa.entities.getPhysics(noa.playerEntity).body
                this.ui.updateDebug(
                    `pack: ${this.opts.texturePack}  chunks: ${noa.world._chunksKnown?.arr?.length ?? '?'}\n` +
                    `seed: ${this.store.seed}\n` +
                    `vel: ${body.velocity.map(v => v.toFixed(1)).join(', ')}\n` +
                    `style: ${this.opts.playStyle}  edits: ${this.store.edits.size}`
                )
            }
        })
    }

    /* ---------------------------- options ---------------------------- */

    applyRenderDistance() {
        const h = this.opts.chunkHorizAddDist
        const v = this.opts.chunkVertAddDist
        this.noa.world.setAddRemoveDistance([h, v], [h + 1, v + 1])
        this.scene.updateFog()
    }

    applyMovementOptions() {
        const body = this.noa.entities.getPhysics(this.noa.playerEntity).body
        const move = this.noa.entities.getMovement(this.noa.playerEntity)
        body.autoStep = !this.opts.useOldMovement
        move.responsiveness = this.opts.useOldMovement ? 8 : 15
        // The original client had no double jump.
        move.airJumps = 0
    }

    applyAllOptions() {
        this.applyRenderDistance()
        this.applyMovementOptions()
        this.scene.setFov(this.opts.fov)
        this.scene.setClouds(this.opts.renderClouds)
        this.noa.camera.sensitivityX = this.opts.mouseSensitivity
        this.noa.camera.sensitivityY = this.opts.mouseSensitivity
        this.noa.camera.inverseY = this.opts.invertY
        this.sound.setEnabled(this.opts.soundOn)
        this.sound.setVolume(this.opts.volume)
        this.ui.renderStatus()
        this.view.set(this.opts.viewMode)
        this.avatar.setCosmetic(normaliseCosmetic(this.opts.cosmetic))
        this.touch.refresh()
        document.getElementById('nametags')?.classList.toggle('hidden', !this.opts.showNametags)
        if (this.opts.texturePack !== this.registry.pack) {
            this.applyTexturePack(this.opts.texturePack)
        }
    }

    /** Live re-skin: rebuild atlases, push pixels, re-point solo materials. */
    async applyTexturePack(packId, onProgress) {
        const images = tagImages(await loadPackImages(packId, onProgress), packId)
        const atlases = buildAtlases(images)

        await swapTerrainAtlases(this.noa, atlases)
        // Re-register so any material created from here on uses the new strip.
        this.registry.atlases = atlases
        this.registry.updateAtlasMaterials()
        this.registry.repointSoloMaterials(packId)

        this.images = images
        this.atlases = atlases
        this.opts.texturePack = packId
        this.ui.images = images
        clearIconCache()
    }
}
