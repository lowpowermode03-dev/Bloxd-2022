/**
 * Verifies the no-pointer-lock fallback (drag to look, click to break), which is
 * what runs when the game is embedded in an iframe that denies pointer lock.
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
const page = await browser.newPage({ viewport: { width: 1000, height: 650 } })
const errors = []
page.on('pageerror', e => errors.push(e.message))

// Make pointer lock always fail, like a sandboxed iframe.
await page.addInitScript(() => {
    localStorage.setItem('bloxd2022.world.world1', JSON.stringify({
        seed: 'draglook-test', player: null, hotbar: null, selected: 0, edits: [], savedAt: 0,
    }))
    Element.prototype.requestPointerLock = function () {
        setTimeout(() => document.dispatchEvent(new Event('pointerlockerror')), 0)
        return Promise.reject(new Error('denied'))
    }
})

let failures = 0
const check = (n, c, x = '') => { if (c) console.log(`  ok   ${n}`); else { console.log(`  FAIL ${n} ${x}`); failures++ } }

await page.goto('http://localhost:8080/', { waitUntil: 'networkidle' })
await enterFromHome(page)
await page.waitForFunction(() => window.bloxd.game?.noa.world.playerChunkLoaded, null, { timeout: 90000 })
await page.waitForTimeout(6000)

check('no pointer lock acquired', await page.evaluate(() => !window.bloxd.game.noa.container.hasPointerLock))
check('game still started', await page.evaluate(() => window.bloxd.ui.inGame))
check('no menu trap', await page.evaluate(() => !window.bloxd.ui.isMenuOpen()))

const h0 = await page.evaluate(() => window.bloxd.game.noa.camera.heading)

// Drag across the canvas: should rotate the camera.
await page.mouse.move(500, 320)
await page.mouse.down()
for (let i = 1; i <= 12; i++) await page.mouse.move(500 + i * 18, 320)
const during = await page.evaluate(() => ({
    active: window.bloxd.game.dragLookActive,
    mult: window.bloxd.game.noa.camera.sensitivityMultOutsidePointerlock,
    hint: !document.getElementById('dragLookHint').classList.contains('hidden'),
}))
await page.mouse.up()
await page.waitForTimeout(600)
const h1 = await page.evaluate(() => window.bloxd.game.noa.camera.heading)
console.log(`  heading ${h0.toFixed(3)} -> ${h1.toFixed(3)}`)
check('drag activates look mode', during.active)
check('look sensitivity enabled while dragging', during.mult === 1)
check('drag hint shown', during.hint)
check('drag rotates camera', Math.abs(h1 - h0) > 0.05)
check('look mode released after drag',
    await page.evaluate(() => window.bloxd.game.noa.camera.sensitivityMultOutsidePointerlock) === 0)

// A drag must NOT break a block.
const editsAfterDrag = await page.evaluate(() => window.bloxd.game.store.edits.size)
check('dragging did not break blocks', editsAfterDrag === 0, `${editsAfterDrag} edits`)

// A plain click should still break the targeted block.
await page.evaluate(() => {
    const g = window.bloxd.game
    g.noa.camera.pitch = 0.9   // positive pitch looks down in noa
})
await page.waitForTimeout(900)
const target = await page.evaluate(() => {
    const t = window.bloxd.game.noa.targetedBlock
    return t ? t.position.slice() : null
})
console.log('  target', JSON.stringify(target))
if (target) {
    await page.mouse.move(500, 320)
    await page.mouse.down()
    await page.mouse.up()
    await page.waitForTimeout(700)
    const after = await page.evaluate((p) => ({
        id: window.bloxd.game.noa.world.getBlockID(...p),
        edits: window.bloxd.game.store.edits.size,
    }), target)
    check('click breaks the targeted block', after.id === 0 && after.edits > 0, JSON.stringify(after))
} else {
    check('had a target to click', false)
}

await page.screenshot({ path: 'screenshots/draglook.png', timeout: 60000 })
check('no page errors', errors.length === 0, errors.join('; '))
await browser.close()
console.log(`\n${failures === 0 ? 'ALL CHECKS PASSED' : failures + ' CHECK(S) FAILED'}\n`)
process.exit(failures ? 1 : 0)
