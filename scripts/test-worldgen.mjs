/**
 * Headless sanity checks for the deterministic parts of the game:
 * block table, atlas layout, noise, and terrain generation.
 *
 *   node scripts/test-worldgen.mjs
 */

import ndarray from 'ndarray'
import { BLOCKS, ID, BY_ID, neededTextures, facesOf, PACKS } from '../src/game/blocks.js'
import { WorldGen, SEA_LEVEL, FLOOR } from '../src/game/worldgen.js'
import { Simplex2, PointGrid, rng } from '../src/game/noise.js'

let failures = 0
const check = (name, cond, extra = '') => {
    if (cond) console.log(`  ok   ${name}`)
    else { console.log(`  FAIL ${name} ${extra}`); failures++ }
}

console.log('\n== block table ==')
check('ids are sequential from 1', BLOCKS.every((b, i) => ID[b.key] === i + 1))
check('BY_ID round-trips', BLOCKS.every((b, i) => BY_ID[i + 1] === b))
check('every block has a category', BLOCKS.every(b => b.cat))
check('no duplicate keys', new Set(BLOCKS.map(b => b.key)).size === BLOCKS.length)
check('default pack is first', PACKS[0].id === 'default')
console.log(`  ${BLOCKS.length} blocks, ${neededTextures().length} textures`)

console.log('\n== noise determinism ==')
const a = new Simplex2('seed-a')
const b = new Simplex2('seed-a')
const c = new Simplex2('seed-b')
check('same seed -> same noise', a.noise(12.5, -3.25) === b.noise(12.5, -3.25))
check('different seed -> different noise', a.noise(12.5, -3.25) !== c.noise(12.5, -3.25))
const vals = []
for (let i = 0; i < 500; i++) vals.push(a.noise(i * 0.37, i * 0.21))
check('noise stays in range', vals.every(v => v >= -1.2 && v <= 1.2),
    `min ${Math.min(...vals).toFixed(2)} max ${Math.max(...vals).toFixed(2)}`)
const grid = new PointGrid(12, 'trees')
let points = 0
for (let x = 0; x < 200; x++) for (let z = 0; z < 200; z++) if (grid.isPoint(x, z)) points++
check('point grid scatters ~1 per cell', points > 150 && points < 400, `${points} points in 200x200`)
check('rng repeatable', rng('x')() === rng('x')())

console.log('\n== terrain ==')
const CS = 24
const gen = new WorldGen('test-seed', CS)

function makeChunk(cx, cy, cz) {
    const arr = ndarray(new Uint16Array(CS * CS * CS), [CS, CS, CS])
    gen.generate(arr, cx, cy, cz, new Map())
    return arr
}

// Column heights across a wide area
let min = Infinity, max = -Infinity, water = 0, land = 0
const biomeCounts = new Map()
for (let x = -400; x <= 400; x += 17) {
    for (let z = -400; z <= 400; z += 17) {
        const col = gen.column(x, z)
        min = Math.min(min, col.ground); max = Math.max(max, col.ground)
        if (col.water !== null) water++; else land++
        biomeCounts.set(col.biome.name, (biomeCounts.get(col.biome.name) || 0) + 1)
    }
}
console.log(`  ground range ${min}..${max}, sea level ${SEA_LEVEL}`)
console.log(`  land ${land} / water ${water}`)
console.log('  biomes:', [...biomeCounts.entries()].map(([k, v]) => `${k}=${v}`).join(' '))
check('terrain has relief', max - min > 20)
check('mostly land', land > water * 1.2)
check('multiple biomes appear', biomeCounts.size >= 5)
check('mountains reach snow line', max > 80)

// A surface chunk should contain grass/dirt/stone and some air
const spawn = gen.findSpawn()
console.log('  spawn:', spawn.map(v => v.toFixed(1)).join(', '))
const sx = Math.floor(spawn[0]), sz = Math.floor(spawn[2])
const spawnCol = gen.column(sx, sz)
check('spawn is above sea level', spawn[1] > SEA_LEVEL)
check('spawn is dry land', spawnCol.water === null)
check('spawn sits above ground', spawn[1] > spawnCol.ground)

const cy = Math.floor(spawnCol.ground / CS) * CS
const chunk = makeChunk(Math.floor(sx / CS) * CS, cy, Math.floor(sz / CS) * CS)
const counts = new Map()
for (let i = 0; i < CS; i++) for (let j = 0; j < CS; j++) for (let k = 0; k < CS; k++) {
    const id = chunk.get(i, j, k)
    counts.set(id, (counts.get(id) || 0) + 1)
}
const named = [...counts.entries()].sort((p, q) => q[1] - p[1]).slice(0, 10)
console.log('  chunk contents:', named.map(([id, n]) => `${BY_ID[id]?.name || 'Air'}=${n}`).join(' '))
check('chunk has air', counts.has(0))
check('chunk has stone', counts.has(ID.stone))
check('chunk has surface block', counts.has(ID.grass) || counts.has(ID.sand) || counts.has(ID.snow))
check('all ids valid', [...counts.keys()].every(id => id === 0 || !!BY_ID[id]))

// Bedrock floor + empty sky fast paths
const deep = makeChunk(0, FLOOR - CS, 0)
check('below floor is bedrock', deep.get(0, 0, 0) === ID.bedrock)
const sky = makeChunk(0, 240, 0)
let skyEmpty = true
for (let i = 0; i < CS && skyEmpty; i++) for (let j = 0; j < CS && skyEmpty; j++) for (let k = 0; k < CS; k++) {
    if (sky.get(i, j, k) !== 0) { skyEmpty = false; break }
}
check('high sky chunk is empty', skyEmpty)

// Determinism: same seed twice -> identical data
const gen2 = new WorldGen('test-seed', CS)
const arr2 = ndarray(new Uint16Array(CS * CS * CS), [CS, CS, CS])
gen2.generate(arr2, 0, 24, 0, new Map())
const arr1 = ndarray(new Uint16Array(CS * CS * CS), [CS, CS, CS])
new WorldGen('test-seed', CS).generate(arr1, 0, 24, 0, new Map())
check('generation is deterministic', arr1.data.every((v, i) => v === arr2.data[i]))

// Edits are applied
const edited = ndarray(new Uint16Array(CS * CS * CS), [CS, CS, CS])
gen.generate(edited, 0, 24, 0, new Map([['1,25,1', ID.diamond_block]]))
check('player edits applied', edited.get(1, 1, 1) === ID.diamond_block)

// Trees exist somewhere
let logs = 0, leaves = 0, plants = 0
for (let cx = -48; cx <= 48; cx += CS) {
    for (let cz = -48; cz <= 48; cz += CS) {
        const ch = makeChunk(cx, 24, cz)
        for (let i = 0; i < CS; i++) for (let j = 0; j < CS; j++) for (let k = 0; k < CS; k++) {
            const id = ch.get(i, j, k)
            const blk = BY_ID[id]
            if (!blk) continue
            if (blk.key.startsWith('log_')) logs++
            else if (blk.key.startsWith('leaves_')) leaves++
            else if (blk.plant) plants++
        }
    }
}
console.log(`  trees: ${logs} logs / ${leaves} leaves, plants: ${plants}`)
check('trees generate', logs > 20 && leaves > 40)
check('plants generate', plants > 10)

// Ore coverage
let ores = 0
for (let cx = -24; cx <= 24; cx += CS) {
    const ch = makeChunk(cx, 0, 0)
    for (let i = 0; i < CS; i++) for (let j = 0; j < CS; j++) for (let k = 0; k < CS; k++) {
        if (BY_ID[ch.get(i, j, k)]?.cat === 'Ores') ores++
    }
}
console.log(`  ore blocks near surface: ${ores}`)
check('ores generate', ores > 10)

// Performance
const t0 = performance.now()
const N = 40
for (let n = 0; n < N; n++) makeChunk((n % 8) * CS, 24, Math.floor(n / 8) * CS)
const ms = (performance.now() - t0) / N
console.log(`  avg chunk generation: ${ms.toFixed(2)} ms`)
check('chunk generation is fast enough', ms < 25, `${ms.toFixed(2)}ms`)

console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : failures + ' CHECK(S) FAILED'}\n`)
process.exit(failures ? 1 : 0)
