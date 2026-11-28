/**
 * Texture packs -> noa texture atlases.
 *
 * noa v0.33 supports vertical-strip atlases: every material points at the same
 * atlas image and carries an `atlasIndex`, which lets the greedy mesher merge
 * every block face into a single mesh per chunk. We build two strips:
 *
 *   opaque  - fully solid blocks
 *   alpha   - cut-out blocks (leaves, glass)
 *
 * Water and plants are handled separately (translucent material / cross quads).
 *
 * Switching packs rebuilds the strips and pushes the new pixels straight into
 * the existing RawTexture2DArray objects, so the world re-skins instantly with
 * no remeshing and no reload. The tile layout never changes between packs.
 */

import { Texture } from '@babylonjs/core/Materials/Textures/texture'
import { BLOCKS, facesOf } from './blocks.js'

/** Every atlas tile is normalised to this size (sources are 8x8 or 16x16). */
export const TILE = 16

const packUrl = (pack, name) => `packs/${pack}/${name}.png`

/** Classify each texture by how it must be rendered. */
function classify() {
    const alpha = new Set()
    const solo = new Set()   // plants + translucent: own material, not atlased
    const opaque = new Set()

    for (const b of BLOCKS) {
        const faces = facesOf(b)
        for (const t of faces) {
            if (b.plant || b.translucent) solo.add(t)
            else if (b.alpha) alpha.add(t)
            else opaque.add(t)
        }
    }
    // A texture only needs an atlas slot if some atlased block uses it.
    for (const t of solo) { /* keep: may also appear in opaque/alpha */ }
    return {
        opaque: [...opaque].sort(),
        alpha: [...alpha].sort(),
    }
}

export const ATLAS_LAYOUT = classify()

function loadImage(src) {
    return new Promise((resolve, reject) => {
        const img = new Image()
        img.onload = () => resolve(img)
        img.onerror = () => reject(new Error(`failed to load ${src}`))
        img.src = src
    })
}

/** Load every texture the block table needs from one pack. */
export async function loadPackImages(pack, onProgress) {
    const names = new Set()
    for (const b of BLOCKS) facesOf(b).forEach(t => names.add(t))
    const list = [...names].sort()

    const images = new Map()
    let done = 0
    // Load in batches so we don't open 200 sockets at once.
    const BATCH = 24
    for (let i = 0; i < list.length; i += BATCH) {
        const slice = list.slice(i, i + BATCH)
        const loaded = await Promise.all(slice.map(n => loadImage(packUrl(pack, n))))
        slice.forEach((n, k) => images.set(n, loaded[k]))
        done += slice.length
        onProgress?.(done / list.length)
    }
    return images
}

/** Draw a vertical strip atlas; returns a data URL plus name -> layer index. */
function buildAtlas(names, images) {
    const canvas = document.createElement('canvas')
    canvas.width = TILE
    canvas.height = TILE * names.length
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, canvas.width, canvas.height)

    const index = new Map()
    names.forEach((name, i) => {
        const img = images.get(name)
        if (img) ctx.drawImage(img, 0, i * TILE, TILE, TILE)
        index.set(name, i)
    })
    return { url: canvas.toDataURL('image/png'), index, canvas, count: names.length }
}

export function buildAtlases(images) {
    return {
        opaque: buildAtlas(ATLAS_LAYOUT.opaque, images),
        alpha: buildAtlas(ATLAS_LAYOUT.alpha, images),
    }
}

/**
 * Read an atlas back through Babylon exactly the way noa's terrain material
 * plugin does, so the byte layout/orientation is guaranteed to match.
 */
function readAtlasPixels(scene, url) {
    return new Promise((resolve, reject) => {
        const tex = new Texture(url, scene, true, false, Texture.NEAREST_SAMPLINGMODE)
        tex.onLoadObservable.addOnce(() => {
            try {
                const data = tex._readPixelsSync()
                resolve(data)
            } catch (e) {
                reject(e)
            } finally {
                tex.dispose()
            }
        })
        // Texture load errors surface as a console warning in Babylon; guard
        // with a timeout so a bad pack can't hang the loading screen forever.
        setTimeout(() => reject(new Error('atlas read timed out')), 15000)
    })
}

/** Find noa's atlas plugin instances on the terrain materials. */
function atlasPlugins(noa) {
    const out = []
    const mats = noa._terrainMesher?.allTerrainMaterials || []
    for (const mat of mats) {
        const plugins = mat?.pluginManager?._plugins || []
        for (const p of plugins) {
            if (p && p._atlasTextureArray && typeof p.setTextureArrayData === 'function') {
                out.push({ mat, plugin: p })
            }
        }
    }
    return out
}

/**
 * Re-skin the live world with a different pack.
 * `atlases` must come from buildAtlases() with the same layout.
 */
export async function swapTerrainAtlases(noa, atlases) {
    const scene = noa.rendering.getScene()
    const entries = atlasPlugins(noa)
    if (!entries.length) return false   // nothing meshed yet; registration alone is enough

    const [opaquePixels, alphaPixels] = await Promise.all([
        readAtlasPixels(scene, atlases.opaque.url),
        readAtlasPixels(scene, atlases.alpha.url),
    ])

    // Identify each material's strip by its layer count. The two atlases have
    // different tile counts (150 vs 29), and materials keep pointing at the
    // data URL they were first created with, so layer count is the stable key.
    for (const { plugin } of entries) {
        const layers = plugin._atlasTextureArray.depth
        const data = layers === atlases.opaque.count ? opaquePixels
            : layers === atlases.alpha.count ? alphaPixels
                : null
        if (data) plugin._atlasTextureArray.update(data)
    }
    return true
}
