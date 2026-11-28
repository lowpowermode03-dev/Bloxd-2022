/**
 * Seeded noise helpers.
 *
 * The 2022 client drove its terrain from seeded simplex octaves plus a
 * jittered-grid "point generator" for scattering trees / flower patches /
 * ore veins. These are compact implementations of the same ideas.
 */

/** FNV-1a string hash -> uint32 */
export function hashSeed(str) {
    let h = 0x811c9dc5
    const s = String(str)
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i)
        h = Math.imul(h, 0x01000193)
    }
    return h >>> 0
}

/** mulberry32 PRNG */
export function rng(seed) {
    let a = typeof seed === 'string' ? hashSeed(seed) : (seed >>> 0)
    return function () {
        a = (a + 0x6D2B79F5) >>> 0
        let t = a
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

const GRAD2 = [
    [1, 1], [-1, 1], [1, -1], [-1, -1],
    [1, 0], [-1, 0], [0, 1], [0, -1],
]

/** Classic 2D simplex noise, seeded. Output roughly -1..1. */
export class Simplex2 {
    constructor(seed) {
        const rand = rng(seed)
        const p = new Uint8Array(256)
        for (let i = 0; i < 256; i++) p[i] = i
        for (let i = 255; i > 0; i--) {
            const j = Math.floor(rand() * (i + 1))
            const t = p[i]; p[i] = p[j]; p[j] = t
        }
        this.perm = new Uint8Array(512)
        for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255]
    }

    noise(xin, yin) {
        const F2 = 0.5 * (Math.sqrt(3) - 1)
        const G2 = (3 - Math.sqrt(3)) / 6
        const s = (xin + yin) * F2
        const i = Math.floor(xin + s)
        const j = Math.floor(yin + s)
        const t = (i + j) * G2
        const x0 = xin - (i - t)
        const y0 = yin - (j - t)

        const i1 = x0 > y0 ? 1 : 0
        const j1 = x0 > y0 ? 0 : 1

        const x1 = x0 - i1 + G2
        const y1 = y0 - j1 + G2
        const x2 = x0 - 1 + 2 * G2
        const y2 = y0 - 1 + 2 * G2

        const ii = i & 255
        const jj = j & 255
        const perm = this.perm

        let n = 0
        const corner = (x, y, gi) => {
            let tt = 0.5 - x * x - y * y
            if (tt < 0) return 0
            tt *= tt
            const g = GRAD2[gi % 8]
            return tt * tt * (g[0] * x + g[1] * y)
        }
        n += corner(x0, y0, perm[ii + perm[jj]])
        n += corner(x1, y1, perm[ii + i1 + perm[jj + j1]])
        n += corner(x2, y2, perm[ii + 1 + perm[jj + 1]])
        return 70 * n
    }

    /** Sum of {amplitude, frequency} layers, matching the archived heightmaps. */
    octaves(x, z, layers) {
        let v = 0
        for (const l of layers) v += l.amplitude * this.noise(x * l.frequency, z * l.frequency)
        return v
    }
}

/** Seeded 3D value noise, used for caves. */
export class Value3 {
    constructor(seed) {
        const rand = rng(seed)
        this.p = new Uint8Array(512)
        const base = new Uint8Array(256)
        for (let i = 0; i < 256; i++) base[i] = i
        for (let i = 255; i > 0; i--) {
            const j = Math.floor(rand() * (i + 1))
            const t = base[i]; base[i] = base[j]; base[j] = t
        }
        for (let i = 0; i < 512; i++) this.p[i] = base[i & 255]
    }

    _lat(x, y, z) {
        const p = this.p
        return p[(p[(p[x & 255] + y) & 255] + z) & 255] / 255
    }

    noise(x, y, z) {
        const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z)
        const xf = x - xi, yf = y - yi, zf = z - zi
        const u = xf * xf * (3 - 2 * xf)
        const v = yf * yf * (3 - 2 * yf)
        const w = zf * zf * (3 - 2 * zf)
        const lerp = (a, b, t) => a + (b - a) * t
        const c000 = this._lat(xi, yi, zi), c100 = this._lat(xi + 1, yi, zi)
        const c010 = this._lat(xi, yi + 1, zi), c110 = this._lat(xi + 1, yi + 1, zi)
        const c001 = this._lat(xi, yi, zi + 1), c101 = this._lat(xi + 1, yi, zi + 1)
        const c011 = this._lat(xi, yi + 1, zi + 1), c111 = this._lat(xi + 1, yi + 1, zi + 1)
        return lerp(
            lerp(lerp(c000, c100, u), lerp(c010, c110, u), v),
            lerp(lerp(c001, c101, u), lerp(c011, c111, u), v),
            w,
        )
    }
}

/**
 * Jittered-grid scatter. One candidate point per cell, offset deterministically
 * inside the cell. `isPoint` is true only at the chosen coordinates, and
 * `closestPoint` searches the 3x3 neighbourhood -- same contract the archived
 * point generator exposed.
 */
export class PointGrid {
    constructor(cellSize, seed) {
        this.cell = Math.max(2, Math.floor(cellSize))
        this.seed = hashSeed(seed)
    }

    _cellPoint(cx, cz) {
        // cheap deterministic hash of the cell
        let h = this.seed
        h = Math.imul(h ^ (cx | 0), 0x27d4eb2d)
        h = Math.imul(h ^ (cz | 0), 0x165667b1)
        h ^= h >>> 15
        const rx = ((h >>> 0) % 10000) / 10000
        const rz = (((h >>> 8) >>> 0) % 10000) / 10000
        return [
            cx * this.cell + Math.floor(rx * this.cell),
            cz * this.cell + Math.floor(rz * this.cell),
        ]
    }

    isPoint(x, z) {
        const cx = Math.floor(x / this.cell)
        const cz = Math.floor(z / this.cell)
        const p = this._cellPoint(cx, cz)
        return p[0] === x && p[1] === z
    }

    closestPoint(x, z) {
        const cx = Math.floor(x / this.cell)
        const cz = Math.floor(z / this.cell)
        let best = [x, z]
        let bestD = Infinity
        for (let i = cx - 1; i <= cx + 1; i++) {
            for (let j = cz - 1; j <= cz + 1; j++) {
                const p = this._cellPoint(i, j)
                const dx = p[0] - x, dz = p[1] - z
                const d = dx * dx + dz * dz
                if (d < bestD) { bestD = d; best = p }
            }
        }
        return best
    }
}
