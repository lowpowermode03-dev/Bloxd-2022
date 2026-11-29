import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

const MAX_EDITS = 25_000
const COORD = /^-?\d+,-?\d+,-?\d+$/

export class WorldPersistence {
    constructor(root, lobby) {
        this.root = root
        this.lobby = lobby
        this.file = join(root, `${createHash('sha256').update(lobby).digest('hex').slice(0, 24)}.json`)
        this.seed = `future-${createHash('sha256').update(`world:${lobby}`).digest('hex').slice(0, 16)}`
        this.edits = new Map()
        this._saveTimer = null
        this._saveChain = Promise.resolve()
    }

    async load() {
        await mkdir(this.root, { recursive: true })
        try {
            const data = JSON.parse(await readFile(this.file, 'utf8'))
            if (typeof data.seed === 'string' && data.seed.length <= 80) this.seed = data.seed
            for (const [key, value] of (Array.isArray(data.edits) ? data.edits : [])) {
                if (this.edits.size >= MAX_EDITS) break
                if (typeof key === 'string' && COORD.test(key) && Number.isInteger(value) && value >= 0 && value <= 183) {
                    this.edits.set(key, value)
                }
            }
        } catch (err) {
            if (err.code !== 'ENOENT' && !(err instanceof SyntaxError)) {
                console.error(`[world-store] failed loading ${this.lobby}:`, err.message)
            }
        }
        return this
    }

    setBlock(x, y, z, id) {
        const key = `${x},${y},${z}`
        if (!this.edits.has(key) && this.edits.size >= MAX_EDITS) return false
        this.edits.set(key, id)
        this.scheduleSave()
        return true
    }

    scheduleSave() {
        clearTimeout(this._saveTimer)
        this._saveTimer = setTimeout(() => {
            this._saveTimer = null
            this.save().catch(err => console.error(`[world-store] failed saving ${this.lobby}:`, err.message))
        }, 350)
        this._saveTimer.unref?.()
    }

    async save() {
        clearTimeout(this._saveTimer)
        this._saveTimer = null
        const snapshot = JSON.stringify({ version: 1, lobby: this.lobby, seed: this.seed, edits: [...this.edits] })
        const temp = `${this.file}.${process.pid}.tmp`
        this._saveChain = this._saveChain.then(async () => {
            await mkdir(this.root, { recursive: true })
            await writeFile(temp, snapshot, 'utf8')
            await rename(temp, this.file)
        })
        return this._saveChain
    }
}
