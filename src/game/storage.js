/**
 * World persistence.
 *
 * Terrain is fully deterministic from the seed, so we only need to persist the
 * seed plus the blocks the player changed. That keeps saves tiny and means a
 * texture-pack change (or a reload) never loses the world.
 */

const PREFIX = 'bloxd2022.world.'
const ACTIVE = 'bloxd2022.activeWorld'
const MAX_EDITS = 60000

export const WORLD_SLOTS = [
    { id: 'world1', name: 'World 1' },
    { id: 'world2', name: 'World 2' },
    { id: 'world3', name: 'World 3' },
]

export function activeWorldId() {
    try { return localStorage.getItem(ACTIVE) || 'world1' } catch { return 'world1' }
}

export function setActiveWorld(id) {
    try { localStorage.setItem(ACTIVE, id) } catch { /* ignore */ }
}

export class WorldStore {
    constructor(slotId) {
        this.slotId = slotId || activeWorldId()
        this.key = PREFIX + this.slotId
        this.edits = new Map()
        this.seed = null
        this.player = null
        this.hotbar = null
        this.selected = 0
        this._dirty = false
        this._timer = null
        this.load()
    }

    load() {
        let data = null
        try { data = JSON.parse(localStorage.getItem(this.key) || 'null') } catch { data = null }
        if (data && data.seed) {
            this.seed = String(data.seed)
            this.player = data.player || null
            this.hotbar = data.hotbar || null
            this.selected = data.selected || 0
            for (const [k, v] of data.edits || []) this.edits.set(k, v)
        } else {
            this.seed = `${this.slotId}-${Math.floor(Math.random() * 1e9).toString(36)}`
        }
        return this
    }

    /** Record a block change. id 0 means "removed". */
    setBlock(x, y, z, id) {
        if (this.edits.size >= MAX_EDITS && !this.edits.has(`${x},${y},${z}`)) return false
        this.edits.set(`${x},${y},${z}`, id)
        this._dirty = true
        this.scheduleSave()
        return true
    }

    setPlayer(pos, hotbar, selected) {
        this.player = pos
        this.hotbar = hotbar
        this.selected = selected
        this._dirty = true
        this.scheduleSave()
    }

    scheduleSave() {
        if (this._persistenceSuspended || this._timer) return
        this._timer = setTimeout(() => { this._timer = null; this.save() }, 1200)
    }

    /** Temporarily prevent a non-persistent mode from overwriting this save. */
    suspendPersistence(suspend = true) {
        this._persistenceSuspended = !!suspend
        if (!this._persistenceSuspended && this._dirty) this.save()
    }

    save() {
        if (!this._dirty || this._persistenceSuspended) return
        this._dirty = false
        try {
            localStorage.setItem(this.key, JSON.stringify({
                seed: this.seed,
                player: this.player,
                hotbar: this.hotbar,
                selected: this.selected,
                edits: [...this.edits.entries()],
                savedAt: Date.now(),
            }))
        } catch { /* over quota -- keep playing, just don't persist */ }
    }

    static summary(slotId) {
        try {
            const d = JSON.parse(localStorage.getItem(PREFIX + slotId) || 'null')
            if (!d || !d.seed) return null
            return { blocks: (d.edits || []).length, savedAt: d.savedAt || 0 }
        } catch { return null }
    }

    static reset(slotId) {
        try { localStorage.removeItem(PREFIX + slotId) } catch { /* ignore */ }
    }
}
