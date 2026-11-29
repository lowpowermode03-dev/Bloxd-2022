/**
 * Headless browser smoke test. Boots the real game in Chromium (SwiftShader
 * WebGL), clicks Play, and exercises breaking/placing, the inventory, the
 * settings menu and a live texture-pack swap.
 *
 *   node scripts/smoke-test.mjs [url]
 */

import { chromium as pw } from 'playwright-core'
import { launchOptions } from './chromium-env.mjs'

const URL = process.argv[2] || 'http://localhost:8080/'

const browser = await pw.launch(await launchOptions())

const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })

const errors = []
const logs = []
page.on('console', (m) => {
    const t = `[${m.type()}] ${m.text()}`
    logs.push(t)
    if (m.type() === 'error') errors.push(t)
})
page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}\n${e.stack || ''}`))

let failures = 0
const check = (name, cond, extra = '') => {
    if (cond) console.log(`  ok   ${name}`)
    else { console.log(`  FAIL ${name} ${extra}`); failures++ }
}

const shot = (n) => page.screenshot({ path: `screenshots/${n}.png`, timeout: 60000 })

console.log(`\n== boot ${URL} ==`)
// Fixed seed so terrain-dependent assertions are reproducible.
await page.addInitScript(() => {
    localStorage.setItem('bloxd2022.world.world1', JSON.stringify({
        seed: 'smoke-test-seed', player: null, hotbar: null, selected: 0, edits: [], savedAt: 0,
    }))
})
await page.goto(URL, { waitUntil: 'networkidle' })
await page.waitForFunction(() => !!window.bloxd?.ui, null, { timeout: 30000 })
check('Start button present', await page.isVisible('#startButton'))
check('home page hidden behind Start', !(await page.isVisible('#homeScreen')))
await shot('00-start')

console.log('\n== recovered 2022 home page ==')
await page.click('#startButton')
await page.waitForFunction(() => window.bloxd.ui.playReady, null, { timeout: 120000 })
check('home page shown after Start', await page.isVisible('#homeScreen'))
await page.waitForSelector('#startScreen', { state: 'hidden', timeout: 5000 })
check('Start gate gone', !(await page.isVisible('#startScreen')))

const home = await page.evaluate(() => {
    const bg = document.getElementById('homeBackground')
    const tiles = [...document.querySelectorAll('#chooseGameWrapper .AvailableGame')]
    return {
        title: document.querySelector('#homeScreen .Title').textContent,
        bgLoaded: bg.naturalWidth > 0,
        bgSrc: bg.getAttribute('src'),
        tiles: tiles.length,
        tileTitles: tiles.map(t => t.querySelector('.AvailableGameText').firstChild.textContent),
        tilesWithImages: tiles.filter(t => t.querySelector('img').naturalWidth > 0).length,
        selected: document.querySelectorAll('.SelectedAvailableGame').length,
        playLabel: document.querySelector('#playButton .MainButtonBody').textContent,
        lobbyLabel: document.querySelector('#lobbyButton .MainButtonBody').textContent,
        login: !!document.getElementById('loginButton'),
        icons: [...document.querySelectorAll('.TopRightIcon')].length,
    }
})
console.log(' ', JSON.stringify(home))
check('archived title', home.title === 'BloxdHop')
check('archived background image loads', home.bgLoaded)
check('seven game tiles', home.tiles === 7, `${home.tiles}`)
check('every tile has artwork', home.tilesWithImages === 7, `${home.tilesWithImages}`)
check('archive mode names kept', home.tileTitles.includes('Peaceful') && home.tileTitles.includes('BloxdHop'))
check('one tile selected', home.selected === 1)
check('Play + Lobby buttons', home.playLabel === 'Play' && home.lobbyLabel === 'Lobby')
check('Login button present', home.login)
check('two top-right icons', home.icons === 2)
await shot('01-home')

// The archive refused names under four characters.
await page.fill('#nameInput', 'ab')
await page.click('#playButton')
await page.waitForTimeout(300)
check('short name rejected', await page.isVisible('#nameError'))
check('still on home page', await page.evaluate(() => !window.bloxd.ui.inGame))

// Lobby window (archived SelectLobby component).
await page.click('#lobbyButton')
await page.waitForTimeout(300)
const lobby = await page.evaluate(() => ({
    visible: !document.getElementById('selectLobbyOverlay').classList.contains('hidden'),
    title: document.getElementById('selectLobbyTitle').textContent,
    info: document.getElementById('selectLobbyInfo').textContent,
}))
console.log(' ', JSON.stringify(lobby))
check('lobby window opens', lobby.visible)
check('lobby title from archive', /^Join .* Lobby$/.test(lobby.title))
check('lobby info line', /lobby$/.test(lobby.info))
await shot('01b-lobby')
await page.click('#selectLobbyClose')

// Login notice.
await page.click('#loginButton')
await page.waitForTimeout(250)
check('login notice opens', await page.isVisible('#loginOverlay'))
await page.click('#loginClose')
await page.waitForTimeout(200)

// Pick a mode tile, then back to Peaceful.
await page.locator('#chooseGameWrapper .AvailableGame').nth(3).click()
await page.waitForTimeout(300)
check('tile click selects a mode',
    await page.evaluate(() => window.bloxd.opts.gamemode === 'skywars'))
await page.locator('#chooseGameWrapper .AvailableGame').nth(0).click()
await page.waitForTimeout(300)
check('back to Peaceful', await page.evaluate(() => window.bloxd.opts.gamemode === ''))

check('default pack is selected',
    await page.evaluate(() => window.bloxd.opts.texturePack) === 'default')

// Hover tooltip (the archive showed a mode description after a short delay).
await page.locator('#chooseGameWrapper .AvailableGame').nth(2).hover()
await page.waitForTimeout(900)
const tip = await page.evaluate(() => {
    const t = document.querySelectorAll('#chooseGameWrapper .GameTileTooltip')[2]
    return { text: t.textContent.slice(0, 60), opacity: getComputedStyle(t).opacity }
})
console.log(' ', JSON.stringify(tip))
check('tile tooltip shows on hover', tip.opacity === '1' && tip.text.length > 10)
await shot('01c-home-tooltip')

// Narrow screen: the recovered home page must not overflow sideways.
await page.setViewportSize({ width: 390, height: 844 })
await page.waitForTimeout(600)
const narrow = await page.evaluate(() => {
    const vw = document.documentElement.clientWidth
    const wide = []
    for (const el of document.querySelectorAll('#root *')) {
        // The blurred backdrop is deliberately scaled 1.1x and clipped.
        if (el.classList.contains('Background')) continue
        const r = el.getBoundingClientRect()
        if (r.width > 0 && (r.right > vw + 1 || r.left < -1)) {
            wide.push(`${el.id || el.className}`.slice(0, 40) + ` [${Math.round(r.left)},${Math.round(r.right)}]`)
        }
    }
    window.scrollTo(60, 0)
    const scrolled = window.scrollX
    window.scrollTo(0, 0)
    return {
        wide: wide.slice(0, 8),
        scrolled,
        playVisible: !!document.getElementById('playButton').offsetParent,
    }
})
console.log(' ', JSON.stringify(narrow))
check('nothing overflows a phone screen', narrow.wide.length === 0, narrow.wide.join(' | '))
check('page cannot scroll sideways', narrow.scrolled === 0, `${narrow.scrolled}`)
check('Play reachable on a phone', narrow.playVisible)
await shot('01d-home-mobile')
await page.setViewportSize({ width: 1280, height: 800 })
await page.waitForTimeout(400)

console.log('\n== start game ==')
await page.fill('#nameInput', 'Tester')
await page.click('#playButton')
await page.waitForFunction(() => !!window.bloxd.game, null, { timeout: 90000 })
await page.waitForFunction(() => window.bloxd.game.noa.world.playerChunkLoaded, null, { timeout: 90000 })
// let a few chunks mesh
await page.waitForTimeout(4000)

const info = await page.evaluate(() => {
    const g = window.bloxd.game
    return {
        blocks: g.noa.registry.getBlockSolidity(1),
        chunks: g.noa.world._chunksKnown.arr.length,
        meshes: g.noa.rendering.getScene().meshes.length,
        materials: g.noa._terrainMesher.allTerrainMaterials.length,
        pos: g.noa.entities.getPosition(g.noa.playerEntity),
        fps: g.noa.rendering.engine.getFps(),
        hudVisible: !document.getElementById('hud').classList.contains('hidden'),
        hotbarSlots: document.querySelectorAll('#hotbar .HotbarSlot').length,
        atlasCounts: { opaque: g.atlases.opaque.count, alpha: g.atlases.alpha.count },
    }
})
console.log(' ', JSON.stringify(info))
check('chunks loaded', info.chunks > 5)
check('terrain meshes exist', info.meshes > 5)
check('terrain materials created', info.materials >= 2)
check('HUD shown', info.hudVisible)
check('hotbar has 9 slots', info.hotbarSlots === 9)
check('atlas layer counts', info.atlasCounts.opaque > 100 && info.atlasCounts.alpha > 20)
// Headless Chromium rasterises WebGL in software (SwiftShader), so wall-clock
// fps says nothing about real hardware. Measure the CPU cost of a frame instead.
const frameCost = await page.evaluate(() => new Promise((resolve) => {
    const scene = window.bloxd.game.noa.rendering.getScene()
    const orig = scene.render.bind(scene)
    const samples = []
    scene.render = function (...a) {
        const t = performance.now()
        const r = orig(...a)
        samples.push(performance.now() - t)
        if (samples.length >= 5) { scene.render = orig; resolve(samples) }
        return r
    }
    setTimeout(() => { scene.render = orig; resolve(samples) }, 20000)
}))
const med = frameCost.sort((a, b) => a - b)[frameCost.length >> 1] ?? Infinity
console.log(`  scene.render median ${med.toFixed(1)} ms (software fps ${info.fps.toFixed(1)})`)
check('frame CPU cost is reasonable', med < 60, `${med.toFixed(1)} ms`)
await shot('02-world')

// Verify the world actually drew something (not a flat clear colour).
const variety = await page.evaluate(() => {
    const c = document.querySelector('#noa-container canvas')
    const g = window.bloxd.game.noa.rendering.getScene()
    return { w: c.width, h: c.height, active: g.getActiveMeshes().length }
})
console.log(' ', JSON.stringify(variety))
check('canvas has size', variety.w > 100 && variety.h > 100)
check('active meshes rendered', variety.active > 0)

console.log('\n== block face materials ==')
const faces = await page.evaluate(() => {
    const g = window.bloxd.game, reg = g.noa.registry
    const nameOf = (id) => {
        const d = reg.getMaterialData(id)
        return d.renderMat ? `solo:${d.renderMat.name}` : (d.texture ? `atlas#${d.atlasIndex}` : 'PLAIN')
    }
    const grassId = g.noa.registry.getBlockID ? 1 : 1
    // grass is block 1: [+x,-x,+y,-y,+z,-z]
    const grass = [0, 1, 2, 3, 4, 5].map(d => nameOf(reg.getBlockFaceMaterial(1, d)))
    const atlas = g.atlases.opaque.index
    const water = nameOf(reg.getBlockFaceMaterial(g.blockIds.water, 2))
    const glow = nameOf(reg.getBlockFaceMaterial(g.blockIds.glowstone, 2))
    return {
        grass, water, glow,
        topIdx: atlas.get('grass_top'), bottomIdx: atlas.get('dirt'), sideIdx: atlas.get('grass_block_side'),
    }
})
console.log(' ', JSON.stringify(faces))
check('grass +y face uses grass_top', faces.grass[2] === `atlas#${faces.topIdx}`)
check('grass -y face uses dirt', faces.grass[3] === `atlas#${faces.bottomIdx}`)
check('grass side faces use grass_block_side',
    faces.grass[0] === `atlas#${faces.sideIdx}` && faces.grass[5] === `atlas#${faces.sideIdx}`)
check('water is textured, not plain white', faces.water.startsWith('solo:'), faces.water)
check('glowstone is textured, not plain white', faces.glow.startsWith('solo:'), faces.glow)

console.log('\n== break / place ==')
const before = await page.evaluate(() => {
    const g = window.bloxd.game
    // Aim straight down at the block under the player's feet.
    const p = g.noa.entities.getPosition(g.noa.playerEntity)
    const x = Math.floor(p[0]), y = Math.floor(p[1]) - 1, z = Math.floor(p[2])
    return { x, y, z, id: g.noa.world.getBlockID(x, y, z), edits: g.store.edits.size }
})
console.log('  target', JSON.stringify(before))
check('ground block exists', before.id !== 0)

const broke = await page.evaluate(({ x, y, z }) => {
    const g = window.bloxd.game
    g.player.breakBlock({ position: [x, y, z] })
    return { id: g.noa.world.getBlockID(x, y, z), edits: g.store.edits.size }
}, before)
check('block removed', broke.id === 0)
check('edit recorded', broke.edits === before.edits + 1)

// Place a few blocks away, so the player's own hitbox isn't in the way.
const placed = await page.evaluate(({ x, y, z }) => {
    const g = window.bloxd.game
    const tx = x + 3, tz = z + 3
    const ty = g.worldgen.column(tx, tz).ground + 1
    g.player.setSlot(0, 5)
    g.player.placeBlock({ adjacent: [tx, ty, tz] })
    return { id: g.noa.world.getBlockID(tx, ty, tz), at: [tx, ty, tz], slot: g.player.hotbar[0] }
}, before)
check('block placed', placed.id === 5, JSON.stringify(placed))

// Placing inside the player must be refused.
const refused = await page.evaluate(() => {
    const g = window.bloxd.game
    const p = g.noa.entities.getPosition(g.noa.playerEntity)
    const at = [Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2])]
    const was = g.noa.world.getBlockID(...at)
    g.player.placeBlock({ adjacent: at })
    return { was, now: g.noa.world.getBlockID(...at) }
})
check('cannot place inside self', refused.now === refused.was, JSON.stringify(refused))
await shot('03-edited')

console.log('\n== inventory ==')
await page.evaluate(() => window.bloxd.ui.toggleInventory())
await page.waitForTimeout(600)
check('inventory open', await page.isVisible('#inventoryOverlay'))
const invCount = await page.locator('#inventoryGrid .InventoryCell').count()
console.log(`  ${invCount} cells`)
check('inventory lists blocks', invCount > 150)
check('paused while menu open', await page.evaluate(() => window.bloxd.game.noa._paused))
check('inputs gated', await page.evaluate(() => window.bloxd.game.noa.inputs.disabled))
await shot('04-inventory')

// Search filters
await page.fill('#inventorySearch', 'wool')
await page.waitForTimeout(300)
const woolCount = await page.locator('#inventoryGrid .InventoryCell').count()
check('search filters', woolCount > 5 && woolCount < invCount, `${woolCount} wool`)
// Typing must not be swallowed by game inputs
check('search text kept', await page.inputValue('#inventorySearch') === 'wool')
await page.fill('#inventorySearch', '')

// Clicking a cell fills the hotbar
await page.locator('#inventoryGrid .InventoryCell').nth(3).click()
await page.waitForTimeout(200)
check('hotbar updated from inventory',
    await page.evaluate(() => window.bloxd.game.player.hotbar[window.bloxd.game.player.selected]) !== 5)

await page.evaluate(() => window.bloxd.ui.closeMenu())
await page.waitForTimeout(400)
check('resumed after menu', await page.evaluate(() => !window.bloxd.game.noa._paused))
check('inputs re-enabled', await page.evaluate(() => !window.bloxd.game.noa.inputs.disabled))

console.log('\n== settings + options ==')
await page.evaluate(() => window.bloxd.ui.openSettings())
await page.waitForTimeout(400)
check('settings open', await page.isVisible('#settingsOverlay'))
const cats = await page.locator('#settingsCategories .SettingsSectionTitle').allTextContents()
console.log('  categories:', cats.map(s => s.trim()).join(', '))
check('settings categories present', cats.length === 7, cats.join(','))
check('includes Skin and Multiplayer', cats.some(c => /Skin/.test(c)) && cats.some(c => /Multiplayer/.test(c)))
await shot('05-settings')

// Move a slider and confirm it reaches the engine
await page.evaluate(() => {
    const s = document.querySelector('#settingsBody input.BloxdSlider')
    s.value = '4'
    s.dispatchEvent(new Event('input', { bubbles: true }))
})
await page.waitForTimeout(1500)
const dist = await page.evaluate(() => window.bloxd.game.noa.world._chunkAddDistance)
check('chunk distance applied', dist[0] === 4, JSON.stringify(dist))

console.log('\n== texture pack swap ==')
await page.evaluate(() => { window.bloxd.ui.category = 'Texture Packs'; window.bloxd.ui._renderSettings() })
await page.waitForTimeout(500)
const packRows = await page.locator('.PackRow').count()
check('all 8 packs listed', packRows === 8, `${packRows}`)
check('Default row marked selected',
    (await page.locator('.PackRow.selected .PackName').textContent()).includes('Default'))
await shot('06-packs')

const beforeSwap = await page.evaluate(() => {
    const g = window.bloxd.game
    const mats = g.noa._terrainMesher.allTerrainMaterials
    const out = []
    for (const m of mats) {
        for (const p of (m?.pluginManager?._plugins || [])) {
            if (p?._atlasTextureArray) out.push(p._atlasTextureArray.depth)
        }
    }
    return out
})
console.log('  atlas depths before:', JSON.stringify(beforeSwap))
check('atlas plugins live', beforeSwap.length > 0)

// Pick a non-default pack
await page.locator('.PackRow').nth(3).click()
await page.waitForFunction(() => window.bloxd.opts.texturePack !== 'default', null, { timeout: 90000 })
await page.waitForTimeout(2500)
const after = await page.evaluate(() => {
    const g = window.bloxd.game
    return {
        pack: g.opts.texturePack,
        registryPack: g.registry.pack,
        imagesPack: g.images.get('dirt')?.__pack,
        soloTextures: [...g.registry.soloMaterials.values()]
            .map(e => e.material.diffuseTexture?.url).filter(Boolean).slice(0, 3),
        meshes: g.noa.rendering.getScene().meshes.length,
    }
})
console.log(' ', JSON.stringify(after))
check('pack changed', after.pack !== 'default')
check('registry re-pointed', after.registryPack === after.pack)
check('solo materials re-pointed', after.soloTextures.every(u => u.includes(`packs/${after.pack}/`)))
check('world still meshed after swap', after.meshes > 5)
await shot('07-pack-swapped')

// Swap back to Default
await page.locator('.PackRow').nth(0).click()
await page.waitForFunction(() => window.bloxd.opts.texturePack === 'default', null, { timeout: 90000 })
await page.waitForTimeout(1500)
check('swapped back to default', await page.evaluate(() => window.bloxd.game.registry.pack) === 'default')

console.log('\n== movement, jumping + Creative flight ==')
await page.evaluate(() => window.bloxd.ui.closeMenu())
await page.waitForTimeout(500)
// Build a flat, unobstructed runway so this tests movement, not terrain luck.
await page.evaluate(() => {
    const g = window.bloxd.game
    const p = g.noa.entities.getPosition(g.noa.playerEntity)
    const x0 = Math.floor(p[0]), z0 = Math.floor(p[2])
    const y = Math.max(g.worldgen.column(x0, z0).ground, 30) + 6
    for (let dx = -2; dx <= 2; dx++) {
        for (let dz = -2; dz <= 20; dz++) {
            g.noa.setBlock(2, x0 + dx, y - 1, z0 + dz)   // stone floor
            for (let dy = 0; dy < 5; dy++) g.noa.setBlock(0, x0 + dx, y + dy, z0 + dz)
        }
    }
    g.noa.camera.heading = 0
    g.noa.entities.setPosition(g.noa.playerEntity, x0 + 0.5, y + 0.1, z0 + 0.5)
})
await page.waitForTimeout(1200)

const walk = async (dir) => {
    const p0 = await page.evaluate(() => window.bloxd.game.noa.entities.getPosition(window.bloxd.game.noa.playerEntity).slice())
    await page.evaluate((d) => { window.bloxd.game.noa.inputs.state[d] = true }, dir)
    await page.waitForTimeout(1600)
    const mid = await page.evaluate(() => {
        const g = window.bloxd.game
        const b = g.noa.entities.getPhysics(g.noa.playerEntity).body
        return { vel: b.velocity.slice(), resting: b.resting.slice() }
    })
    await page.evaluate((d) => { window.bloxd.game.noa.inputs.state[d] = false }, dir)
    const p1 = await page.evaluate(() => window.bloxd.game.noa.entities.getPosition(window.bloxd.game.noa.playerEntity).slice())
    return { dist: Math.hypot(p1[0] - p0[0], p1[2] - p0[2]), ...mid }
}

let w = await walk('forward')
console.log(`  forward: ${w.dist.toFixed(2)} blocks, vel=${w.vel.map(v => v.toFixed(1))} resting=${w.resting}`)
if (w.dist < 0.5) {
    w = await walk('right')
    console.log(`  right:   ${w.dist.toFixed(2)} blocks, vel=${w.vel.map(v => v.toFixed(1))} resting=${w.resting}`)
}
check('player walks', w.dist > 0.5, `${w.dist.toFixed(2)} blocks`)
check('walk speed is sane', Math.hypot(w.vel[0], w.vel[2]) > 1)

await page.waitForTimeout(500)
const jumpY0 = await page.evaluate(() => window.bloxd.game.playerPos()[1])
await page.evaluate(() => { window.bloxd.game.noa.inputs.state.jump = true })
await page.waitForTimeout(350)
await page.evaluate(() => { window.bloxd.game.noa.inputs.state.jump = false })
const jumpY1 = await page.evaluate(() => window.bloxd.game.playerPos()[1])
const flightAvailable = await page.evaluate(() => window.bloxd.game.player.flightAllowed)
await page.evaluate(() => {
    const g = window.bloxd.game
    const p = g.playerPos()
    const x = Math.floor(p[0]), z = Math.floor(p[2]), y = Math.floor(p[1])
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++)
        for (let dy = 0; dy < 40; dy++) g.noa.setBlock(0, x + dx, y + dy, z + dz)
    g.teleportPlayer([x + 0.5, y + 2, z + 0.5])
    g.player.toggleFly()
})
await page.waitForTimeout(500)
const flightStarted = await page.evaluate(() => window.bloxd.game.player.flying)
const flyY0 = await page.evaluate(() => window.bloxd.game.playerPos()[1])
await page.evaluate(() => { window.bloxd.game.noa.inputs.state.jump = true })
await page.waitForTimeout(1100)
await page.evaluate(() => { window.bloxd.game.noa.inputs.state.jump = false })
const flyY1 = await page.evaluate(() => window.bloxd.game.playerPos()[1])
console.log(`  flight ascent ${(flyY1 - flyY0).toFixed(2)} blocks`)
await page.evaluate(() => window.bloxd.game.player.toggleFly())
check('jump still works', jumpY1 - jumpY0 > 0.4)
check('Creative Classic allows flight', flightAvailable && flightStarted)
check('flight can ascend', flyY1 - flyY0 > 3)
await shot('08-creative-flight')

console.log('\n== persistence ==')
const saved = await page.evaluate(() => {
    const g = window.bloxd.game
    g.player.persist()
    g.store.save()
    const raw = localStorage.getItem('bloxd2022.world.world1')
    const opts = localStorage.getItem('bloxd2022.options')
    return { worldBytes: raw?.length || 0, opts: JSON.parse(opts || '{}') }
})
check('world saved to localStorage', saved.worldBytes > 20)
check('options saved', saved.opts.texturePack === 'default')
check('player name saved', saved.opts.playerName === 'Tester')

console.log('\n== exit to home ==')
await page.evaluate(() => window.bloxd.ui.openSettings())
await page.waitForTimeout(300)
await page.click('#settingsExit')
await page.waitForTimeout(600)
check('back at home screen', await page.isVisible('#homeScreen'))
check('hud hidden', await page.evaluate(() => document.getElementById('hud').classList.contains('hidden')))
await shot('09-home-again')

console.log('\n== console errors ==')
if (errors.length) {
    for (const e of errors.slice(0, 12)) console.log('  ' + e.slice(0, 400))
} else console.log('  none')
check('no page errors', errors.length === 0, `${errors.length} errors`)

await browser.close()
console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : failures + ' CHECK(S) FAILED'}\n`)
process.exit(failures ? 1 : 0)
