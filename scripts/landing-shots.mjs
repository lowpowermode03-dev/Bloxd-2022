/**
 * Captures the home-screen artwork straight out of the running game:
 *
 *   public/textures/landing_page/<mode>/gamemode_selector.jpg   (game tile)
 *   public/textures/landing_page/<mode>/screenie-min.jpg        (backdrop)
 *
 * Those are the same paths and file names the archived client used for its
 * `.AvailableGameImg` tiles and rotating `Background` screenshots. The one
 * image that survives from the archive itself is parkour/big-house-snip.jpg
 * (reference copy: inspiration/bloxdhop-2022/extracted/).
 *
 *   node scripts/landing-shots.mjs [url]
 */

import { chromium as pw } from 'playwright-core'
import { launchOptions } from './chromium-env.mjs'
import { mkdirSync } from 'fs'

const URL = process.argv[2] || 'http://localhost:8080/'
const OUT = 'public/textures/landing_page'

const browser = await pw.launch(await launchOptions())
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
page.on('pageerror', e => console.log('  pageerror:', e.message))

await page.addInitScript(() => {
    localStorage.setItem('bloxd2022.world.world1', JSON.stringify({
        seed: 'bloxd-landing', player: null, hotbar: null, selected: 0, edits: [], savedAt: 0,
    }))
    localStorage.setItem('bloxd2022.options', JSON.stringify({
        playerName: 'Bloxd', touchControls: 'off', viewMode: 'first', showCoordinates: false,
        // Postcard shots need the whole arena inside noa's load sphere.
        chunkHorizAddDist: 5, chunkVertAddDist: 3,
    }))
})

await page.goto(URL, { waitUntil: 'networkidle' })
await page.click('#startButton')
await page.waitForFunction(() => window.bloxd.ui.playReady, null, { timeout: 120000 })
await page.fill('#nameInput', 'Bloxd')
await page.click('#playButton')
await page.waitForFunction(() => window.bloxd.game?.noa.world.playerChunkLoaded, null, { timeout: 120000 })
await page.waitForTimeout(6000)

// Nothing but the world in frame.
await page.evaluate(() => {
    document.getElementById('hud').classList.add('hidden')
    document.getElementById('touchLayer').classList.add('hidden')
    const g = window.bloxd.game
    g.view.set('first')
})

const BASE = 44
const SHOTS = [
    { id: 'classic', dir: 'classic', from: null, look: null, backdrop: true, fog: true },
    { id: 'parkour', dir: 'parkour', from: [13, BASE + 13, 15], look: [0, BASE + 6, 2], backdrop: true },
    { id: 'spleef', dir: 'spleef', from: [20, BASE + 22, 18], look: [0, BASE + 5, 0] },
    { id: 'skywars', dir: 'skywars', from: [26, BASE + 28, 20], look: [0, BASE + 4, 0], backdrop: true },
    { id: 'bridge', dir: 'bridge', from: [22, BASE + 20, 10], look: [0, BASE + 3, 0] },
    { id: 'duels', dir: 'duels', from: [20, BASE + 22, 18], look: [0, BASE + 3, 0] },
    { id: 'race', dir: 'race', from: [30, BASE + 26, 22], look: [0, BASE + 4, 0] },
]

/**
 * noa loads chunks inside a sphere around the player's chunk, and both chunk
 * creation and meshing are time-budgeted. Wait until every in-range chunk is
 * known and every work queue is empty, so a shot never catches half a map.
 */
async function waitMeshIdle(maxMs = 90000) {
    const t0 = Date.now()
    let stable = 0
    while (Date.now() - t0 < maxMs) {
        const s = await page.evaluate(() => {
            const g = window.bloxd.game
            const w = g.noa.world
            const [h, v] = w._chunkAddDistance
            let expected = 0
            for (let i = -h; i <= h; i++)
                for (let j = -v; j <= v; j++)
                    for (let k = -h; k <= h; k++)
                        if (i * i + j * j + k * k <= h * h) expected++
            const work = ['_chunksToRequest', '_chunksInvalidated', '_chunksPending',
                '_chunksToMesh', '_chunksToMeshFirst', '_chunksToRemove']
                .reduce((n, key) => n + w[key].count(), 0) + g._genQueue.length
            // noa only *looks* for dirty chunks a few at a time, so an empty
            // queue does not mean "finished" -- count the dirty chunks too.
            let dirty = 0
            for (const [i, j, k] of w._chunksKnown.arr) {
                const c = w._storage.getChunkByIndexes(i, j, k)
                if (c && (c._terrainDirty || c._objectsDirty)) dirty++
            }
            return { work: work + dirty, known: w._chunksKnown.count(), expected }
        })
        stable = (s.work === 0 && s.known >= s.expected) ? stable + 1 : 0
        if (stable >= 2 && Date.now() - t0 > 3000) break
        await page.waitForTimeout(700)
    }
    await page.waitForTimeout(900)
}

for (const s of SHOTS) {
    await page.evaluate(async (s) => {
        const g = window.bloxd.game
        if (s.id === 'classic') {
            if (g.minigames.running) g.minigames.stop()
            await new Promise(r => setTimeout(r, 100))
            const spawn = g.worldgen.findSpawn()
            const from = [spawn[0] + 13, spawn[1] + 11, spawn[2] + 13]
            const look = [spawn[0], spawn[1] + 2, spawn[2]]
            g.teleportPlayer(from)
            g.noa.camera.heading = Math.atan2(look[0] - from[0], look[2] - from[2])
            g.noa.camera.pitch = Math.atan2(from[1] - look[1], Math.hypot(look[0] - from[0], look[2] - from[2]))
        } else {
            g.minigames.start(s.id)
            await new Promise(r => setTimeout(r, 100))
            // Place the camera at the screenshot vantage; gameplay still has gravity and no fly ability.
            g.teleportPlayer(s.from)
            await new Promise(r => setTimeout(r, 200))
            g.noa.camera.heading = Math.atan2(s.look[0] - s.from[0], s.look[2] - s.from[2])
            g.noa.camera.pitch = Math.atan2(
                s.from[1] - s.look[1],
                Math.hypot(s.look[0] - s.from[0], s.look[2] - s.from[2]),
            )
        }
        const body = g.noa.entities.getPhysics(g.noa.playerEntity).body
        body.gravityMultiplier = 0
        body.velocity[0] = body.velocity[1] = body.velocity[2] = 0
    }, s)
    await waitMeshIdle()
    // Hide the HUD again: starting a minigame re-shows the objective box.
    await page.evaluate(() => {
        document.getElementById('hud').classList.add('hidden')
        const g = window.bloxd.game
        // Fog hides the edge of the loaded world, so keep it for terrain shots
        // and drop it for the floating arenas (they are fully loaded).
        g.noa.rendering.getScene().fogMode = window.__keepFog ? 2 : 0
    })
    await page.waitForTimeout(600)

    if (process.env.SHOT_DEBUG) {
        console.log('  debug', JSON.stringify(await page.evaluate(() => {
            const g = window.bloxd.game, w = g.noa.world, c = g.noa.camera
            const [h, v] = w._chunkAddDistance
            let expected = 0
            for (let i = -h; i <= h; i++) for (let j = -v; j <= v; j++) for (let k = -h; k <= h; k++)
                if (i*i + j*j + k*k <= h*h) expected++
            let dirty = 0
            for (const [i, j, k] of w._chunksKnown.arr) {
                const ch = w._storage.getChunkByIndexes(i, j, k)
                if (ch && (ch._terrainDirty || ch._objectsDirty)) dirty++
            }
            return { pos: g.noa.entities.getPosition(g.noa.playerEntity).map(n => +n.toFixed(1)),
                pitch: +c.pitch.toFixed(2), mode: g.minigames.active?.id,
                known: w._chunksKnown.count(), expected, dirty,
                work: ['_chunksToRequest','_chunksPending','_chunksToMesh','_chunksToMeshFirst'].map(k => w[k].count()),
                meshes: g.noa.rendering.getScene().meshes.length }
        })))
    }
    mkdirSync(`${OUT}/${s.dir}`, { recursive: true })
    await page.screenshot({
        path: `${OUT}/${s.dir}/gamemode_selector.jpg`, type: 'jpeg', quality: 88, timeout: 60000,
    })
    console.log(`  tile   ${s.dir}/gamemode_selector.jpg`)
    if (s.backdrop) {
        await page.screenshot({
            path: `${OUT}/${s.dir}/screenie-min.jpg`, type: 'jpeg', quality: 84, timeout: 60000,
        })
        console.log(`  screen ${s.dir}/screenie-min.jpg`)
    }
}

await page.evaluate(() => window.bloxd.game.minigames.stop())
await browser.close()
console.log('\nlanding artwork written to public/textures/landing_page/')
