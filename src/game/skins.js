/**
 * Player skins / cosmetics.
 *
 * The cosmetic table below is recovered verbatim from the archived 2022 client
 * (819.97c9cf86.chunk.js), which defined three slots -- head / body / legs --
 * each entry carrying a texture key, a preview key and (for heads) a skinColour:
 *
 *   head: { Bob: { texture:"bob_head", skinColour:[220,157,118] }, ... }
 *
 * The original packed every part into one `componentAtlas`, assigning each an
 * `atlasIdx` in declaration order. We keep that same ordering so a server that
 * sends cosmetic indices lines up with the archived client.
 *
 * The skin PNGs themselves were not in the capture (and aren't in
 * bloxdy/texture-packs, which only ships block/item textures), so each part is
 * drawn procedurally from the recovered names + skinColour values. Drop a real
 * `public/skins/<texture>.png` in and it is used instead -- see loadSkinOverrides.
 */

export const SKIN_TILE = 16

/** Recovered from the archive, in declaration order (atlasIdx assignment). */
export const COSMETICS = {
    head: {
        Bob: { texture: 'bob_head', previewTex: 'bob_head_preview', skinColour: [220, 157, 118] },
        Emma: { texture: 'emma_head', previewTex: 'emma_head_preview', skinColour: [239, 216, 177] },
        Leo: { texture: 'leo_head', previewTex: 'leo_head_preview', skinColour: [255, 224, 177] },
        Isabel: { texture: 'isabel_head', previewTex: 'isabel_head_preview', skinColour: [220, 157, 118] },
        Sanjay: { texture: 'sanjay_head', previewTex: 'sanjay_head_preview', skinColour: [181, 135, 72] },
        Sara: { texture: 'sara_head', previewTex: 'sara_head_preview', skinColour: [140, 112, 91] },
    },
    body: {
        Bob: { texture: 'bob_body', previewTex: 'bob_body_preview' },
        Emma: { texture: 'emma_body', previewTex: 'emma_body_preview' },
        'Light Blue Polo': { texture: 'light_blue_polo', previewTex: 'light_blue_polo_preview' },
        'Green Top With Rolled Up Sleeves': { texture: 'green_top_with_rolled_up_sleeves', previewTex: 'green_top_with_rolled_up_sleeves_preview' },
        Khakis: { texture: 'khakis_body', previewTex: 'khakis_body_preview' },
        'Light Blue Crop Top': { texture: 'light_blue_crop_top', previewTex: 'light_blue_crop_top_preview' },
    },
    legs: {
        Bob: { texture: 'bob_legs', previewTex: 'bob_legs_preview' },
        Emma: { texture: 'emma_legs', previewTex: 'emma_legs_preview' },
        'Navy Blue Jeans': { texture: 'navy_blue_jeans', previewTex: 'navy_blue_jeans_preview' },
        'Tan Shorts': { texture: 'tan_shorts', previewTex: 'tan_shorts_preview' },
        Khakis: { texture: 'khakis_legs', previewTex: 'khakis_legs_preview' },
        'Navy Blue Denim Shorts': { texture: 'navy_blue_denim_shorts', previewTex: 'navy_blue_denim_shorts_preview' },
    },
}

export const SLOTS = ['head', 'body', 'legs']

/** Same atlasIdx assignment the original used: iterate slots, then entries. */
export const ATLAS_INDEX = {}
{
    let i = 0
    for (const slot of SLOTS) {
        for (const name of Object.keys(COSMETICS[slot])) {
            ATLAS_INDEX[COSMETICS[slot][name].texture] = i++
        }
    }
}

export const DEFAULT_COSMETIC = { head: 'Bob', body: 'Bob', legs: 'Bob' }

/**
 * Art direction per character. The archive gave us skinColour but not the hair
 * or clothing pixels, so these are chosen to match each named outfit.
 */
const HEAD_STYLE = {
    Bob: { hair: [92, 62, 38], style: 'short', eyes: [60, 92, 140] },
    Emma: { hair: [214, 170, 84], style: 'long', eyes: [78, 122, 92] },
    Leo: { hair: [176, 132, 62], style: 'short', eyes: [70, 100, 130] },
    Isabel: { hair: [38, 30, 30], style: 'long', eyes: [80, 62, 48] },
    Sanjay: { hair: [26, 22, 24], style: 'short', eyes: [50, 40, 34] },
    Sara: { hair: [44, 30, 26], style: 'curls', eyes: [56, 42, 34] },
}

const BODY_STYLE = {
    Bob: { main: [86, 132, 196], trim: [64, 104, 164], sleeve: 'short' },
    Emma: { main: [206, 96, 124], trim: [176, 72, 100], sleeve: 'short' },
    'Light Blue Polo': { main: [127, 178, 229], trim: [96, 146, 200], sleeve: 'polo' },
    'Green Top With Rolled Up Sleeves': { main: [74, 158, 92], trim: [56, 128, 74], sleeve: 'rolled' },
    Khakis: { main: [194, 178, 128], trim: [166, 150, 104], sleeve: 'long' },
    'Light Blue Crop Top': { main: [168, 212, 240], trim: [138, 186, 220], sleeve: 'crop' },
}

const LEGS_STYLE = {
    Bob: { main: [58, 72, 110], shoe: [52, 44, 40], length: 'full' },
    Emma: { main: [72, 96, 150], shoe: [200, 200, 206], length: 'full' },
    'Navy Blue Jeans': { main: [44, 62, 107], shoe: [60, 52, 48], length: 'full' },
    'Tan Shorts': { main: [201, 168, 124], shoe: [230, 230, 234], length: 'short' },
    Khakis: { main: [181, 162, 106], shoe: [92, 74, 56], length: 'full' },
    'Navy Blue Denim Shorts': { main: [52, 73, 110], shoe: [226, 226, 230], length: 'short' },
}

const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`
const shade = (c, k) => c.map(v => Math.max(0, Math.min(255, Math.round(v * k))))

/**
 * Each part texture is a 3x2 grid of 16x16 tiles:
 *   row 0: front, back, top
 *   row 1: bottom, left, right
 * Box faces are UV-mapped onto those tiles (see avatar.js).
 */
export const PART_GRID = { cols: 3, rows: 2 }
export const TILE_ORDER = ['front', 'back', 'top', 'bottom', 'left', 'right']

function makeCanvas(w, h) {
    const c = document.createElement('canvas')
    c.width = w; c.height = h
    const ctx = c.getContext('2d')
    ctx.imageSmoothingEnabled = false
    return { canvas: c, ctx }
}

/** Deterministic per-pixel noise so textures look hand-drawn, not flat. */
function grain(ctx, x, y, w, h, base, amount, seed) {
    let s = seed
    const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff
    for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
            const k = 1 + (rnd() - 0.5) * amount
            ctx.fillStyle = rgb(shade(base, k))
            ctx.fillRect(x + i, y + j, 1, 1)
        }
    }
}

function tileOrigin(name) {
    const i = TILE_ORDER.indexOf(name)
    return [(i % PART_GRID.cols) * SKIN_TILE, Math.floor(i / PART_GRID.cols) * SKIN_TILE]
}

function drawHead(ctx, name) {
    const entry = COSMETICS.head[name]
    const skin = entry.skinColour
    const st = HEAD_STYLE[name] || HEAD_STYLE.Bob
    const T = SKIN_TILE
    const seed = [...name].reduce((a, c) => a + c.charCodeAt(0), 7)

    // Every face starts as skin.
    for (const t of TILE_ORDER) {
        const [x, y] = tileOrigin(t)
        grain(ctx, x, y, T, T, skin, 0.10, seed + TILE_ORDER.indexOf(t))
    }

    // Hair: top tile fully, plus a fringe on the other tiles.
    const [tx, ty] = tileOrigin('top')
    grain(ctx, tx, ty, T, T, st.hair, 0.16, seed + 99)

    const fringe = st.style === 'long' ? 6 : st.style === 'curls' ? 5 : 4
    for (const t of ['front', 'back', 'left', 'right']) {
        const [x, y] = tileOrigin(t)
        const depth = t === 'back' ? (st.style === 'long' ? 13 : 7) : fringe
        grain(ctx, x, y, T, depth, st.hair, 0.16, seed + 31)
        if (st.style === 'curls') {
            for (let i = 0; i < T; i += 3) {
                ctx.fillStyle = rgb(shade(st.hair, 1.18))
                ctx.fillRect(x + i, y + depth - 1, 2, 2)
            }
        }
        if (st.style === 'long' && t !== 'front') {
            grain(ctx, x, y, 2, T, st.hair, 0.16, seed + 12)
            grain(ctx, x + T - 2, y, 2, T, st.hair, 0.16, seed + 13)
        }
    }

    // Face on the front tile.
    const [fx, fy] = tileOrigin('front')
    const eyeY = fy + fringe + 3
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(fx + 3, eyeY, 3, 2)
    ctx.fillRect(fx + 10, eyeY, 3, 2)
    ctx.fillStyle = rgb(st.eyes)
    ctx.fillRect(fx + 4, eyeY, 2, 2)
    ctx.fillRect(fx + 11, eyeY, 2, 2)
    // brows
    ctx.fillStyle = rgb(shade(st.hair, 0.8))
    ctx.fillRect(fx + 3, eyeY - 1, 3, 1)
    ctx.fillRect(fx + 10, eyeY - 1, 3, 1)
    // nose + mouth
    ctx.fillStyle = rgb(shade(skin, 0.82))
    ctx.fillRect(fx + 7, eyeY + 3, 2, 2)
    ctx.fillStyle = rgb(shade(skin, 0.62))
    ctx.fillRect(fx + 5, eyeY + 6, 6, 1)
    ctx.fillStyle = rgb(shade(skin, 1.06))
    ctx.fillRect(fx + 5, eyeY + 7, 6, 1)
}

function drawBody(ctx, name, skinColour) {
    const st = BODY_STYLE[name] || BODY_STYLE.Bob
    const T = SKIN_TILE
    const seed = [...name].reduce((a, c) => a + c.charCodeAt(0), 11)
    for (const t of TILE_ORDER) {
        const [x, y] = tileOrigin(t)
        grain(ctx, x, y, T, T, st.main, 0.09, seed + TILE_ORDER.indexOf(t))
    }
    // collar / neckline on front + back
    for (const t of ['front', 'back']) {
        const [x, y] = tileOrigin(t)
        ctx.fillStyle = rgb(st.trim)
        ctx.fillRect(x, y, T, 2)
        if (st.sleeve === 'polo') {
            ctx.fillStyle = rgb(shade(st.main, 1.2))
            ctx.fillRect(x + 5, y, 6, 4)
            ctx.fillStyle = rgb(st.trim)
            ctx.fillRect(x + 7, y + 1, 2, 3)
        }
        if (st.sleeve === 'crop') {
            // bare midriff at the bottom of the torso
            grain(ctx, x, y + T - 4, T, 4, skinColour, 0.09, seed + 5)
        }
        // hem
        ctx.fillStyle = rgb(st.trim)
        ctx.fillRect(x, y + T - 2, T, 1)
    }
    // shoulders: rolled sleeves show skin on the lower side tiles
    for (const t of ['left', 'right']) {
        const [x, y] = tileOrigin(t)
        if (st.sleeve === 'rolled') {
            ctx.fillStyle = rgb(shade(st.main, 1.15))
            ctx.fillRect(x, y + 8, T, 3)
            grain(ctx, x, y + 11, T, 5, skinColour, 0.09, seed + 7)
        } else if (st.sleeve === 'short' || st.sleeve === 'crop') {
            grain(ctx, x, y + 9, T, 7, skinColour, 0.09, seed + 8)
        }
    }
}

function drawLegs(ctx, name, skinColour) {
    const st = LEGS_STYLE[name] || LEGS_STYLE.Bob
    const T = SKIN_TILE
    const seed = [...name].reduce((a, c) => a + c.charCodeAt(0), 17)
    for (const t of TILE_ORDER) {
        const [x, y] = tileOrigin(t)
        grain(ctx, x, y, T, T, st.main, 0.09, seed + TILE_ORDER.indexOf(t))
    }
    for (const t of ['front', 'back', 'left', 'right']) {
        const [x, y] = tileOrigin(t)
        if (st.length === 'short') {
            grain(ctx, x, y + 7, T, 6, skinColour, 0.09, seed + 3)
            ctx.fillStyle = rgb(shade(st.main, 0.8))
            ctx.fillRect(x, y + 6, T, 1)
        }
        // shoe
        ctx.fillStyle = rgb(st.shoe)
        ctx.fillRect(x, y + T - 3, T, 3)
        ctx.fillStyle = rgb(shade(st.shoe, 1.25))
        ctx.fillRect(x, y + T - 1, T, 1)
        // centre seam
        ctx.fillStyle = rgb(shade(st.main, 0.78))
        ctx.fillRect(x + 7, y, 1, st.length === 'short' ? 7 : T - 3)
    }
    const [bx, by] = tileOrigin('bottom')
    grain(ctx, bx, by, T, T, st.shoe, 0.08, seed + 21)
}

/** Draw one part into a fresh canvas. */
export function drawPart(slot, name, skinColour) {
    const { canvas, ctx } = makeCanvas(SKIN_TILE * PART_GRID.cols, SKIN_TILE * PART_GRID.rows)
    const sc = skinColour || COSMETICS.head.Bob.skinColour
    if (slot === 'head') drawHead(ctx, name)
    else if (slot === 'body') drawBody(ctx, name, sc)
    else drawLegs(ctx, name, sc)
    return canvas
}

/**
 * Optional real artwork: if `public/skins/<texture>.png` exists it replaces the
 * procedural canvas. Files are expected in the same 3x2 tile layout.
 */
export async function loadSkinOverrides() {
    const found = new Map()
    const keys = []
    for (const slot of SLOTS) {
        for (const name of Object.keys(COSMETICS[slot])) keys.push(COSMETICS[slot][name].texture)
    }
    await Promise.all(keys.map(key => new Promise(resolve => {
        const img = new Image()
        img.onload = () => { found.set(key, img); resolve() }
        img.onerror = () => resolve()
        img.src = `skins/${key}.png`
    })))
    return found
}

const cache = new Map()

/** Canvas for a part, honouring overrides. Cached per (slot,name,skinColour). */
export function partCanvas(slot, name, skinColour, overrides) {
    const entry = COSMETICS[slot]?.[name] || COSMETICS[slot][Object.keys(COSMETICS[slot])[0]]
    const key = `${slot}|${name}|${(skinColour || []).join(',')}`
    if (cache.has(key)) return cache.get(key)
    const override = overrides?.get(entry.texture)
    let canvas
    if (override) {
        const c = makeCanvas(SKIN_TILE * PART_GRID.cols, SKIN_TILE * PART_GRID.rows)
        c.ctx.drawImage(override, 0, 0, c.canvas.width, c.canvas.height)
        canvas = c.canvas
    } else {
        canvas = drawPart(slot, name, skinColour)
    }
    cache.set(key, canvas)
    return canvas
}

/** Small square preview of a single part, for the picker UI. */
export function partPreview(slot, name, skinColour, overrides, size = 40) {
    const src = partCanvas(slot, name, skinColour, overrides)
    const { canvas, ctx } = makeCanvas(size, size)
    const [sx, sy] = tileOrigin('front')
    ctx.drawImage(src, sx, sy, SKIN_TILE, SKIN_TILE, 0, 0, size, size)
    return canvas.toDataURL('image/png')
}

/** Full character preview (head over body over legs) for the picker. */
export function characterPreview(cosmetic, overrides, size = 96) {
    const { canvas, ctx } = makeCanvas(size, size)
    const sc = COSMETICS.head[cosmetic.head]?.skinColour
    const unit = size / 16
    const put = (slot, name, dx, dy, dw, dh) => {
        const src = partCanvas(slot, name, sc, overrides)
        const [sx, sy] = tileOrigin('front')
        ctx.drawImage(src, sx, sy, SKIN_TILE, SKIN_TILE, dx, dy, dw, dh)
    }
    put('head', cosmetic.head, 4 * unit, 1 * unit, 8 * unit, 8 * unit)
    put('body', cosmetic.body, 4 * unit, 9 * unit, 8 * unit, 4 * unit)
    put('legs', cosmetic.legs, 4 * unit, 13 * unit, 8 * unit, 3 * unit)
    return canvas.toDataURL('image/png')
}

export function clearSkinCache() { cache.clear() }

/** Sanitise a cosmetic coming from storage or the network. */
export function normaliseCosmetic(c) {
    const out = { ...DEFAULT_COSMETIC }
    if (!c || typeof c !== 'object') return out
    for (const slot of SLOTS) {
        if (typeof c[slot] === 'string' && COSMETICS[slot][c[slot]]) out[slot] = c[slot]
    }
    return out
}

/** Pack a cosmetic into the atlas indices the archived client used. */
export function cosmeticToIndices(c) {
    const n = normaliseCosmetic(c)
    return SLOTS.map(slot => ATLAS_INDEX[COSMETICS[slot][n[slot]].texture])
}
