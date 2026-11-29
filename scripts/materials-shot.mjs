/**
 * Builds a small showcase of the special material paths (water, lava, glass,
 * leaves, glowstone, plants) and photographs it, so the non-atlased materials
 * can be eyeballed.
 */
import { chromium as pw } from 'playwright-core'
import { launchOptions } from './chromium-env.mjs'

// Start gate -> recovered home page -> Play. The name rule is the archive's:
// four characters or more.
async function enterFromHome(page, name = 'Tester') {
    await page.click('#startButton')
    await page.waitForFunction(() => window.bloxd.ui.playReady, null, { timeout: 120000 })
    await page.fill('#nameInput', name)
    await page.click('#playButton')
}

const browser = await pw.launch(await launchOptions())
const page = await browser.newPage({ viewport: { width: 1100, height: 700 } })
page.on('pageerror', e => console.log('PAGEERROR', e.message))
await page.addInitScript(() => {
    localStorage.setItem('bloxd2022.world.world1', JSON.stringify({
        seed: 'materials-showcase', player: null, hotbar: null, selected: 0, edits: [], savedAt: 0,
    }))
})
await page.goto('http://localhost:8080/', { waitUntil: 'networkidle' })
await enterFromHome(page)
await page.waitForFunction(() => window.bloxd.game?.noa.world.playerChunkLoaded, null, { timeout: 90000 })
await page.waitForTimeout(9000)

const built = await page.evaluate(() => {
    const g = window.bloxd.game, ID = g.blockIds
    const p = g.noa.entities.getPosition(g.noa.playerEntity)
    const x0 = Math.floor(p[0]), z0 = Math.floor(p[2])
    const y = Math.max(g.worldgen.column(x0, z0).ground, 30) + 8

    // Clear a stage and lay a stone floor.
    for (let dx = -6; dx <= 10; dx++) {
        for (let dz = -6; dz <= 10; dz++) {
            g.noa.setBlock(ID.stone, x0 + dx, y - 1, z0 + dz)
            for (let dy = 0; dy < 8; dy++) g.noa.setBlock(0, x0 + dx, y + dy, z0 + dz)
        }
    }

    // A row of showcase blocks, 4 blocks in front of the camera.
    const row = ['water', 'lava', 'glass', 'leaves_maple', 'glowstone', 'ice', 'grass', 'sand', 'oak_log', 'bricks']
    const placed = []
    row.forEach((key, i) => {
        const id = ID[key]
        if (!id) { placed.push([key, 'MISSING']); return }
        const bx = x0 - 4 + i, bz = z0 + 4
        g.noa.setBlock(id, bx, y, bz)
        g.noa.setBlock(id, bx, y + 1, bz)
        placed.push([key, id])
    })

    // Some plants on the floor.
    for (let i = 0; i < 5; i++) {
        const key = ['tall_grass', 'poppy', 'dandelion', 'cornflower', 'oxeye_daisy'][i]
        if (ID[key]) g.noa.setBlock(ID[key], x0 - 3 + i * 2, y, z0 + 2)
    }

    g.noa.entities.setPosition(g.noa.playerEntity, x0 + 0.5, y + 1.6, z0 - 1.5)
    const body = g.noa.entities.getPhysics(g.noa.playerEntity).body
    body.velocity[0] = body.velocity[1] = body.velocity[2] = 0
    g.noa.camera.heading = 0
    g.noa.camera.pitch = -0.12
    return { y, placed }
})
console.log(JSON.stringify(built))
await page.waitForTimeout(9000)
await page.screenshot({ path: 'screenshots/materials-default.png', timeout: 60000 })
console.log('shot materials-default')

await page.evaluate(async () => { await window.bloxd.game.applyTexturePack('jamBloxds'); window.bloxd.game.ui.renderHotbar() })
await page.waitForTimeout(7000)
await page.screenshot({ path: 'screenshots/materials-jambloxds.png', timeout: 60000 })
console.log('shot materials-jambloxds')

await browser.close()
