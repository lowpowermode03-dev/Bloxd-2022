/**
 * Copies the block textures this game uses out of a bloxdy/texture-packs
 * checkout into public/packs/<packId>/.
 *
 *   node scripts/fetch-textures.mjs [path-to-texture-packs]
 *
 * If no path is given the repo is cloned into .cache/texture-packs.
 * For every pack we write the full set of textures the block table needs:
 * the pack's own override when it has one, otherwise the `default` pack's
 * file. That keeps runtime loading trivial (no per-file fallback logic) and
 * keeps the checkout small -- ~200 tiny PNGs per pack instead of 2000+.
 *
 * Pack preview images are recycled from the repo's _json/<pack>.json
 * metaData.previewImage so the picker shows the real previews.
 */

import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { PACKS, neededTextures } from '../src/game/blocks.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(ROOT, 'public', 'packs')
const REPO = 'https://github.com/bloxdy/texture-packs.git'

function resolveSource() {
    const arg = process.argv[2]
    if (arg) {
        const p = path.resolve(arg)
        if (!fs.existsSync(path.join(p, 'default', 'textures'))) {
            throw new Error(`${p} does not look like a texture-packs checkout`)
        }
        return p
    }
    const cached = path.join(ROOT, '.cache', 'texture-packs')
    if (!fs.existsSync(path.join(cached, 'default', 'textures'))) {
        fs.mkdirSync(path.dirname(cached), { recursive: true })
        console.log('Cloning texture-packs ...')
        execFileSync('git', ['clone', '--depth', '1', REPO, cached], { stdio: 'inherit' })
    }
    return cached
}

const src = resolveSource()
const needed = neededTextures()
fs.mkdirSync(OUT, { recursive: true })

const manifest = { packs: [], textures: needed }
let totalFiles = 0
let totalBytes = 0

for (const pack of PACKS) {
    const packTexDir = path.join(src, pack.id, 'textures')
    const destDir = path.join(OUT, pack.id)
    fs.mkdirSync(destDir, { recursive: true })

    let overrides = 0
    for (const name of needed) {
        const own = path.join(packTexDir, `${name}.png`)
        const from = fs.existsSync(own) ? own : path.join(src, 'default', 'textures', `${name}.png`)
        if (!fs.existsSync(from)) throw new Error(`missing base texture: ${name}.png`)
        if (fs.existsSync(own)) overrides++
        const to = path.join(destDir, `${name}.png`)
        fs.copyFileSync(from, to)
        totalFiles++
        totalBytes += fs.statSync(to).size
    }

    // Recycle the pack's own preview image from the repo's JSON encoding.
    let hasPreview = false
    const jsonPath = path.join(src, '_json', `${pack.id}.json`)
    if (fs.existsSync(jsonPath)) {
        try {
            const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'))
            const uri = data?.metaData?.previewImage
            const m = /^data:image\/(png|jpeg|jpg);base64,(.+)$/.exec(uri || '')
            if (m) {
                const ext = m[1] === 'png' ? 'png' : 'jpg'
                fs.writeFileSync(path.join(destDir, `preview.${ext}`), Buffer.from(m[2], 'base64'))
                hasPreview = `preview.${ext}`
            }
        } catch (e) {
            console.warn(`  ! could not read preview for ${pack.id}: ${e.message}`)
        }
    }

    manifest.packs.push({ ...pack, overrides, preview: hasPreview })
    console.log(`${pack.id.padEnd(16)} ${needed.length} textures (${overrides} overridden)${hasPreview ? ' + preview' : ''}`)
}

fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
console.log(`\nWrote ${totalFiles} files, ${(totalBytes / 1024 / 1024).toFixed(2)} MB -> public/packs/`)
