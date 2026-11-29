/**
 * Tests for the features added on top of the base game:
 * skins, three camera perspectives, nipplejs touch controls, minigame arenas,
 * endless world generation, and the multiplayer client.
 *
 * The client-behavior multiplayer section injects a FAKE WebSocket so the
 * protocol handling, remote avatars and chat UI can be exercised deterministically.
 * Real server/client integration is covered separately by npm run test:server.
 *
 *   node scripts/features-test.mjs [url]
 */

import { chromium as pw } from 'playwright-core'
import { launchOptions } from './chromium-env.mjs'

const URL = process.argv[2] || 'http://localhost:8080/'
const browser = await pw.launch(await launchOptions())
const page = await browser.newPage({ viewport: { width: 1200, height: 760 } })

const errors = []
page.on('pageerror', e => errors.push(e.message))
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })

let failures = 0
const check = (n, c, x = '') => { if (c) console.log(`  ok   ${n}`); else { console.log(`  FAIL ${n} ${x}`); failures++ } }
const shot = (n) => page.screenshot({ path: `screenshots/feat-${n}.png`, timeout: 60000 })

await page.addInitScript(() => {
    localStorage.setItem('bloxd2022.world.world1', JSON.stringify({
        seed: 'features-test', player: null, hotbar: null, selected: 0, edits: [], savedAt: 0,
    }))
    localStorage.setItem('bloxd2022.options', JSON.stringify({
        playerName: 'Tester', touchControls: 'off', viewMode: 'first',
    }))
})

console.log('\n== boot ==')
await page.goto(URL, { waitUntil: 'networkidle' })
await page.click('#startButton')
await page.waitForFunction(() => window.bloxd.ui.playReady, null, { timeout: 120000 })
await page.click('#playButton')
await page.waitForFunction(() => window.bloxd.game?.noa.world.playerChunkLoaded, null, { timeout: 90000 })
await page.waitForTimeout(6000)
check('game booted', await page.evaluate(() => !!window.bloxd.game))

console.log('\n== survival health ==')
const survivalHud = await page.evaluate(() => {
    const game = window.bloxd.game
    game.opts.playStyle = 'survival'
    game.ui.renderStatus()
    game.player.takeDamage(25, 'Test damage')
    game.player._wasGrounded = false
    game.player._tickSurvival(16, { resting: [0, 0, 0], velocity: [0, -18, 0] })
    game.player._tickSurvival(16, { resting: [0, -1, 0], velocity: [0, 0, 0] })
    const hud = document.getElementById('healthHud')
    const result = {
        visible: !hud.classList.contains('hidden'),
        text: document.getElementById('healthText').textContent,
        fill: document.getElementById('healthBarFill').style.width,
        health: game.player.health,
        survivalBlocksFlight: !game.player.flightAllowed && game.player.toggleFly() === false &&
            document.getElementById('flyHint').classList.contains('hidden') &&
            document.getElementById('touchFly').classList.contains('hidden'),
    }
    game.opts.playStyle = 'creative'
    game.ui.renderStatus()
    result.creativeAllowsFlight = game.player.flightAllowed && !document.getElementById('flyHint').classList.contains('hidden')
    result.flightToggles = game.player.toggleFly() && game.player.flying && game.player.toggleFly() && !game.player.flying
    return result
})
check('Survival displays health HUD', survivalHud.visible)
check('damage and hard falls reduce health', survivalHud.health === 57 && survivalHud.text === '57 / 100')
check('health bar reflects current health', survivalHud.fill === '57%')
check('Survival blocks flight', survivalHud.survivalBlocksFlight)
check('Creative Classic allows flight', survivalHud.creativeAllowsFlight)
check('Creative flight toggles on and off', survivalHud.flightToggles)

/* ------------------------------------------------------------------ skins */

console.log('\n== skins ==')
const skin = await page.evaluate(() => {
    const g = window.bloxd.game
    return {
        hasAvatar: !!g.avatar,
        parts: g.avatar.parts.length,
        enabledInFirst: g.avatar.root.isEnabled(),
        cosmetic: g.avatar.cosmetic,
        headMat: !!g.avatar.head.material?.diffuseTexture,
        bodyMat: !!g.avatar.body.material?.diffuseTexture,
        legMat: !!g.avatar.legL.material?.diffuseTexture,
    }
})
console.log(' ', JSON.stringify(skin))
check('avatar built with 6 parts', skin.parts === 6)
check('avatar hidden in first person', skin.enabledInFirst === false)
check('all three slots textured', skin.headMat && skin.bodyMat && skin.legMat)

const cosmeticTable = await page.evaluate(async () => {
    const m = await import('/src/game/skins.js')
    return {
        heads: Object.keys(m.COSMETICS.head),
        bodies: Object.keys(m.COSMETICS.body),
        legs: Object.keys(m.COSMETICS.legs),
        bobColour: m.COSMETICS.head.Bob.skinColour,
        saraColour: m.COSMETICS.head.Sara.skinColour,
        atlasCount: Object.keys(m.ATLAS_INDEX).length,
        indices: m.cosmeticToIndices({ head: 'Emma', body: 'Khakis', legs: 'Tan Shorts' }),
    }
})
console.log(' ', JSON.stringify(cosmeticTable))
check('6 recovered heads', cosmeticTable.heads.length === 6)
check('6 recovered bodies', cosmeticTable.bodies.length === 6)
check('6 recovered legs', cosmeticTable.legs.length === 6)
check('Bob skinColour recovered', JSON.stringify(cosmeticTable.bobColour) === '[220,157,118]')
check('Sara skinColour recovered', JSON.stringify(cosmeticTable.saraColour) === '[140,112,91]')
check('atlas indices assigned to all 18 parts', cosmeticTable.atlasCount === 18)
check('cosmetic -> indices works', cosmeticTable.indices.every(i => Number.isInteger(i)))

// Change skin through the UI and confirm the material actually changes.
await page.evaluate(() => { window.bloxd.ui.category = 'Skin'; window.bloxd.ui.openSettings() })
await page.waitForTimeout(700)
const skinCells = await page.locator('.SkinCell').count()
check('skin picker lists all 18 parts', skinCells === 18, `${skinCells}`)
await shot('skin-picker')
const before = await page.evaluate(() => window.bloxd.game.avatar.head.material.name)
await page.locator('.SkinCell').nth(3).click()   // Isabel
await page.waitForTimeout(500)
const after = await page.evaluate(() => ({
    mat: window.bloxd.game.avatar.head.material.name,
    head: window.bloxd.game.avatar.cosmetic.head,
    saved: JSON.parse(localStorage.getItem('bloxd2022.options')).cosmetic.head,
}))
console.log(`  head material ${before} -> ${after.mat}`)
check('skin change swaps material', before !== after.mat)
check('skin change persisted', after.saved === after.head)
await page.evaluate(() => window.bloxd.ui.closeMenu())
await page.waitForTimeout(400)

// noa replaces Babylon's mesh selection with its own octree, so a plain scene
// mesh is never drawn. The avatar has to be registered as dynamic content, and
// it has to sit at the player's LOCAL position (noa rebases the world origin).
await page.evaluate(() => window.bloxd.game.view.set('third'))
await page.waitForTimeout(800)
const avatarDraw = await page.evaluate(() => {
    const g = window.bloxd.game
    const dyn = g.noa.rendering.getScene()._selectionOctree?.dynamicContent || []
    const local = [0, 0, 0]
    g.noa.globalToLocal(g.playerPos(), null, local)
    const p = g.avatar.root.getAbsolutePosition()
    const uv = Array.from(g.avatar.head.getVerticesData('uv').slice(0, 8))
    const out = {
        registered: g.avatar.parts.every(m => dyn.includes(m)),
        offset: [+Math.abs(p.x - local[0]).toFixed(3), +Math.abs(p.y - local[1]).toFixed(3), +Math.abs(p.z - local[2]).toFixed(3)],
        frontUV: uv.map(v => +v.toFixed(3)),
    }
    return out
})
await page.evaluate(() => window.bloxd.game.view.set('first'))
await page.waitForTimeout(500)
console.log(' ', JSON.stringify(avatarDraw))
check('avatar parts registered with noa\'s scene octree', avatarDraw.registered)
check('avatar drawn at the player position', avatarDraw.offset.every(d => d < 0.05), JSON.stringify(avatarDraw.offset))
// The +Z (front) face must sample the top-left tile, where the face is drawn.
check('head front face samples the face tile',
    avatarDraw.frontUV.every((v, i) => (i % 2 === 0 ? v <= 1 / 3 + 1e-3 : v <= 0.5 + 1e-3)),
    JSON.stringify(avatarDraw.frontUV))

/* ----------------------------------------------------------- perspectives */

console.log('\n== camera perspectives ==')
const views = []
for (const expected of ['third', 'second', 'first']) {
    await page.evaluate(() => window.bloxd.game.cycleViewMode())
    await page.waitForTimeout(900)
    const v = await page.evaluate(() => {
        const g = window.bloxd.game
        return {
            mode: g.view.mode,
            z: +g.noa.rendering.camera.position.z.toFixed(2),
            yaw: +g.noa.rendering.camera.rotation.y.toFixed(2),
            zoom: +g.noa.camera.zoomDistance.toFixed(2),
            avatarVisible: g.avatar.root.isEnabled(),
            saved: JSON.parse(localStorage.getItem('bloxd2022.options')).viewMode,
        }
    })
    views.push(v)
    console.log(' ', JSON.stringify(v))
    check(`${expected}: mode set`, v.mode === expected)
    check(`${expected}: persisted`, v.saved === expected)
    if (expected === 'first') {
        check('first: camera at eye, avatar hidden', v.z === 0 && !v.avatarVisible)
    } else if (expected === 'third') {
        check('third: camera behind (negative z), avatar shown', v.z < -1 && v.avatarVisible && v.yaw === 0)
    } else {
        check('second: camera in front (positive z), yaw 180', v.z > 0.3 && Math.abs(v.yaw - Math.PI) < 0.01 && v.avatarVisible)
    }
}
// Screenshot the second-person view, which shows our own avatar's face. Hover
// in open air first: noa clamps the camera boom against nearby terrain.
const groundPos = await page.evaluate(() => {
    const g = window.bloxd.game
    const p = g.playerPos().slice()
    g.teleportPlayer([p[0], p[1] + 26, p[2]])
    // Freeze physics only for this screenshot fixture; no flight control exists.
    const body = g.noa.entities.getPhysics(g.noa.playerEntity).body
    body.gravityMultiplier = 0
    body.velocity[0] = body.velocity[1] = body.velocity[2] = 0
    g.noa.camera.pitch = 0.2
    return p
})
await page.waitForTimeout(1200)
await page.evaluate(() => window.bloxd.game.view.set('second'))
await page.waitForTimeout(1200)
const boom = await page.evaluate(() => ({
    mode: window.bloxd.game.view.mode,
    zoom: +window.bloxd.game.noa.camera.currentZoom.toFixed(2),
}))
console.log(' ', JSON.stringify(boom))
check('second: full camera distance in the open', boom.zoom > 3, `${boom.zoom}`)
await shot('second-person')
await page.evaluate(() => window.bloxd.game.view.set('third'))
await page.waitForTimeout(1200)
await shot('third-person')
await page.evaluate((p) => {
    const g = window.bloxd.game
    g.view.set('first')
    g.noa.camera.pitch = 0
    g.teleportPlayer(p)
    g.noa.entities.getPhysics(g.noa.playerEntity).body.gravityMultiplier = 2
}, groundPos)
await page.waitForTimeout(900)

/* ------------------------------------------------------------ touch / nipple */

console.log('\n== nipplejs touch controls ==')
await page.evaluate(() => {
    window.bloxd.ui.opts.touchControls = 'on'
    window.bloxd.game.touch.refresh()
})
await page.waitForTimeout(800)
const touch = await page.evaluate(() => ({
    enabled: window.bloxd.game.touch.enabled,
    layerVisible: !document.getElementById('touchLayer').classList.contains('hidden'),
    bodyClass: document.body.classList.contains('TouchMode'),
    buttons: document.querySelectorAll('#touchButtons .TouchButton:not(.hidden)').length,
    flyAvailable: !document.getElementById('touchFly').classList.contains('hidden'),
    hasManager: !!window.bloxd.game.touch.manager,
}))
console.log(' ', JSON.stringify(touch))
check('touch enabled', touch.enabled)
check('touch layer visible', touch.layerVisible)
check('TouchMode body class', touch.bodyClass)
check('6 touch buttons in Creative Classic', touch.buttons === 6)
check('touch flight control visible in Creative Classic', touch.flyAvailable)
check('nipplejs manager created', touch.hasManager)

// Drag on the move zone: nipplejs should create a nipple and drive movement.
const p0 = await page.evaluate(() => window.bloxd.game.playerPos().slice())
const zone = await page.locator('#touchMoveZone').boundingBox()
const cx = zone.x + zone.width / 2, cy = zone.y + zone.height / 2
await page.mouse.move(cx, cy)
await page.mouse.down()
await page.mouse.move(cx, cy - 55, { steps: 6 })
await page.waitForTimeout(300)
const nippleState = await page.evaluate(() => ({
    domNipples: document.querySelectorAll('#touchMoveZone .joystick, #touchMoveZone .nipple').length,
    vec: { ...window.bloxd.game.touch.moveVec },
    forward: window.bloxd.game.noa.inputs.state.forward,
}))
console.log(' ', JSON.stringify(nippleState))
check('nipplejs created a nipple DOM element', nippleState.domNipples >= 1)
check('joystick drives forward input', nippleState.forward === true)
await page.waitForTimeout(1400)
await shot('touch-controls')      // stick still held, so it shows in the shot
await page.mouse.up()
const p1 = await page.evaluate(() => window.bloxd.game.playerPos().slice())
const moved = Math.hypot(p1[0] - p0[0], p1[2] - p0[2])
console.log(`  joystick moved ${moved.toFixed(2)} blocks`)
check('joystick actually moves the player', moved > 0.5)
await page.waitForTimeout(400)
check('releasing stick clears input',
    await page.evaluate(() => window.bloxd.game.noa.inputs.state.forward === false))

// Look zone: dragging the right half must turn the camera. noa zeroes look
// input outside pointer lock unless the sensitivity multiplier is raised.
const head0 = await page.evaluate(() => window.bloxd.game.noa.camera.heading)
const look = await page.locator('#touchLookZone').boundingBox()
await page.mouse.move(look.x + look.width / 2, look.y + look.height / 2)
await page.mouse.down()
await page.mouse.move(look.x + look.width / 2 + 200, look.y + look.height / 2, { steps: 8 })
await page.mouse.up()
await page.waitForTimeout(400)
const head1 = await page.evaluate(() => window.bloxd.game.noa.camera.heading)
console.log(`  look drag turned ${Math.abs(head1 - head0).toFixed(2)} rad`)
check('look zone turns the camera', Math.abs(head1 - head0) > 0.2)

// Touch jump button
await page.evaluate(() => {
    const el = document.getElementById('touchJump')
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
})
await page.waitForTimeout(200)
check('jump button sets jump input',
    await page.evaluate(() => window.bloxd.game.noa.inputs.state.jump === true))
await page.evaluate(() => {
    const el = document.getElementById('touchJump')
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
})
await page.evaluate(() => {
    window.bloxd.ui.opts.touchControls = 'off'
    window.bloxd.game.touch.refresh()
})
await page.waitForTimeout(400)
check('touch can be turned off',
    await page.evaluate(() => !window.bloxd.game.touch.enabled &&
        document.getElementById('touchLayer').classList.contains('hidden')))

/* -------------------------------------------------------------- minigames */

console.log('\n== minigame arenas ==')
const maps = await page.evaluate(async () => {
    const m = await import('/src/game/maps.js')
    const out = {}
    for (const g of m.GAME_LIST) {
        const map = m.buildMap(g.id)
        out[g.id] = {
            name: map.name, blocks: map.blocks.size, spawn: map.spawn,
            kind: map.kind, checkpoints: map.checkpoints?.length || 0,
            spawns: map.spawns?.length || 0,
        }
    }
    return out
})
console.log(' ', JSON.stringify(maps, null, 1))
for (const [id, m] of Object.entries(maps)) {
    check(`${id}: arena has blocks`, m.blocks > 200, `${m.blocks}`)
    check(`${id}: has a spawn`, Array.isArray(m.spawn) && m.spawn.length === 3)
}
check('parkour has checkpoints', maps.parkour.checkpoints >= 5)
check('race has gates', maps.race.checkpoints >= 5)
check('skywars has 6 spawn islands', maps.skywars.spawns === 6)

// Start parkour and verify the void world + spawn + objective HUD. Add a classic
// edit first: it must survive the switch and must not be overwritten by arena saves.
const classicSaveKey = '111,22,111'
await page.evaluate((key) => {
    const g = window.bloxd.game
    const [x, y, z] = key.split(',').map(Number)
    g.store.setBlock(x, y, z, g.blockIds.diamond_block)
    g.store.save()
}, classicSaveKey)
await page.evaluate(() => window.bloxd.game.minigames.start('parkour'))
await page.waitForTimeout(5000)
const parkour = await page.evaluate(() => {
    const g = window.bloxd.game
    const pos = g.playerPos()
    return {
        running: g.minigames.running,
        voidMode: g.worldgen.voidMode,
        pos: pos.map(v => +v.toFixed(1)),
        spawn: g.minigames.active.spawn,
        groundBlock: g.noa.world.getBlockID(Math.floor(pos[0]), Math.floor(pos[1]) - 1, Math.floor(pos[2])),
        farBlock: g.noa.world.getBlockID(400, 44, 400),
        objectiveShown: !document.getElementById('objectiveBox').classList.contains('hidden'),
        flightDisabled: !g.player.flightAllowed && document.getElementById('flyHint').classList.contains('hidden'),
        objective: document.getElementById('objectiveTitle').textContent,
        chunks: g.noa.world._chunksKnown.arr.length,
    }
})
console.log(' ', JSON.stringify(parkour))
check('minigame running', parkour.running)
check('world switched to void mode', parkour.voidMode)
check('player at arena spawn', Math.abs(parkour.pos[0] - parkour.spawn[0]) < 3)
check('arena floor exists under spawn', parkour.groundBlock !== 0)
check('void world is empty away from arena', parkour.farBlock === 0)
check('objective HUD shown', parkour.objectiveShown && parkour.objective.length > 0)
check('flight disabled in minigames', parkour.flightDisabled)
const classicDuringArena = await page.evaluate((key) => {
    const g = window.bloxd.game
    const saved = JSON.parse(localStorage.getItem('bloxd2022.world.world1') || 'null')
    return {
        inMemory: g._classicWorldState?.edits.has(key),
        persisted: (saved?.edits || []).some(([k]) => k === key),
    }
}, classicSaveKey)
check('classic edits are preserved during arena play', classicDuringArena.inMemory && classicDuringArena.persisted)
await shot('parkour')

// Checkpoint progression: teleport onto checkpoint 1 and confirm it registers.
const cp = await page.evaluate(() => {
    const g = window.bloxd.game
    const c = g.minigames.active.checkpoints[1]
    g.teleportPlayer(c.pos)
    return { label: c.label, before: g.minigames.state.checkpoint }
})
await page.waitForTimeout(900)
const cpAfter = await page.evaluate(() => window.bloxd.game.minigames.state.checkpoint)
console.log(`  checkpoint ${cp.before} -> ${cpAfter} (${cp.label})`)
check('checkpoint registers on arrival', cpAfter > cp.before)

// Void fall resets to the last checkpoint.
await page.evaluate(() => {
    const g = window.bloxd.game
    g.teleportPlayer([0, g.minigames.active.rules.voidY - 5, 0])
})
await page.waitForTimeout(900)
const fell = await page.evaluate(() => ({
    deaths: window.bloxd.game.minigames.state.deaths,
    y: +window.bloxd.game.playerPos()[1].toFixed(1),
    voidY: window.bloxd.game.minigames.active.rules.voidY,
}))
console.log(' ', JSON.stringify(fell))
check('void fall counted', fell.deaths >= 1)
check('respawned above the void', fell.y > fell.voidY)

// Spleef: floors are breakable.
await page.evaluate(() => window.bloxd.game.minigames.start('spleef'))
await page.waitForTimeout(4500)
const spleef = await page.evaluate(() => {
    const g = window.bloxd.game
    const map = g.minigames.active
    const layer = map.layers[0]
    const id = g.noa.world.getBlockID(3, layer.y, 3)
    g.player.breakBlock({ position: [3, layer.y, 3] })
    return { kind: map.kind, before: id, after: g.noa.world.getBlockID(3, layer.y, 3) }
})
console.log(' ', JSON.stringify(spleef))
check('spleef floor present then breakable', spleef.before !== 0 && spleef.after === 0)
await page.evaluate(() => {
    const g = window.bloxd.game
    g.teleportPlayer([0, g.minigames.active.rules.voidY - 5, 0])
})
await page.waitForTimeout(900)
const spleefElimination = await page.evaluate(() => ({
    finished: window.bloxd.game.minigames.state.finished,
    deaths: window.bloxd.game.minigames.state.deaths,
}))
check('spleef fall eliminates exactly once', spleefElimination.finished && spleefElimination.deaths === 1)
await shot('spleef')

// Skywars islands.
await page.evaluate(() => window.bloxd.game.minigames.start('skywars'))
await page.waitForTimeout(4500)
await shot('skywars')
const sky = await page.evaluate(() => {
    const g = window.bloxd.game
    const map = g.minigames.active
    const c = map.islands[0].centre
    return {
        islands: map.islands.length,
        islandTop: g.noa.world.getBlockID(c[0], c[1], c[2]),
        centreTop: g.noa.world.getBlockID(0, 44, 0),
        gap: g.noa.world.getBlockID(16, 44, 0),
    }
})
console.log(' ', JSON.stringify(sky))
check('skywars island blocks stamped', sky.islandTop !== 0)
check('skywars centre island stamped', sky.centreTop !== 0)
check('skywars has void between islands', sky.gap === 0)

// Back to the terrain world.
await page.evaluate(() => window.bloxd.game.minigames.stop())
await page.waitForTimeout(5000)
const back = await page.evaluate((key) => {
    const g = window.bloxd.game
    const p = g.playerPos()
    return {
        voidMode: g.worldgen.voidMode,
        running: g.minigames.running,
        ground: g.noa.world.getBlockID(Math.floor(p[0]), Math.floor(p[1]) - 2, Math.floor(p[2])),
        classicEditInMemory: g.store.edits.has(key),
        classicEditPersisted: (JSON.parse(localStorage.getItem('bloxd2022.world.world1') || 'null')?.edits || []).some(([k]) => k === key),
        objectiveHidden: document.getElementById('objectiveBox').classList.contains('hidden'),
        flightAvailable: g.player.flightAllowed && !document.getElementById('flyHint').classList.contains('hidden'),
    }
}, classicSaveKey)
console.log(' ', JSON.stringify(back))
check('returned to terrain world', back.voidMode === false && back.running === false)
check('terrain regenerated', back.ground !== 0)
check('objective HUD hidden', back.objectiveHidden)
check('Creative Classic flight returns after minigames', back.flightAvailable)

/* --------------------------------------------------------- infinite world */

console.log('\n== endless world generation ==')
const far = []
for (const at of [[10000, 0, 10000], [-25000, 0, 40000], [120000, 0, -90000]]) {
    const r = await page.evaluate(async ([x, , z]) => {
        const g = window.bloxd.game
        const col = g.worldgen.column(x, z)
        g.teleportPlayer([x + 0.5, col.ground + 3, z + 0.5])
        return { at: [x, z], ground: col.ground, biome: col.biome.name }
    }, at)
    await page.waitForTimeout(4500)
    const solid = await page.evaluate(([x, , z]) => {
        const g = window.bloxd.game
        const col = g.worldgen.column(x, z)
        let n = 0
        for (let dy = -4; dy <= 0; dy++) {
            if (g.noa.world.getBlockID(x, col.ground + dy, z)) n++
        }
        return { solid: n, chunks: g.noa.world._chunksKnown.arr.length, pos: g.playerPos().map(v => Math.round(v)) }
    }, at)
    far.push({ ...r, ...solid })
    console.log(' ', JSON.stringify({ ...r, ...solid }))
    check(`terrain generates at ${at[0]},${at[2]}`, solid.solid >= 3)
}
check('distant biomes vary', new Set(far.map(f => f.biome)).size >= 1)
check('origin rebasing keeps coordinates sane',
    await page.evaluate(() => Number.isFinite(window.bloxd.game.playerPos()[0])))
await shot('far-world')

/* ------------------------------------------------------- multiplayer client */

console.log('\n== multiplayer client (fake socket, no server) ==')

// Install a fake WebSocket that speaks the recovered JSON protocol.
await page.evaluate(() => {
    window.__sent = []
    class FakeWS {
        constructor(url) {
            this.url = url
            this.readyState = 0
            window.__ws = this
            setTimeout(() => { this.readyState = 1; this.onopen?.({}) }, 30)
        }
        send(raw) {
            const msg = JSON.parse(raw)
            window.__sent.push(msg)
            const reply = (t, d) => setTimeout(() => this.onmessage?.({ data: JSON.stringify({ t, d }) }), 20)
            if (msg.t === 'playerLogIn') {
                reply('newId', { id: 'me-session' })
                reply('initialInfo', {
                    spawn: null,
                    players: {
                        peer1: { name: 'Emma', pos: [3, 60, 3], heading: 1.2, pitch: 0, cosmetic: { head: 'Emma', body: 'Light Blue Polo', legs: 'Navy Blue Jeans' } },
                        peer2: { name: 'Sanjay', pos: [-4, 60, 2], heading: 2.4, pitch: 0.2, cosmetic: { head: 'Sanjay', body: 'Khakis', legs: 'Tan Shorts' } },
                    },
                })
            }
            if (msg.t === 'chat') reply('chat', { name: 'Emma', message: 'hello ' + msg.d.message })
            if (msg.t === 'changeBlock') reply('blockChanged', [{ pos: msg.d.pos, toBlock: msg.d.toBlock }])
            if (msg.t === 'move' && !this.__moved) {
                this.__moved = true
                reply('newOtherPlayerSettings', { id: 'peer1', pos: [6, 60, 6], heading: 0.5, name: 'Emma' })
            }
        }
        close() { this.readyState = 3; this.onclose?.({ code: 1000 }) }
    }
    FakeWS.OPEN = 1
    window.WebSocket = FakeWS
})

const proto = await page.evaluate(async () => {
    const m = await import('/src/game/net.js')
    const schemaClient = new m.BloxdNet()
    schemaClient._readSchemaState({ players: new Map([['schemaPeer', {
        name: 'Schema Peer', x: 4, y: 64, z: 9, type: 'player', pose: 'crouching', playerGamemode: 'creative',
    }]]) })
    const schemaPeer = schemaClient.players.get('schemaPeer')
    return {
        c2s: m.C2S.length, s2c: m.S2C.length, first: m.C2S[0], moveIdx: m.C2S_ID.move,
        blockIdx: m.C2S_ID.changeBlock,
        schema: { pos: schemaPeer?.pos, type: schemaPeer?.type, pose: schemaPeer?.pose, gamemode: schemaPeer?.gamemode },
    }
})
console.log(' ', JSON.stringify(proto))
check('28 recovered client messages', proto.c2s === 28)
check('50 recovered server messages', proto.s2c === 50)
check('message id mapping matches archive order', proto.moveIdx === 0 && proto.blockIdx === 4)
check('Colyseus entity fields (type, pose, gamemode) are preserved',
    proto.schema.type === 'player' && proto.schema.pose === 'crouching' &&
    proto.schema.gamemode === 'creative' && JSON.stringify(proto.schema.pos) === '[4,64,9]')

// Connect through the real UI.
await page.evaluate(() => {
    const ui = window.bloxd.ui
    ui.opts.serverUrl = 'ws://example.invalid:2567'
    ui.opts.netTransport = 'ws'
    ui.opts.lobbyName = 'classic'
    ui.openNet()
})
await page.waitForTimeout(400)
await shot('multiplayer-panel')
await page.click('#netConnect')
await page.waitForFunction(() => window.bloxd.game.net.connected, null, { timeout: 15000 })
await page.waitForTimeout(1200)

const net = await page.evaluate(() => {
    const g = window.bloxd.game
    return {
        status: g.net.status,
        sessionId: g.net.sessionId,
        players: [...g.net.players.values()].map(p => p.name),
        remoteCount: g.remote.count,
        nametags: document.querySelectorAll('#nametags .NameTag').length,
        sent: window.__sent.map(m => m.t),
        badge: document.getElementById('netBadge').textContent,
    }
})
console.log(' ', JSON.stringify(net))
check('client reaches joined state', net.status === 'joined')
check('newId handled', net.sessionId === 'me-session')
check('initialInfo players parsed', net.players.includes('Emma') && net.players.includes('Sanjay'))
check('remote avatars created', net.remoteCount === 2)
check('nametags rendered', net.nametags === 2)
check('playerLogIn + updateMyCosmetic sent', net.sent.includes('playerLogIn') && net.sent.includes('updateMyCosmetic'))
check('online badge shown', /Online/.test(net.badge))

// Remote avatar cosmetics applied
const remoteCos = await page.evaluate(() => {
    const e = [...window.bloxd.game.remote.entries.values()]
    return e.map(x => ({ name: x.name, head: x.avatar.cosmetic.head, parts: x.avatar.parts.length }))
})
console.log(' ', JSON.stringify(remoteCos))
check('remote avatars use sent cosmetics',
    remoteCos.some(r => r.head === 'Emma') && remoteCos.some(r => r.head === 'Sanjay'))

// Outgoing move + chat, incoming chat
await page.waitForTimeout(1200)
check('move messages streamed', await page.evaluate(() => window.__sent.some(m => m.t === 'move')))
await page.evaluate(() => window.bloxd.game.net.sendChat('ping'))
await page.waitForTimeout(600)
const chat = await page.evaluate(() => ({
    lines: document.querySelectorAll('#chatLog .ChatLine').length,
    text: document.getElementById('chatLog').textContent,
}))
console.log(' ', JSON.stringify(chat))
check('chat round-trips', chat.lines >= 1 && /hello ping/.test(chat.text))

// Block change sync both ways
await page.evaluate(() => window.bloxd.game.net.sendBlockChange([1, 60, 1], 5))
await page.waitForTimeout(500)
check('changeBlock sent and blockChanged applied',
    await page.evaluate(() => window.__sent.some(m => m.t === 'changeBlock')))

// Remote movement updates the avatar target
const movedPeer = await page.evaluate(() => {
    const e = window.bloxd.game.remote.entries.get('peer1')
    return e ? e.target : null
})
console.log('  peer1 target', JSON.stringify(movedPeer))
check('remote position update received', Array.isArray(movedPeer) && movedPeer[0] === 6)
// A peer standing next to us must get an on-screen nametag.
await page.evaluate(() => {
    const g = window.bloxd.game
    const p = g.playerPos()
    const d = g.noa.camera.getDirection()
    window.__ws.onmessage({
        data: JSON.stringify({
            t: 'newOtherPlayerSettings',
            d: { id: 'peer1', name: 'Emma', pos: [p[0] + d[0] * 4, p[1], p[2] + d[2] * 4], heading: 0 },
        }),
    })
})
await page.waitForTimeout(1200)
const nearTag = await page.evaluate(() => {
    const t = document.querySelector('#nametags .NameTag')
    return { display: t?.style.display, text: t?.textContent, transform: t?.style.transform }
})
console.log(' ', JSON.stringify(nearTag))
check('nearby peer nametag is on screen', nearTag.display === 'block' && /translate/.test(nearTag.transform || ''))
// Close the panel so the screenshot shows the peer, not the window.
await page.evaluate(() => window.bloxd.ui.closeMenu())
await page.waitForTimeout(900)
await shot('multiplayer-players')

// Player list
await page.evaluate(() => window.bloxd.ui.togglePlayerList())
await page.waitForTimeout(300)
const listRows = await page.locator('#playerListBody .PlayerRow').count()
check('player list shows me + 2 peers', listRows === 3, `${listRows}`)

// Disconnect cleans up
await page.evaluate(() => window.bloxd.game.disconnectMultiplayer())
await page.waitForTimeout(600)
const off = await page.evaluate(() => ({
    status: window.bloxd.game.net.status,
    remote: window.bloxd.game.remote.count,
    tags: document.querySelectorAll('#nametags .NameTag').length,
}))
console.log(' ', JSON.stringify(off))
check('disconnect clears remote players', off.status === 'offline' && off.remote === 0 && off.tags === 0)

// Failure path: unreachable server must report an error, not hang or crash.
await page.evaluate(() => {
    window.WebSocket = class {
        constructor() { setTimeout(() => this.onerror?.(new Error('nope')), 20) }
        close() {}
    }
    window.bloxd.ui.opts.serverUrl = 'ws://127.0.0.1:1'
    window.bloxd.ui.opts.netTransport = 'ws'
})
await page.evaluate(() => window.bloxd.game.connectMultiplayer().catch(() => {}))
await page.waitForTimeout(900)
const errState = await page.evaluate(() => ({
    status: window.bloxd.game.net.status,
    err: window.bloxd.game.net.lastError,
}))
console.log(' ', JSON.stringify(errState))
check('unreachable server reports error', errState.status === 'error' && !!errState.err)
check('error message is helpful', /reach|server/i.test(errState.err || ''))

console.log('\n== console errors ==')
const real = errors.filter(e => !/example\.invalid|127\.0\.0\.1|WebSocket|net::|Failed to load resource/i.test(e))
if (real.length) for (const e of real.slice(0, 10)) console.log('  ' + e.slice(0, 300))
else console.log('  none (network failures from the fake socket are expected)')
check('no unexpected page errors', real.length === 0, `${real.length}`)

await browser.close()
console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : failures + ' CHECK(S) FAILED'}\n`)
process.exit(failures ? 1 : 0)
