import { fileURLToPath } from 'node:url'
import { Room } from '@colyseus/core'
import { PlayerState, WorldState } from '../schema/WorldState.js'
import { WorldPersistence } from '../persistence/WorldPersistence.js'

const MAX_NAME = 16
const MAX_CHAT = 120
const MAX_BLOCK_ID = 183
const WORLD_LIMIT = 250_000
const MAX_EDIT_DISTANCE = 8
const ROOM_CAPACITY = 16
const DATA_DIR = process.env.DATA_DIR || fileURLToPath(new URL('../../data/worlds/', import.meta.url))

const cleanText = (value, fallback, maxLength) => String(value || fallback)
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .trim()
    .slice(0, maxLength) || fallback

const cleanName = (value) => cleanText(value, 'Player', MAX_NAME)

const cleanCosmetic = (value = {}) => {
    value = value && typeof value === 'object' ? value : {}
    return {
        head: cleanText(value.head, 'Bob', 40),
        body: cleanText(value.body, 'Bob', 40),
        legs: cleanText(value.legs, 'Bob', 40),
    }
}

const toSnapshot = (p) => ({
    name: p.name,
    pos: [p.x, p.y, p.z],
    heading: p.heading,
    pitch: p.pitch,
    type: p.type,
    pose: p.pose,
    gamemode: p.gamemode,
    flying: p.flying,
    cosmetic: { head: p.head, body: p.body, legs: p.legs },
})

function allowRate(client, action, count, intervalMs) {
    const now = Date.now()
    const limits = client.userData.limits || (client.userData.limits = {})
    let entry = limits[action]
    if (!entry || now - entry.start >= intervalMs) entry = limits[action] = { start: now, count: 0 }
    entry.count++
    return entry.count <= count
}

export class WorldRoom extends Room {
    async onCreate(options = {}) {
        this.maxClients = ROOM_CAPACITY
        this.autoDispose = true
        this.setPatchRate(50)

        this.lobby = cleanName(options.lobby || 'classic').toLowerCase().replace(/\s+/g, '-')
        this.state = new WorldState()
        this.state.lobby = this.lobby
        this.persistence = new WorldPersistence(DATA_DIR, this.lobby)
        await this.persistence.load()
        this.state.worldSeed = this.persistence.seed

        this.onMessage('playerLogIn', (client, message) => this._updateProfile(client, message))
        this.onMessage('updateMyCosmetic', (client, message) => this._updateCosmetic(client, message))
        this.onMessage('move', (client, message) => this._move(client, message))
        this.onMessage('chat', (client, message) => this._chat(client, message))
        this.onMessage('changeBlock', (client, message) => this._changeBlock(client, message))
        this.onMessage('needChunk', (client, message) => this._sendChunk(client, message))
    }

    onAuth(_client, options = {}) {
        options = options && typeof options === 'object' ? options : {}
        const name = String(options.name || '').trim()
        return name.length <= 64
    }

    onJoin(client, options = {}) {
        client.userData = { limits: {}, joinedAt: Date.now() }
        const player = new PlayerState({
            name: cleanName(options.name),
            cosmetic: cleanCosmetic(options.cosmetic),
            gamemode: options.gamemode === 'survival' ? 'survival' : 'creative',
        })
        this.state.players.set(client.sessionId, player)

        client.send('newId', { id: client.sessionId })

        this.broadcast('newOtherPlayerSettings', { id: client.sessionId, ...toSnapshot(player) }, { except: client })
    }

    async onLeave(client) {
        this.state.players.delete(client.sessionId)
        this.broadcast('playerLeft', { id: client.sessionId })
    }

    async onDispose() {
        await this.persistence?.save()
    }

    _player(client) {
        return this.state.players.get(client.sessionId)
    }

    _updateProfile(client, message = {}) {
        message = message && typeof message === 'object' ? message : {}
        const player = this._player(client)
        if (!player) return
        player.name = cleanName(message.name)
        if (message.gamemode === 'survival' || message.gamemode === 'creative') {
            player.gamemode = message.gamemode
        }
        if (player.gamemode === 'survival') player.flying = false
        this.broadcast('newOtherPlayerSettings', { id: client.sessionId, ...toSnapshot(player) })
        client.send('initialInfo', {
            spawn: [player.x, player.y, player.z],
            worldSeed: this.persistence.seed,
        })
        const edits = [...this.persistence.edits].map(([key, id]) => ({
            pos: key.split(',').map(Number), toBlock: id,
        }))
        for (let i = 0; i < edits.length; i += 250) {
            client.send('compressedBlocksChanged', { changes: edits.slice(i, i + 250) })
        }
    }

    _updateCosmetic(client, value = {}) {
        value = value && typeof value === 'object' ? value : {}
        const player = this._player(client)
        if (!player) return
        const cosmetic = cleanCosmetic(value)
        player.head = cosmetic.head
        player.body = cosmetic.body
        player.legs = cosmetic.legs
        this.broadcast('charCustUpdate', { id: client.sessionId, ...toSnapshot(player) })
    }

    _move(client, message = {}) {
        message = message && typeof message === 'object' ? message : {}
        const player = this._player(client)
        if (!player || !allowRate(client, 'move', 40, 1000)) return
        const pos = message.pos
        if (!Array.isArray(pos) || pos.length !== 3 || !pos.every(Number.isFinite) ||
            pos.some(value => Math.abs(value) > WORLD_LIMIT)) return this._correct(client, player)

        const now = Date.now()
        const elapsed = Math.max(0.05, Math.min(0.25, (now - (client.userData.lastMoveAt || now - 100)) / 1000))
        const dx = pos[0] - player.x
        const dy = pos[1] - player.y
        const dz = pos[2] - player.z
        const horizontal = Math.hypot(dx, dz)
        const flying = message.flying === true && player.gamemode === 'creative'
        const verticalLimit = (flying ? 23 : 19) * elapsed + 1.25
        const horizontalLimit = (flying ? 23 : 11) * elapsed + 1.25
        client.userData.lastMoveAt = now

        // First server-side guardrail for the legacy client: reject teleport
        // deltas and clamp view angles. Full input-authoritative simulation is
        // a later protocol migration; clients never choose other players' state.
        if (horizontal > horizontalLimit || Math.abs(dy) > verticalLimit) return this._correct(client, player)

        player.x = pos[0]
        player.y = pos[1]
        player.z = pos[2]
        player.heading = Number.isFinite(message.heading) ? Math.max(-Math.PI * 4, Math.min(Math.PI * 4, message.heading)) : player.heading
        player.pitch = Number.isFinite(message.pitch) ? Math.max(-Math.PI / 2, Math.min(Math.PI / 2, message.pitch)) : player.pitch
        player.flying = flying
        player.pose = message.pose === 'crouching' ? 'crouching' : 'standing'
    }

    _correct(client, player) {
        client.send('positionCorrected', { pos: [player.x, player.y, player.z] })
    }

    _chat(client, message = {}) {
        message = message && typeof message === 'object' ? message : {}
        const player = this._player(client)
        if (!player || !allowRate(client, 'chat', 5, 5000)) return
        const text = String(message.message || '')
            .replace(/[\u0000-\u001f\u007f]/g, ' ')
            .trim()
            .slice(0, MAX_CHAT)
        if (!text) return
        this.broadcast('chat', { id: client.sessionId, name: player.name, message: text })
    }

    _changeBlock(client, message = {}) {
        message = message && typeof message === 'object' ? message : {}
        const player = this._player(client)
        if (!player || !allowRate(client, 'block', 20, 1000)) return
        const pos = message.pos
        const id = message.toBlock
        const validPos = Array.isArray(pos) && pos.length === 3 && pos.every(Number.isInteger) &&
            Math.abs(pos[0]) <= 8192 && pos[1] >= -64 && pos[1] <= 256 && Math.abs(pos[2]) <= 8192
        if (!validPos || !Number.isInteger(id) || id < 0 || id > MAX_BLOCK_ID ||
            Math.hypot(pos[0] + 0.5 - player.x, pos[2] + 0.5 - player.z, pos[1] + 0.5 - player.y) > MAX_EDIT_DISTANCE) {
            client.send('changeBlockFail', { pos: validPos ? pos : [0, 0, 0], toBlock: 0 })
            return
        }
        if (!this.persistence.setBlock(pos[0], pos[1], pos[2], id)) {
            client.send('changeBlockFail', { pos, toBlock: 0 })
            return
        }
        this.broadcast('blockChanged', { pos, toBlock: id })
    }

    _sendChunk(client, message = {}) {
        message = message && typeof message === 'object' ? message : {}
        const cx = message.chunkPos?.[0]
        const cy = message.chunkPos?.[1]
        const cz = message.chunkPos?.[2]
        if (![cx, cy, cz].every(Number.isInteger)) return
        // Chunk terrain is deterministic and generated on each client from the
        // room seed. Only edited blocks need to cross the network.
        const changes = []
        for (const [key, id] of this.persistence.edits) {
            const [x, y, z] = key.split(',').map(Number)
            if (Math.floor(x / 24) === cx && Math.floor(y / 24) === cy && Math.floor(z / 24) === cz) {
                changes.push({ pos: [x, y, z], toBlock: id })
            }
        }
        client.send('chunk', { chunkPos: [cx, cy, cz], changes })
    }
}
