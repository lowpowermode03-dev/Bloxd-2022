/**
 * Terrain generation.
 *
 * Biome parameters are recycled from the archived 2022 client
 * (819.97c9cf86.chunk.js): the same simplex octave layers, offsets, tree
 * spacing, grass/flower chances and biome weights. A constant BASE lifts the
 * archived height offsets to a comfortable absolute altitude, and the archived
 * snow/stone thresholds (y > 80 / y > 60) are kept as-is.
 */

import { Simplex2, Value3, PointGrid, rng, hashSeed } from './noise.js'
import { ID } from './blocks.js'

/** Lifts the archived offsets (around -5) into positive terrain. */
const BASE = 28
export const SEA_LEVEL = 20
export const FLOOR = -8

const L = (amplitude, frequency) => ({ amplitude, frequency })

/**
 * Recycled biome table. `weight` values are the archived biome frequencies.
 */
const BIOMES = [
    {
        name: 'Desert', weight: 20, offset: -5,
        layers: [L(2, 1 / 70), L(1, 1 / 30)],
        top: ID.sand, low: ID.sand,
        grassChance: 0, cactusChance: 0.0006, treeMinDist: null, flowerPatch: null,
    },
    {
        name: 'Plains', weight: 40, offset: -5,
        layers: [L(4, 1 / 70), L(2, 1 / 30)],
        top: ID.grass, low: ID.dirt,
        grassChance: 0.18, treeMinDist: 75, flowerPatch: 20,
        flowers: [['dandelion', 1], ['red_tulip', 1], ['pink_tulip', 1], ['orange_tulip', 1], ['oxeye_daisy', 1], ['cornflower', 1]],
        trees: ['maple', 'elm', 'aspen'],
    },
    {
        name: 'Forest', weight: 40, offset: -5,
        layers: [L(4, 1 / 70), L(2, 1 / 30)],
        top: ID.grass, low: ID.dirt,
        grassChance: 0.025, treeMinDist: 6, flowerPatch: 40,
        flowers: [['poppy', 1], ['oxeye_daisy', 1], ['pink_tulip', 1]],
        trees: ['maple', 'maple', 'pine', 'elm'],
    },
    {
        name: 'Blue', weight: 16, offset: -5,
        layers: [L(4, 1 / 70), L(2, 1 / 30)],
        top: ID.grass, low: ID.dirt,
        grassChance: 0.025, treeMinDist: 6, flowerPatch: 12,
        flowers: [['cornflower', 1], ['blue_orchid', 1], ['lily_of_the_valley', 1]],
        trees: ['cherry', 'maple', 'aspen'],
    },
    {
        name: 'RollingHills', weight: 8, offset: 20,
        layers: [L(20, 0.005), L(4, 1 / 70)],
        top: ID.grass, low: ID.dirt,
        grassChance: 0.06, treeMinDist: 25, flowerPatch: 40,
        flowers: [['poppy', 1], ['oxeye_daisy', 1]],
        trees: ['pine', 'maple', 'cedar'],
    },
    {
        name: 'SnowyMountains', weight: 2, offset: 20, ridged: true,
        layers: [L(18, 0.006), L(9, 0.02)],
        top: ID.grass, low: ID.dirt,
        grassChance: 0.02, treeMinDist: 30, flowerPatch: null,
        trees: ['pine', 'pine', 'cedar'],
    },
    {
        name: 'Ocean', weight: 14, offset: -10,
        layers: [L(3, 1 / 70), L(1, 1 / 30)],
        top: ID.sand, low: ID.sand,
        grassChance: 0, treeMinDist: null, flowerPatch: null,
    },
]

const TOTAL_WEIGHT = BIOMES.reduce((a, b) => a + b.weight, 0)

const DEFAULT_TREES = ['maple', 'pine', 'elm']

/** Ore veins: scatter grid + depth band, in the spirit of the archived ore gen. */
const ORES = [
    { id: ID.coal_ore, cell: 11, radius: 2, min: 4, max: 60, chance: 0.85 },
    { id: ID.iron_ore, cell: 14, radius: 2, min: 0, max: 44, chance: 0.8 },
    { id: ID.gold_ore, cell: 22, radius: 1, min: -6, max: 22, chance: 0.75 },
    { id: ID.lapis_ore, cell: 24, radius: 1, min: -6, max: 24, chance: 0.7 },
    { id: ID.diamond_ore, cell: 30, radius: 1, min: -7, max: 12, chance: 0.7 },
    { id: ID.emerald_ore, cell: 40, radius: 1, min: -7, max: 10, chance: 0.6 },
    { id: ID.moonstone_ore, cell: 26, radius: 1, min: -7, max: 16, chance: 0.75 },
]

export class WorldGen {
    constructor(seed, chunkSize) {
        this.seed = String(seed)
        this.chunkSize = chunkSize

        /**
         * Minigame support. When `voidMode` is on, terrain is skipped entirely
         * and only `overlay` blocks exist -- arenas float in empty space.
         * `overlay` is a Map of "x,y,z" -> block id.
         */
        this.voidMode = false
        this.overlay = null

        this.biomeGrid = new PointGrid(96, `${seed}biome`)
        this.biomeOffset = new Simplex2(`${seed}BiomeOffset`)
        this.perturb = new Simplex2(`${seed}HeightPerturb`)
        this.caves = new Value3(`${seed}Caves`)
        this.caves2 = new Value3(`${seed}Caves2`)

        // One heightmap + scatter grid per biome, seeded like the original.
        for (const b of BIOMES) {
            b._height = new Simplex2(`${seed}${b.name}BiomeHeightMap`)
            b._ridge2 = b.ridged ? new Simplex2(`${seed}${b.name}Ridged2`) : null
            b._ridge3 = b.ridged ? new Simplex2(`${seed}${b.name}Ridged3`) : null
            if (b.treeMinDist) b._trees = new PointGrid(b.treeMinDist, `${seed}${b.name}Trees`)
            if (b.flowerPatch) b._flowers = new PointGrid(b.flowerPatch, `${seed}${b.name}Flowers`)
            if (b.flowers) b._flowerTotal = b.flowers.reduce((a, f) => a + f[1], 0)
        }
        for (const o of ORES) o._grid = new PointGrid(o.cell, `${seed}ore${o.id}`)

        this._colCache = new Map()
    }

    /** Biome at a world column, with archived-style organic borders. */
    biomeAt(x, z) {
        const ox = Math.floor(this.biomeOffset.octaves(x, z, [L(14, 1 / 180)]))
        const oz = Math.floor(this.biomeOffset.octaves(x + 500, z + 860, [L(14, 1 / 180)]))
        const p = this.biomeGrid.closestPoint(x + ox, z + oz)
        // Stable pick from the biome point, weighted by the archived frequencies.
        const r = rng(`${p[0]}|${p[1]}|${this.seed}biomePick`)()
        let t = r * TOTAL_WEIGHT
        for (const b of BIOMES) {
            t -= b.weight
            if (t <= 0) return b
        }
        return BIOMES[1]
    }

    /** Ground/water height for a column. */
    column(x, z) {
        const key = `${x},${z}`
        const hit = this._colCache.get(key)
        if (hit) return hit

        const b = this.biomeAt(x, z)
        const px = x + Math.floor(this.perturb.octaves(x, z, [L(3, 1 / 40)]))
        const pz = z + Math.floor(this.perturb.octaves(x + 200, z + 778, [L(3, 1 / 40)]))

        let h
        if (b.ridged) {
            // Archived ridged mountains: amplitude - |octave| - |octave|
            const r = 40
                - Math.abs(b._height.octaves(px, pz, [L(20, 0.006)]))
                - Math.abs(b._ridge2.octaves(px, pz, [L(12, 0.013)]))
            h = b.offset + BASE + r + b._ridge3.octaves(px, pz, [L(4, 1 / 60)])
        } else {
            h = b.offset + BASE + b._height.octaves(px, pz, b.layers)
        }
        const ground = Math.floor(h)

        // Archived snowy-mountain topsoil thresholds.
        let top = b.top, low = b.low
        if (b.name === 'SnowyMountains') {
            top = ground > 80 ? ID.snow : ground > 60 ? ID.stone : ID.grass
            low = ground > 57 ? ID.stone : ID.dirt
        }
        // Beaches: sand wherever the ground meets the sea.
        if (ground <= SEA_LEVEL + 1 && b.top === ID.grass) {
            top = ID.sand
            low = ID.sand
        }

        const info = { biome: b, ground, top, low, water: ground < SEA_LEVEL ? SEA_LEVEL : null }
        if (this._colCache.size > 60000) this._colCache.clear()
        this._colCache.set(key, info)
        return info
    }

    /** Cave carve test. Kept away from water so lakes don't drain. */
    isCave(x, y, z, ground) {
        if (y <= FLOOR + 2 || y > ground - 4) return false
        if (ground < SEA_LEVEL + 2) return false
        const a = this.caves.noise(x / 26, y / 14, z / 26)
        const b = this.caves2.noise(x / 13, y / 9, z / 13)
        return (a * 0.65 + b * 0.35) > 0.63
    }

    /** Fill one chunk. `edits` is a Map of "x,y,z" -> block id. */
    /**
     * Install an arena. Blocks are bucketed by chunk origin so generation is a
     * single map lookup per chunk rather than a scan of the whole arena.
     */
    setOverlay(blocks) {
        this.overlay = blocks
        this._overlayByChunk = new Map()
        if (!blocks) return
        const cs = this.chunkSize
        const floorDiv = (v) => Math.floor(v / cs) * cs
        for (const [key, id] of blocks) {
            const p = key.split(',')
            const x = +p[0], y = +p[1], z = +p[2]
            const ck = `${floorDiv(x)},${floorDiv(y)},${floorDiv(z)}`
            let bucket = this._overlayByChunk.get(ck)
            if (!bucket) { bucket = []; this._overlayByChunk.set(ck, bucket) }
            bucket.push([x - floorDiv(x), y - floorDiv(y), z - floorDiv(z), id])
        }
    }

    generate(array, cx, cy, cz, edits) {
        const size = this.chunkSize

        // --- minigame / void world --------------------------------------
        if (this.voidMode) {
            const bucket = this._overlayByChunk?.get(`${cx},${cy},${cz}`)
            if (bucket) {
                for (const [i, j, k, id] of bucket) array.set(i, j, k, id)
            }
            // Player edits still apply on top (bridging, spleef, etc).
            if (edits && edits.size) {
                for (const [key, id] of edits) {
                    const p = key.split(',')
                    const x = +p[0], y = +p[1], z = +p[2]
                    if (x < cx || x >= cx + size) continue
                    if (y < cy || y >= cy + size) continue
                    if (z < cz || z >= cz + size) continue
                    if (id) array.set(x - cx, y - cy, z - cz, id)
                    else array.set(x - cx, y - cy, z - cz, 0)
                }
            }
            return
        }

        const margin = 4   // tree canopy reach
        const cols = new Map()
        const colAt = (x, z) => {
            const k = `${x},${z}`
            let c = cols.get(k)
            if (!c) { c = this.column(x, z); cols.set(k, c) }
            return c
        }

        // --- terrain columns -------------------------------------------
        for (let i = 0; i < size; i++) {
            const x = cx + i
            for (let k = 0; k < size; k++) {
                const z = cz + k
                const c = colAt(x, z)
                const g = c.ground

                for (let j = 0; j < size; j++) {
                    const y = cy + j
                    let id = 0
                    if (y <= FLOOR) id = ID.bedrock
                    else if (y === g) id = c.top
                    else if (y < g && y >= g - 3) id = c.low
                    else if (y < g) {
                        id = ID.stone
                        if (this.isCave(x, y, z, g)) id = 0
                    } else if (c.water !== null && y <= c.water) id = ID.water
                    if (id) array.set(i, j, k, id)
                }

                // Surface flora, only when the chunk covers the block above ground.
                const above = g + 1
                if (above >= cy && above < cy + size && c.water === null && g > FLOOR) {
                    this._flora(array, i, above - cy, k, x, z, c)
                }
            }
        }

        // --- ore veins --------------------------------------------------
        for (const ore of ORES) {
            for (let i = -ore.radius; i < size + ore.radius; i++) {
                for (let k = -ore.radius; k < size + ore.radius; k++) {
                    const x = cx + i, z = cz + k
                    const p = ore._grid.closestPoint(x, z)
                    const dx = p[0] - x, dz = p[1] - z
                    const flat = dx * dx + dz * dz
                    if (flat > ore.radius * ore.radius) continue
                    const r = rng(`${p[0]}|${p[1]}|${this.seed}ore${ore.id}`)
                    if (r() > ore.chance) continue
                    const vy = ore.min + Math.floor(r() * (ore.max - ore.min))
                    const vr = ore.radius
                    for (let dy = -vr; dy <= vr; dy++) {
                        const y = vy + dy
                        if (y < cy || y >= cy + size) continue
                        if (y <= FLOOR + 1) continue
                        if (flat + dy * dy > vr * vr + 0.5) continue
                        const c = colAt(x, z)
                        if (y >= c.ground - 1) continue
                        if (i < 0 || i >= size || k < 0 || k >= size) continue
                        if (array.get(i, y - cy, k) !== ID.stone) continue
                        array.set(i, y - cy, k, ore.id)
                    }
                }
            }
        }

        // --- trees (scan a margin so canopies cross chunk borders) ------
        for (let i = -margin; i < size + margin; i++) {
            for (let k = -margin; k < size + margin; k++) {
                const x = cx + i, z = cz + k
                const c = colAt(x, z)
                const b = c.biome
                if (!b._trees || c.water !== null) continue
                if (!b._trees.isPoint(x, z)) continue
                if (c.ground <= FLOOR + 1) continue
                if (this.isCave(x, c.ground, z, c.ground)) continue
                this._tree(array, cx, cy, cz, x, z, c)
            }
        }

        // --- player edits ----------------------------------------------
        if (edits && edits.size) {
            for (const [key, id] of edits) {
                const p = key.split(',')
                const x = +p[0], y = +p[1], z = +p[2]
                if (x < cx || x >= cx + size) continue
                if (y < cy || y >= cy + size) continue
                if (z < cz || z >= cz + size) continue
                array.set(x - cx, y - cy, z - cz, id)
            }
        }
    }

    _flora(array, i, j, k, x, z, c) {
        const b = c.biome
        const r = rng(`${x}${z}${this.seed}flora`)
        if (b.cactusChance && r() < b.cactusChance) {
            const h = 1 + Math.floor(r() * 3)
            for (let n = 0; n < h; n++) {
                if (j + n < array.shape[1]) array.set(i, j + n, k, ID.cactus)
            }
            return
        }
        if (r() < b.grassChance) { array.set(i, j, k, ID.tall_grass); return }
        if (!b._flowers || !b.flowers) return

        // Archived flower patches: closest patch point, radius 3, 50% inside.
        const p = b._flowers.closestPoint(x, z)
        const dx = p[0] - x, dz = p[1] - z
        const d = Math.sqrt(dx * dx + dz * dz)
        if (d >= 3) return
        const pr = rng(`${p[0]}${p[1]}${this.seed}flowerpatch`)
        let t = pr() * b._flowerTotal
        let pick = b.flowers[0][0]
        for (const [name, chance] of b.flowers) { t -= chance; if (t <= 0) { pick = name; break } }
        if (r() < 0.5) array.set(i, j, k, ID[pick])
    }

    _tree(array, cx, cy, cz, x, z, c) {
        const size = this.chunkSize
        const b = c.biome
        const r = rng(`${x}${z}${this.seed}treeHeight`)
        // Archived tree heights: 4..7
        const height = 4 + Math.floor(r() * 4)
        const speciesList = b.trees && b.trees.length ? b.trees : DEFAULT_TREES
        const species = speciesList[Math.floor(r() * speciesList.length)]
        const log = ID[`log_${species}`]
        const leaf = ID[`leaves_${species}`]
        const base = c.ground + 1
        const topY = base + height - 1

        const put = (wx, wy, wz, id, overwrite) => {
            const i = wx - cx, j = wy - cy, k = wz - cz
            if (i < 0 || i >= size || j < 0 || j >= size || k < 0 || k >= size) return
            const cur = array.get(i, j, k)
            if (!overwrite && cur !== 0 && cur !== ID.tall_grass) return
            array.set(i, j, k, id)
        }

        // canopy
        for (let dy = -2; dy <= 1; dy++) {
            const y = topY + dy
            const rad = dy <= -1 ? 2 : 1
            for (let dx = -rad; dx <= rad; dx++) {
                for (let dz = -rad; dz <= rad; dz++) {
                    if (rad === 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2) continue
                    if (dy >= 1 && Math.abs(dx) + Math.abs(dz) > 1) continue
                    if (dx === 0 && dz === 0 && dy <= 0) continue
                    put(x + dx, y, z + dz, leaf, false)
                }
            }
        }
        // trunk
        for (let n = 0; n < height; n++) put(x, base + n, z, log, true)
    }

    /** Safe spawn: highest solid ground near the origin, above water. */
    findSpawn() {
        for (let r = 0; r < 200; r += 4) {
            for (let a = 0; a < 12; a++) {
                const x = Math.round(Math.cos(a / 12 * Math.PI * 2) * r)
                const z = Math.round(Math.sin(a / 12 * Math.PI * 2) * r)
                const c = this.column(x, z)
                if (c.water !== null || c.ground <= SEA_LEVEL || c.ground >= 70) continue
                // Prefer somewhere flat and open, so you don't spawn facing a cliff.
                let flat = true
                for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [0, 2]]) {
                    const n = this.column(x + dx, z + dz)
                    if (n.water !== null || Math.abs(n.ground - c.ground) > 1) { flat = false; break }
                }
                if (flat) return [x + 0.5, c.ground + 2.2, z + 0.5]
            }
        }
        const c = this.column(0, 0)
        return [0.5, Math.max(c.ground, SEA_LEVEL) + 3, 0.5]
    }
}

export { BIOMES }
