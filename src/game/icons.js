/**
 * Block icons for the hotbar / inventory.
 *
 * Draws a small isometric cube from the pack's own top/side/front PNGs, so the
 * icons re-skin along with the world when the texture pack changes.
 */

import { BY_ID, facesOf } from './blocks.js'

const cache = new Map()

function faceTransform(ctx, img, O, U, V, shade, ox, oy) {
    ctx.save()
    ctx.setTransform(U[0], U[1], V[0], V[1], O[0] + ox, O[1] + oy)
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(img, 0, 0, 1, 1)
    if (shade > 0) {
        ctx.fillStyle = `rgba(0,0,0,${shade})`
        ctx.fillRect(0, 0, 1, 1)
    }
    ctx.restore()
}

/** Render one block icon to a data URL. */
export function blockIcon(blockId, images, size = 48) {
    const block = BY_ID[blockId]
    if (!block) return ''
    const packKey = images.__packId || 'default'
    const key = `${packKey}|${blockId}|${size}`
    const hit = cache.get(key)
    if (hit) return hit

    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')
    ctx.imageSmoothingEnabled = false

    const [topName, , sideName, frontName] = facesOf(block)
    const top = images.get(topName)
    const side = images.get(sideName)
    const front = images.get(frontName) || side

    if (block.plant) {
        // Flat sprite for flowers / grass / torches.
        const img = images.get(topName)
        if (img) {
            const pad = Math.round(size * 0.08)
            ctx.drawImage(img, pad, pad, size - pad * 2, size - pad * 2)
        }
    } else {
        const pad = Math.max(1, Math.round(size * 0.04))
        const w = size - pad * 2
        const h = size - pad * 2
        const T = [w / 2, 0], R = [w, h / 4], M = [w / 2, h / 2], L = [0, h / 4]
        const L2 = [0, h * 0.75], M2 = [w / 2, h]

        const sub = (a, b) => [a[0] - b[0], a[1] - b[1]]

        // left face (side), right face (front), top face -- painter's order
        if (side) faceTransform(ctx, side, L, sub(M, L), sub(L2, L), 0.28, pad, pad)
        if (front) faceTransform(ctx, front, M, sub(R, M), sub(M2, M), 0.12, pad, pad)
        if (top) faceTransform(ctx, top, T, sub(R, T), sub(L, T), 0, pad, pad)
    }

    const url = canvas.toDataURL('image/png')
    cache.set(key, url)
    return url
}

/** Drop cached icons when the pack changes. */
export function clearIconCache() { cache.clear() }

/** Attach the pack id so cache keys separate packs. */
export function tagImages(images, packId) {
    images.__packId = packId
    return images
}
