/**
 * Boot: show the Start gate, then the recovered 2022 Bloxd home page.
 *
 * Start warms the selected texture pack in the background -- the archived home
 * screen showed "Loading game..." until its libraries were ready, and did the
 * same job. Play then builds the engine from the warmed images and goes
 * straight into the world.
 */

import { UI } from './ui/ui.js'
import { Game } from './game/game.js'
import { loadOptions } from './game/settings.js'
import { loadPackImages, buildAtlases } from './game/textures.js'
import { tagImages } from './game/icons.js'
import { PACKS, DEFAULT_PACK } from './game/blocks.js'

const opts = loadOptions()

let ui = null
let game = null
let booting = false
let warming = false
let warm = null          // { pack, images, atlases }

async function boot() {
    let manifest = null
    try {
        manifest = await (await fetch('packs/manifest.json')).json()
    } catch (e) {
        console.warn('texture manifest missing -- run `npm run textures`', e)
    }

    // Fall back to Default if a saved pack is no longer available.
    if (!PACKS.some(p => p.id === opts.texturePack)) opts.texturePack = DEFAULT_PACK

    ui = new UI(manifest)
    ui.onPlay = start
    ui.onStart = prewarm
    ui.onStartPackChange = () => { warm = null; prewarm() }
    ui.setPlayReady(false)

    // Persist on tab close so block edits / position survive a refresh.
    window.addEventListener('beforeunload', () => {
        if (!game) return
        game.player.persist()
        game.store.save()
    })

    // Handy for debugging in the console.
    window.bloxd = { ui, opts, get game() { return game } }
}

/** Load the pack behind the home screen so Play is instant. */
async function prewarm() {
    if (warming || game) return
    if (warm && warm.pack === opts.texturePack) { ui.setPlayReady(true); return }
    warming = true
    ui.setPlayReady(false)
    try {
        const images = tagImages(await loadPackImages(opts.texturePack), opts.texturePack)
        warm = { pack: opts.texturePack, images, atlases: buildAtlases(images) }
    } catch (err) {
        console.warn('pre-load failed, will load on Play', err)
    } finally {
        warming = false
        ui.setPlayReady(true)
    }
}

async function start() {
    if (booting) return
    if (game) { ui.enterGame(); return }
    booting = true
    try {
        let images, atlases
        if (warm && warm.pack === opts.texturePack) {
            ui.setLoading('Starting...', 0.8)
            images = warm.images
            atlases = warm.atlases
        } else {
            ui.setLoading('Loading textures...', 0)
            images = tagImages(
                await loadPackImages(opts.texturePack, f => ui.setLoading('Loading textures...', f * 0.7)),
                opts.texturePack,
            )
            ui.setLoading('Building atlas...', 0.75)
            atlases = buildAtlases(images)
        }

        ui.setLoading('Generating world...', 0.85)
        // Let the loading bar paint before the engine takes the main thread.
        await new Promise(r => setTimeout(r, 30))

        game = new Game(ui, opts, images, atlases)

        ui.setLoading('Ready', 1)
        await new Promise(r => setTimeout(r, 120))
        ui.hideLoading()
        ui.enterGame()
        ui.flashMessage('Left click to break, right click to place')
        ui.flashMessage('Press Tab for blocks')
    } catch (err) {
        console.error(err)
        ui.setLoading(`Failed to start: ${err.message}`, 1)
    } finally {
        booting = false
    }
}

boot()
