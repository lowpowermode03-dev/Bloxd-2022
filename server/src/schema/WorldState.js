import { MapSchema, Schema, defineTypes } from '@colyseus/schema'

export class PlayerState extends Schema {
    constructor({ name = 'Player', cosmetic = {}, gamemode = 'creative', x = 0.5, y = 100, z = 0.5 } = {}) {
        super()
        this.name = name
        this.type = 'player'
        this.pose = 'standing'
        this.gamemode = gamemode
        this.x = x
        this.y = y
        this.z = z
        this.heading = 0
        this.pitch = 0
        this.head = cosmetic.head || 'Bob'
        this.body = cosmetic.body || 'Bob'
        this.legs = cosmetic.legs || 'Bob'
        this.flying = false
    }
}

defineTypes(PlayerState, {
    name: 'string',
    type: 'string',
    pose: 'string',
    gamemode: 'string',
    x: 'number',
    y: 'number',
    z: 'number',
    heading: 'number',
    pitch: 'number',
    head: 'string',
    body: 'string',
    legs: 'string',
    flying: 'boolean',
})

export class WorldState extends Schema {
    constructor() {
        super()
        this.players = new MapSchema()
        this.lobby = 'classic'
        this.worldSeed = 'bloxdhop-classic'
    }
}

defineTypes(WorldState, {
    players: { map: PlayerState },
    lobby: 'string',
    worldSeed: 'string',
})
