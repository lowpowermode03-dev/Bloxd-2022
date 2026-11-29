/**
 * Captures a few vantage points so the world can be eyeballed.
 *   node scripts/tour.mjs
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
await page.goto('http://localhost:8080/', { waitUntil: 'networkidle' })
await enterFromHome(page)
await page.waitForFunction(() => window.bloxd.game?.noa.world.playerChunkLoaded, null, { timeout: 90000 })
await page.waitForTimeout(9000)

const shot = async (n) => { await page.screenshot({ path: `screenshots/tour-${n}.png`, timeout: 60000 }); console.log('shot', n) }

// Teleport to an overview vantage and hold position while chunks stream in.
await page.evaluate(() => {
    const g = window.bloxd.game
    const p = g.noa.entities.getPosition(g.noa.playerEntity)
    g.noa.entities.setPosition(g.noa.playerEntity, p[0], p[1] + 22, p[2])
    const body = g.noa.entities.getPhysics(g.noa.playerEntity).body
    body.gravityMultiplier = 0
    body.velocity[0] = body.velocity[1] = body.velocity[2] = 0
    g.noa.camera.heading = 0.7
    g.noa.camera.pitch = 0.45
})
await page.waitForTimeout(12000)
await shot('overview')

// Look at the horizon from up high.
await page.evaluate(() => { window.bloxd.game.noa.camera.pitch = 0.05 })
await page.waitForTimeout(4000)
await shot('horizon')

// Drop to the surface next to a tree for a close-up of leaves / plants.
await page.evaluate(() => {
    const g = window.bloxd.game
    const p = g.noa.entities.getPosition(g.noa.playerEntity)
    const x = Math.floor(p[0]), z = Math.floor(p[2])
    // find a nearby log
    let found = null
    for (let r = 1; r < 20 && !found; r++) {
        for (let dx = -r; dx <= r && !found; dx++) {
            for (let dz = -r; dz <= r && !found; dz++) {
                const c = g.worldgen.column(x + dx, z + dz)
                for (let y = c.ground + 1; y < c.ground + 6; y++) {
                    const id = g.noa.world.getBlockID(x + dx, y, z + dz)
                    if (id && g.noa.registry.getBlockSolidity(id) === false) continue
                    const key = Object.keys(g.registry.noa.registry).length // noop
                    if (id >= 1 && id <= 183) {
                        const b = g.blocksById?.[id]
                    }
                }
                if (c.biome.trees) found = [x + dx, c.ground + 2, z + dz]
            }
        }
    }
    const at = found || [x, g.worldgen.column(x, z).ground + 2, z]
    g.noa.entities.setPosition(g.noa.playerEntity, at[0] + 0.5, at[1] + 1, at[2] + 0.5)
    const body = g.noa.entities.getPhysics(g.noa.playerEntity).body
    body.gravityMultiplier = 2
    body.velocity[0] = body.velocity[1] = body.velocity[2] = 0
    g.noa.camera.pitch = 0.15
})
await page.waitForTimeout(8000)
await shot('surface')

// Swap to a 16x16 pack and re-shoot the same spot.
await page.evaluate(async () => {
    const g = window.bloxd.game
    await g.applyTexturePack('simpleBetter')
    g.ui.images = g.images
    g.ui.renderHotbar()
})
await page.waitForTimeout(6000)
await shot('simplebetter')

await page.evaluate(async () => {
    const g = window.bloxd.game
    await g.applyTexturePack('h4des')
    g.ui.renderHotbar()
})
await page.waitForTimeout(6000)
await shot('h4des')

await browser.close()
