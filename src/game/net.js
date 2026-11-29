/**
 * Multiplayer client.
 *
 * The archived 2022 client used Colyseus (colyseus.js, default port 2567) and
 * joined rooms by lobby name:
 *
 *   colyClient.joinOrCreate(lobbyName, { id: generalCookies.id, ... })
 *
 * Both message vocabularies below are recovered verbatim from
 * 819.97c9cf86.chunk.js, where they were declared as ordered arrays and mapped to
 * numeric ids ("cannot go higher than 127 message ids"). Keeping the order means
 * the id mapping matches the original wire format.
 *
 * This transport is independent of Bloxd.io's private services. The repository
 * includes its own compatible Colyseus Classic server under `server/`; plain
 * WebSocket framing is also retained for other authorized services. Official
 * Bloxd.io authentication and compatibility are out of scope.
 */

import { Client } from 'colyseus.js'

/** Client -> server, in archived order (index = wire message id). */
export const C2S = [
    'move', 'chat', 'keydown', 'keyup', 'changeBlock', 'dropItem', 'moveItemIntoIdxs',
    'updateMyCosmetic', 'swapInvenSlots', 'moveInvenItemWithAmt', 'needChunk', 'itemBought',
    'itemPickedUp', 'completeTask', 'generalCookieSet', 'newSelectedInventorySlotI', 'shot',
    'reload', 'respawn', 'leaderboardRequest', 'playerLogIn', 'craftItem', 'startBreakBlock',
    'altAction', 'pickupWithBucket', 'putdownBucket', 'closeChest', 'hitEntity',
]

/** Server -> client, in archived order. */
export const S2C = [
    'newClientOptions', 'newOtherPlayerSettings', 'teleported', 'positionCorrected', 'chat',
    'filteredChat', 'setCookie', 'newId', 'initialInfo', 'TopRightHelper', 'ProgressionEvent',
    'ResourceEvent', 'canChangePos', 'cantChangePos', 'canChangeType', 'cantChangeType',
    'canChangeRect', 'cantChangeRect', 'walkThroughType', 'walkThroughRect', 'taskProgress',
    'showMenu', 'editItemCraftingRecipes', 'changeBlockFail', 'pickUpItem', 'setItemSlot',
    'syncInven', 'clearInventory', 'leaveValues', 'customAnalyticsEvent', 'compressedBlocksChanged',
    'setSelectedInventorySlotI', 'leaderboardResponse', 'bullet', 'gunHit', 'playerKilled',
    'reloading', 'showShopTutorial', 'progressBarUpdate', 'mapSettings', 'chunk', 'blockChanged',
    'resetMap', 'itemStillThere', 'resetChunk', 'doorTypeSwap', 'chestState',
    'playerSwingArmChange', 'charCustUpdate', 'entityHurt',
]

export const C2S_ID = Object.fromEntries(C2S.map((n, i) => [n, i]))
export const S2C_ID = Object.fromEntries(S2C.map((n, i) => [n, i]))

/** Minimal emitter so this module stays framework-free. */
class Emitter {
    constructor() { this._h = new Map() }
    on(ev, fn) {
        if (!this._h.has(ev)) this._h.set(ev, new Set())
        this._h.get(ev).add(fn)
        return () => this._h.get(ev)?.delete(fn)
    }
    emit(ev, ...args) {
        for (const fn of this._h.get(ev) || []) {
            try { fn(...args) } catch (e) { console.error(`[net] handler for ${ev}`, e) }
        }
    }
}

const normEndpoint = (url) => {
    let u = String(url || '').trim().replace(/\/+$/, '')
    if (!u) return ''
    if (!/^[a-z]+:\/\//i.test(u)) u = 'ws://' + u
    return u.replace(/^http/i, 'ws')
}

export class BloxdNet extends Emitter {
    constructor() {
        super()
        this.status = 'offline'
        this.room = null
        this.ws = null
        this.client = null
        this.sessionId = null
        this.transport = null
        this.players = new Map()
        this.lastError = null
        this._moveAccum = 0
        this._pendingChunks = new Set()
    }

    get connected() { return this.status === 'joined' }

    _setStatus(s, detail) {
        this.status = s
        this.emit('status', s, detail)
    }

    /**
     * @param {object} cfg
     *   endpoint  ws://host:port  (Colyseus default 2567)
     *   lobby     room name, e.g. "classic"
     *   name      display name
     *   cosmetic  { head, body, legs }
     *   transport 'colyseus' | 'ws'
     */
    async connect(cfg) {
        if (this.status === 'connecting' || this.connected) return
        const endpoint = normEndpoint(cfg.endpoint)
        if (!endpoint) {
            this.lastError = 'No server address set'
            this._setStatus('error', this.lastError)
            throw new Error(this.lastError)
        }
        this.cfg = { ...cfg, endpoint }
        this.transport = cfg.transport === 'ws' ? 'ws' : 'colyseus'
        this.lastError = null
        this._setStatus('connecting', endpoint)

        try {
            if (this.transport === 'ws') await this._connectWs()
            else await this._connectColyseus()
        } catch (err) {
            this.lastError = describe(err)
            this._setStatus('error', this.lastError)
            this._cleanup()
            throw err
        }
    }

    /* ------------------------- Colyseus transport ------------------------- */

    async _connectColyseus() {
        // colyseus.js wants an http(s) endpoint for matchmaking.
        const httpUrl = this.cfg.endpoint.replace(/^ws/i, 'http')
        this.client = new Client(httpUrl)
        const room = await this.client.joinOrCreate(this.cfg.lobby || 'classic', {
            name: this.cfg.name,
            lobby: this.cfg.lobby || 'classic',
            cosmetic: this.cfg.cosmetic,
            gamemode: this.cfg.gamemode || 'creative',
            // The original passed its persistent cookie id here.
            id: this.cfg.playerId,
        })
        this.room = room
        this.sessionId = room.sessionId
        this._setStatus('joined', room.roomId)
        this.emit('joined', { sessionId: room.sessionId, roomId: room.roomId })

        for (const name of S2C) {
            room.onMessage(name, (data) => this._onServerMessage(name, data))
        }
        // Numeric-id form, as the archived client used.
        room.onMessage('*', (type, data) => {
            if (typeof type === 'number' && S2C[type]) this._onServerMessage(S2C[type], data)
        })

        room.onStateChange((state) => this._readSchemaState(state))
        room.onLeave((code) => {
            this.emit('left', code)
            this._setStatus('offline', `left (${code})`)
            this._cleanup()
        })
        room.onError((code, message) => {
            this.lastError = message || `room error ${code}`
            this.emit('error', this.lastError)
        })

        // Announce ourselves the way the archived client did.
        this.send('playerLogIn', {
            name: this.cfg.name, cosmetic: this.cfg.cosmetic, gamemode: this.cfg.gamemode || 'creative',
        })
        this.send('updateMyCosmetic', this.cfg.cosmetic)
    }

    /** Read players out of a Colyseus schema state, if the server exposes one. */
    _readSchemaState(state) {
        if (!state) return
        const container = state.players || state.entities
        if (!container) return
        const each = (p, key) => {
            if (!p) return
            this._upsertPlayer(String(key), {
                name: p.name,
                pos: p.x !== undefined ? [p.x, p.y, p.z] : (p.position ? [...p.position] : undefined),
                heading: p.heading ?? p.rotY,
                pitch: p.pitch ?? p.rotX,
                type: p.type,
                pose: p.pose,
                gamemode: p.gamemode ?? p.playerGamemode,
                flying: p.flying,
                cosmetic: p.cosmetic
                    ? { head: p.cosmetic.head, body: p.cosmetic.body, legs: p.cosmetic.legs }
                    : (p.head || p.body || p.legs ? { head: p.head, body: p.body, legs: p.legs } : undefined),
            })
        }
        if (typeof container.forEach === 'function') container.forEach(each)
        if (typeof container.onAdd === 'function' && !this._schemaHooked) {
            this._schemaHooked = true
            container.onAdd((p, key) => {
                each(p, key)
                if (typeof p.onChange === 'function') p.onChange(() => each(p, key))
            })
            container.onRemove((_p, key) => this._removePlayer(String(key)))
        }
    }

    /* --------------------- plain WebSocket transport --------------------- */

    _connectWs() {
        return new Promise((resolve, reject) => {
            let settled = false
            let ws
            try {
                ws = new WebSocket(this.cfg.endpoint)
            } catch (e) { reject(e); return }
            this.ws = ws
            const timer = setTimeout(() => {
                if (settled) return
                settled = true
                try { ws.close() } catch { /* ignore */ }
                reject(new Error('Timed out connecting'))
            }, 12000)

            ws.onopen = () => {
                clearTimeout(timer)
                settled = true
                this.sessionId = null
                this._setStatus('joined', this.cfg.endpoint)
                this.emit('joined', { sessionId: null, roomId: this.cfg.lobby })
                this.send('playerLogIn', {
                    name: this.cfg.name, cosmetic: this.cfg.cosmetic, lobby: this.cfg.lobby,
                    gamemode: this.cfg.gamemode || 'creative',
                })
                this.send('updateMyCosmetic', this.cfg.cosmetic)
                resolve()
            }
            ws.onerror = () => {
                if (settled) return
                settled = true
                clearTimeout(timer)
                reject(new Error('Could not reach server'))
            }
            ws.onclose = (ev) => {
                clearTimeout(timer)
                if (!settled) { settled = true; reject(new Error('Connection closed')); return }
                this.emit('left', ev.code)
                this._setStatus('offline', 'disconnected')
                this._cleanup()
            }
            ws.onmessage = (ev) => {
                let msg
                try { msg = JSON.parse(ev.data) } catch { return }
                const name = typeof msg.t === 'number' ? S2C[msg.t] : (msg.t || msg.type)
                if (name) this._onServerMessage(name, msg.d ?? msg.data)
            }
        })
    }

    /* ------------------------------ sending ------------------------------ */

    send(name, payload) {
        if (!this.connected) return false
        if (!C2S.includes(name)) {
            console.warn('[net] unknown client message', name)
            return false
        }
        try {
            if (this.room) this.room.send(name, payload)
            else if (this.ws && this.ws.readyState === WebSocket.OPEN) {
                this.ws.send(JSON.stringify({ t: name, d: payload }))
            } else return false
            return true
        } catch (e) {
            console.warn('[net] send failed', name, e)
            return false
        }
    }

    /** Throttled position update, matching the archived `move` message. */
    tickMove(dt, pos, heading, pitch, extra) {
        if (!this.connected) return
        this._moveAccum += dt
        if (this._moveAccum < 66) return   // ~15 Hz
        this._moveAccum = 0
        this.send('move', {
            pos: [round(pos[0]), round(pos[1]), round(pos[2])],
            heading: round(heading),
            pitch: round(pitch),
            ...extra,
        })
    }

    sendChat(text) { return this.send('chat', { message: text }) }

    sendBlockChange(pos, toBlock) {
        return this.send('changeBlock', { pos: [pos[0], pos[1], pos[2]], toBlock })
    }

    sendCosmetic(cosmetic) { return this.send('updateMyCosmetic', cosmetic) }

    requestChunk(cx, cy, cz) {
        const key = `${cx},${cy},${cz}`
        if (this._pendingChunks.has(key)) return
        this._pendingChunks.add(key)
        this.send('needChunk', { chunkPos: [cx, cy, cz] })
    }

    /* ------------------------------ receiving ---------------------------- */

    _onServerMessage(name, data) {
        this.emit('message', name, data)
        switch (name) {
            case 'newId':
                this.sessionId = data?.id ?? data
                this.emit('session', this.sessionId)
                break
            case 'initialInfo':
                this.emit('initialInfo', data)
                if (data?.players) {
                    for (const [id, p] of Object.entries(data.players)) this._upsertPlayer(id, p)
                }
                break
            case 'newOtherPlayerSettings':
            case 'charCustUpdate': {
                const id = String(data?.id ?? data?.playerId ?? '')
                if (id) this._upsertPlayer(id, data)
                break
            }
            case 'chat':
            case 'filteredChat':
                this.emit('chat', {
                    name: data?.name ?? data?.playerName ?? 'Player',
                    message: data?.message ?? data?.msg ?? String(data ?? ''),
                    id: data?.id,
                })
                break
            case 'blockChanged':
            case 'compressedBlocksChanged':
                this.emit('blocks', data)
                break
            case 'chunk':
                this.emit('chunk', data)
                if (data?.chunkPos) this._pendingChunks.delete(data.chunkPos.join(','))
                break
            case 'teleported':
            case 'positionCorrected':
                this.emit('teleport', data)
                break
            case 'playerSwingArmChange': {
                const id = String(data?.id ?? '')
                const p = this.players.get(id)
                if (p) this.emit('swing', id)
                break
            }
            case 'playerKilled':
                this.emit('killed', data)
                break
            case 'mapSettings':
                this.emit('mapSettings', data)
                break
            case 'resetMap':
            case 'resetChunk':
                this.emit('reset', data)
                break
            case 'leaveValues':
                this.emit('leaveValues', data)
                break
            default:
                // Anything else is surfaced generically so a server can extend
                // the protocol without a client change.
                break
        }
    }

    _upsertPlayer(id, p) {
        if (!id || id === this.sessionId) return
        const prev = this.players.get(id) || {}
        const next = {
            id,
            name: p.name ?? prev.name ?? 'Player',
            pos: p.pos ?? prev.pos ?? [0, 0, 0],
            heading: p.heading ?? prev.heading ?? 0,
            pitch: p.pitch ?? prev.pitch ?? 0,
            type: p.type ?? prev.type,
            pose: p.pose ?? prev.pose,
            gamemode: p.gamemode ?? prev.gamemode,
            flying: p.flying ?? prev.flying,
            cosmetic: p.cosmetic ?? prev.cosmetic,
            speed: p.speed ?? prev.speed ?? 0,
        }
        this.players.set(id, next)
        this.emit('player', next, !prev.id)
    }

    _removePlayer(id) {
        if (!this.players.has(id)) return
        this.players.delete(id)
        this.emit('playerLeft', id)
    }

    disconnect() {
        try { this.room?.leave() } catch { /* ignore */ }
        try { this.ws?.close() } catch { /* ignore */ }
        this._cleanup()
        this._setStatus('offline', 'disconnected')
    }

    _cleanup() {
        this.room = null
        this.ws = null
        this.client = null
        this._schemaHooked = false
        this._pendingChunks.clear()
        for (const id of [...this.players.keys()]) this._removePlayer(id)
    }
}

const round = (n) => Math.round(n * 1000) / 1000

function describe(err) {
    const m = err?.message || String(err)
    if (/Failed to fetch|NetworkError|ECONNREFUSED|Could not reach|WebSocket/i.test(m)) {
        return 'Could not reach that server. Check the address, that it is running, and that it allows this origin.'
    }
    if (/Timed out/i.test(m)) return 'Server did not respond in time.'
    return m
}
