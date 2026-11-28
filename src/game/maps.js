/**
 * Original minigame arenas.
 *
 * These are built from scratch in code -- no files from Bloxdy/schematics are
 * used or bundled. That repository is under the "Bloxd.io Community Schematic
 * License v1.0", which forbids using its schematics outside Bloxd.io. Only the
 * *ideas* of the game modes (parkour, spleef, skywars, bridge, duels, racing)
 * are borrowed here; every block placement below is our own.
 *
 * Each builder returns a block map plus mode metadata. The manager stamps the
 * map into a void world, so arenas float and the surrounding world stays empty.
 */

import { ID } from './blocks.js'

export const BASE = 44

class Builder {
    constructor() { this.blocks = new Map() }
    set(x, y, z, id) {
        if (!id) this.blocks.delete(`${x},${y},${z}`)
        else this.blocks.set(`${x},${y},${z}`, id)
        return this
    }
    box(x0, y0, z0, x1, y1, z1, id) {
        for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++)
            for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++)
                for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++)
                    this.set(x, y, z, id)
        return this
    }
    /** Flat rectangle one block thick. */
    plate(cx, cz, y, rx, rz, id) {
        return this.box(cx - rx, y, cz - rz, cx + rx, y, cz + rz, id)
    }
    disc(cx, cz, y, r, id) {
        for (let x = -r; x <= r; x++)
            for (let z = -r; z <= r; z++)
                if (x * x + z * z <= r * r + r * 0.4) this.set(cx + x, y, cz + z, id)
        return this
    }
    ring(cx, cz, y, r, id, thickness = 1) {
        for (let x = -r - thickness; x <= r + thickness; x++)
            for (let z = -r - thickness; z <= r + thickness; z++) {
                const d = Math.sqrt(x * x + z * z)
                if (d <= r + thickness && d >= r - 0.5) this.set(cx + x, y, cz + z, id)
            }
        return this
    }
    walls(cx, cz, y0, y1, r, id) {
        for (let y = y0; y <= y1; y++) this.ring(cx, cz, y, r, id)
        return this
    }
    pillar(x, y0, z, h, id) { return this.box(x, y0, z, x, y0 + h - 1, z, id) }
    /** Simple tree so islands read as Bloxd-style floating plots. */
    tree(x, y, z, log = ID.log_maple, leaves = ID.leaves_maple) {
        this.pillar(x, y, z, 4, log)
        this.box(x - 2, y + 3, z - 2, x + 2, y + 4, z + 2, leaves)
        this.box(x - 1, y + 5, z - 1, x + 1, y + 5, z + 1, leaves)
        this.set(x, y + 5, z, leaves)
        return this
    }
}

/* ------------------------------------------------------------------ parkour */

function buildParkour() {
    const b = new Builder()
    const checkpoints = []
    // Start pad
    b.plate(0, 0, BASE, 3, 3, ID.stonebrick)
    b.plate(0, 0, BASE - 1, 3, 3, ID.stone)
    b.box(-3, BASE + 1, -3, 3, BASE + 1, -3, ID.quartz)
    checkpoints.push({ pos: [0.5, BASE + 1, 0.5], label: 'Start' })

    // Ascending spiral of jump pads. Each step is reachable with a normal jump
    // (max ~1.2 up, ~4 across), and every 5th step is a checkpoint.
    const colours = [ID.concrete_lime, ID.concrete_light_blue, ID.concrete_yellow,
        ID.concrete_orange, ID.concrete_pink, ID.concrete_cyan]
    let x = 0, z = 0, y = BASE
    const steps = 34
    for (let i = 1; i <= steps; i++) {
        const ang = i * 0.62
        const radius = 8 + i * 0.42
        const nx = Math.round(Math.cos(ang) * radius)
        const nz = Math.round(Math.sin(ang) * radius)
        // Keep each hop within jump range of the previous pad.
        const dx = nx - x, dz = nz - z
        const dist = Math.hypot(dx, dz)
        const k = dist > 3.4 ? 3.4 / dist : 1
        x = Math.round(x + dx * k)
        z = Math.round(z + dz * k)
        y += (i % 4 === 0) ? 1 : 0
        const size = i % 7 === 0 ? 2 : 1
        const id = colours[i % colours.length]
        b.plate(x, z, y, size, size, id)
        if (i % 6 === 0) {
            b.set(x, y + 1, z, ID.glowstone)
            checkpoints.push({ pos: [x + 0.5, y + 1, z + 0.5], label: `Checkpoint ${checkpoints.length}` })
        }
        // Occasional glass "ice" step for variety.
        if (i % 9 === 5) b.plate(x, z, y, size, size, ID.ice)
    }

    // Finish platform
    const fx = x, fz = z + 4, fy = y + 1
    b.plate(fx, fz, fy, 3, 3, ID.gold_block)
    b.plate(fx, fz, fy - 1, 3, 3, ID.stonebrick)
    b.box(fx - 3, fy + 1, fz - 3, fx + 3, fy + 3, fz - 3, ID.quartz)
    b.set(fx, fy + 1, fz, ID.glowstone)
    const finish = { pos: [fx + 0.5, fy + 1, fz + 0.5], radius: 3.5 }

    return {
        id: 'parkour', name: 'Sky Steps', kind: 'parkour',
        blurb: 'Climb the spiral. Checkpoints save your progress; reach the gold pad.',
        blocks: b.blocks, spawn: [0.5, BASE + 1, 0.5], spawns: [[0.5, BASE + 1, 0.5]],
        checkpoints, finish,
        rules: { timer: true, fallReset: true, voidY: BASE - 24, pvp: false },
        objective: 'Reach the gold finish pad',
    }
}

/* ------------------------------------------------------------------- spleef */

function buildSpleef() {
    const b = new Builder()
    const layers = []
    // Three breakable floors over the void, each a different colour.
    const specs = [
        { y: BASE, r: 19, id: ID.concrete_white, top: ID.snow },
        { y: BASE + 5, r: 15, id: ID.concrete_light_blue, top: ID.ice },
        { y: BASE + 10, r: 11, id: ID.concrete_yellow, top: ID.snow },
    ]
    for (const s of specs) {
        b.disc(0, 0, s.y, s.r, s.id)
        b.disc(0, 0, s.y + 1, s.r - 1, s.top)
        b.ring(0, 0, s.y + 2, s.r, ID.stonebrick)
        layers.push({ y: s.y + 1, r: s.r - 1 })
    }
    // Central pillar of glowstone as a landmark.
    b.pillar(0, BASE - 3, 0, 3, ID.glowstone)

    const spawns = []
    for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2
        spawns.push([Math.cos(a) * 8 + 0.5, BASE + 12, Math.sin(a) * 8 + 0.5])
    }
    return {
        id: 'spleef', name: 'Collapse', kind: 'spleef',
        blurb: 'Break the floor out from under everyone else. Last one standing wins.',
        blocks: b.blocks, spawn: spawns[0], spawns, layers,
        rules: { fallReset: false, voidY: BASE - 30, pvp: false, breakable: true },
        objective: 'Break blocks below rivals — do not fall',
    }
}

/* ------------------------------------------------------------------ skywars */

function buildSkywars() {
    const b = new Builder()
    const spawns = []
    const islands = []
    const woods = [
        [ID.log_maple, ID.leaves_maple, ID.planks_maple],
        [ID.log_pine, ID.leaves_pine, ID.planks_pine],
        [ID.log_cherry, ID.leaves_cherry, ID.planks_cherry],
        [ID.log_elm, ID.leaves_elm, ID.planks_elm],
        [ID.log_palm, ID.leaves_palm, ID.planks_palm],
        [ID.log_jungle, ID.leaves_jungle, ID.planks_jungle],
    ]
    const n = 6, R = 32
    for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2
        const cx = Math.round(Math.cos(a) * R), cz = Math.round(Math.sin(a) * R)
        const [log, leaves, planks] = woods[i % woods.length]
        // Tapered island: grass on top, dirt then stone underneath.
        b.disc(cx, cz, BASE, 5, ID.grass)
        b.disc(cx, cz, BASE - 1, 5, ID.dirt)
        b.disc(cx, cz, BASE - 2, 4, ID.dirt)
        b.disc(cx, cz, BASE - 3, 3, ID.stone)
        b.disc(cx, cz, BASE - 4, 1, ID.stone)
        b.tree(cx - 2, BASE + 1, cz - 2, log, leaves)
        // Small shelter with a "loot" marker.
        b.box(cx + 1, BASE + 1, cz + 1, cx + 3, BASE + 1, cz + 3, planks)
        b.box(cx + 1, BASE + 2, cz + 1, cx + 3, BASE + 3, cz + 1, planks)
        b.set(cx + 2, BASE + 2, cz + 2, ID.glowstone)
        spawns.push([cx + 0.5, BASE + 1, cz + 0.5])
        islands.push({ centre: [cx, BASE, cz], r: 5 })
    }
    // Centre island: bigger, richer, contested.
    b.disc(0, 0, BASE, 8, ID.grass)
    b.disc(0, 0, BASE - 1, 8, ID.dirt)
    b.disc(0, 0, BASE - 2, 6, ID.stone)
    b.disc(0, 0, BASE - 3, 4, ID.stone)
    b.disc(0, 0, BASE - 4, 2, ID.stone)
    b.ring(0, 0, BASE + 1, 8, ID.stonebrick)
    b.pillar(0, BASE + 1, 0, 4, ID.quartz)
    b.set(0, BASE + 5, 0, ID.glowstone)
    for (const [dx, dz] of [[4, 4], [-4, 4], [4, -4], [-4, -4]]) {
        b.set(dx, BASE + 1, dz, ID.diamond_block)
    }
    return {
        id: 'skywars', name: 'Ring Islands', kind: 'skywars',
        blurb: 'Six islands, one centre. Bridge out, gear up, knock everyone else into the void.',
        blocks: b.blocks, spawn: spawns[0], spawns, islands,
        rules: { fallReset: true, voidY: BASE - 30, pvp: true, respawn: true },
        objective: 'Be the last player on the islands',
    }
}

/* ------------------------------------------------------------------- bridge */

function buildBridge() {
    const b = new Builder()
    const GAP = 22
    const teams = [
        { name: 'Blue', z: -GAP, id: ID.concrete_blue, wool: ID.concrete_light_blue },
        { name: 'Red', z: GAP, id: ID.concrete_red, wool: ID.concrete_orange },
    ]
    const goals = []
    for (const t of teams) {
        b.plate(0, t.z, BASE, 6, 6, ID.stonebrick)
        b.plate(0, t.z, BASE - 1, 6, 6, ID.stone)
        b.plate(0, t.z, BASE + 1, 6, 6, t.wool)
        // Back wall and side rails so you spawn safely.
        const back = t.z + (t.z < 0 ? -6 : 6)
        b.box(-6, BASE + 2, back, 6, BASE + 5, back, t.id)
        for (const sx of [-6, 6]) b.box(sx, BASE + 2, t.z - 6, sx, BASE + 2, t.z + 6, t.id)
        // Goal portal on the far side of your own island.
        const gz = t.z + (t.z < 0 ? 5 : -5)
        b.box(-1, BASE + 2, gz, 1, BASE + 4, gz, ID.obsidian)
        b.box(0, BASE + 2, gz, 0, BASE + 3, gz, ID.glowstone)
        goals.push({ team: t.name, pos: [0.5, BASE + 2, gz + 0.5], radius: 1.8 })
        b.set(0, BASE + 1, t.z, t.id)
    }
    return {
        id: 'bridge', name: 'Two Sides', kind: 'bridge',
        blurb: 'Bridge across the gap and step into the enemy portal. First to 5 goals.',
        blocks: b.blocks, spawn: [0.5, BASE + 2, -GAP + 0.5],
        spawns: [[0.5, BASE + 2, -GAP + 0.5], [0.5, BASE + 2, GAP + 0.5]],
        goals, targetScore: 5,
        rules: { fallReset: true, voidY: BASE - 26, pvp: true, respawn: true },
        objective: 'Bridge across and reach the far portal',
    }
}

/* ------------------------------------------------------------------- duels */

function buildDuels() {
    const b = new Builder()
    const R = 17
    b.disc(0, 0, BASE, R, ID.stonebrick)
    b.disc(0, 0, BASE - 1, R, ID.stone)
    b.disc(0, 0, BASE - 2, R - 2, ID.stone)
    // Arena wall with a lava moat outside it.
    b.walls(0, 0, BASE + 1, BASE + 4, R, ID.stonebrick)
    b.ring(0, 0, BASE + 5, R, ID.quartz)
    b.ring(0, 0, BASE, R + 2, ID.lava, 2)
    // Cover pillars and a raised centre platform.
    for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.2
        const px = Math.round(Math.cos(a) * 10), pz = Math.round(Math.sin(a) * 10)
        b.box(px - 1, BASE + 1, pz - 1, px + 1, BASE + 3, pz + 1, ID.stonebrick_carved)
        b.set(px, BASE + 4, pz, ID.glowstone)
    }
    b.disc(0, 0, BASE + 1, 4, ID.quartz)
    b.disc(0, 0, BASE + 2, 2, ID.gold_block)
    const spawns = []
    for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2
        spawns.push([Math.cos(a) * 13 + 0.5, BASE + 1, Math.sin(a) * 13 + 0.5])
    }
    return {
        id: 'duels', name: 'Pit Arena', kind: 'duels',
        blurb: 'Walled arena, cover pillars, lava outside. Straight fight.',
        blocks: b.blocks, spawn: spawns[0], spawns,
        rules: { fallReset: true, voidY: BASE - 20, pvp: true, respawn: true },
        objective: 'Win the fight',
    }
}

/* -------------------------------------------------------------------- race */

function buildRace() {
    const b = new Builder()
    const RX = 34, RZ = 22, W = 4
    const checkpoints = []
    // Oval track built by walking the ellipse and stamping a wide ribbon.
    const steps = 180
    for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2
        const cx = Math.round(Math.cos(a) * RX)
        const cz = Math.round(Math.sin(a) * RZ)
        const stripe = (i % 10 < 5) ? ID.concrete_gray : ID.concrete_light_gray
        b.disc(cx, cz, BASE, W, stripe)
        // Kerbs
        const ox = Math.round(Math.cos(a) * (RX + W + 1))
        const oz = Math.round(Math.sin(a) * (RZ + W + 1))
        const ix = Math.round(Math.cos(a) * (RX - W - 1))
        const iz = Math.round(Math.sin(a) * (RZ - W - 1))
        const kerb = (i % 8 < 4) ? ID.concrete_red : ID.concrete_white
        b.set(ox, BASE + 1, oz, kerb)
        b.set(ix, BASE + 1, iz, kerb)
        if (i % 30 === 0) {
            checkpoints.push({ pos: [cx + 0.5, BASE + 1, cz + 0.5], label: `Gate ${checkpoints.length + 1}` })
            b.box(cx, BASE + 1, cz, cx, BASE + 3, cz, ID.quartz)
            b.set(cx, BASE + 4, cz, ID.glowstone)
        }
    }
    // Start / finish line
    b.plate(RX, 0, BASE, W, 1, ID.concrete_black)
    b.plate(RX, 1, BASE, W, 0, ID.concrete_white)
    b.box(RX - W, BASE + 1, -2, RX + W, BASE + 1, -2, ID.quartz)
    b.box(RX - W, BASE + 5, -2, RX + W, BASE + 5, -2, ID.quartz)
    for (const sx of [RX - W, RX + W]) b.pillar(sx, BASE + 1, -2, 5, ID.quartz)

    return {
        id: 'race', name: 'Loop Circuit', kind: 'race',
        blurb: 'Sprint the oval. Hit every gate in order; three laps to finish.',
        blocks: b.blocks, spawn: [RX + 0.5, BASE + 1, 2.5], spawns: [[RX + 0.5, BASE + 1, 2.5]],
        checkpoints, laps: 3,
        rules: { timer: true, fallReset: true, voidY: BASE - 20, pvp: false },
        objective: 'Pass every gate, then complete 3 laps',
    }
}

/* ----------------------------------------------------------------- registry */

export const MAP_BUILDERS = {
    parkour: buildParkour,
    spleef: buildSpleef,
    skywars: buildSkywars,
    bridge: buildBridge,
    duels: buildDuels,
    race: buildRace,
}

/** Ordered list for the games menu. */
export const GAME_LIST = [
    { id: 'parkour', label: 'Parkour', icon: ID.concrete_lime },
    { id: 'spleef', label: 'Spleef', icon: ID.snow },
    { id: 'skywars', label: 'Skywars', icon: ID.grass },
    { id: 'bridge', label: 'Bridge', icon: ID.concrete_blue },
    { id: 'duels', label: 'Duels', icon: ID.concrete_red },
    { id: 'race', label: 'Race', icon: ID.concrete_gray },
]

const cache = new Map()

export function buildMap(id) {
    if (cache.has(id)) return cache.get(id)
    const fn = MAP_BUILDERS[id]
    if (!fn) return null
    const map = fn()
    cache.set(id, map)
    return map
}

export function clearMapCache() { cache.clear() }
