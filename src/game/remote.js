/**
 * Remote players: an Avatar + floating nametag per connected peer.
 *
 * Positions arrive at ~15 Hz, so each avatar eases toward its last reported
 * position. noa rebases the world origin as you travel, so world coordinates are
 * converted to local space every frame before being handed to Babylon.
 */

import { Vector3, Matrix } from '@babylonjs/core/Maths/math.vector'
import { Avatar } from './avatar.js'
import { normaliseCosmetic } from './skins.js'

const LERP = 0.22

export class RemotePlayers {
    constructor(game, overlayEl) {
        this.game = game
        this.noa = game.noa
        this.overlay = overlayEl
        this.entries = new Map()
        this._tmp = [0, 0, 0]
        this._v = new Vector3()
    }

    get count() { return this.entries.size }

    upsert(p) {
        let e = this.entries.get(p.id)
        if (!e) {
            const avatar = new Avatar(this.noa, normaliseCosmetic(p.cosmetic), this.game.skinOverrides)
            const tag = document.createElement('div')
            tag.className = 'NameTag SmallTextBold'
            tag.textContent = p.name || 'Player'
            this.overlay?.appendChild(tag)
            e = {
                id: p.id, avatar, tag,
                pos: [...(p.pos || [0, 0, 0])],
                target: [...(p.pos || [0, 0, 0])],
                heading: p.heading || 0,
                pitch: p.pitch || 0,
                type: p.type,
                pose: p.pose,
                gamemode: p.gamemode,
                speed: 0,
                name: p.name || 'Player',
            }
            this.entries.set(p.id, e)
        }
        if (p.name && p.name !== e.name) {
            e.name = p.name
            e.tag.textContent = p.name
        }
        if (p.pos) e.target = [...p.pos]
        if (p.heading !== undefined) e.heading = p.heading
        if (p.pitch !== undefined) e.pitch = p.pitch
        if (p.type !== undefined) e.type = p.type
        if (p.pose !== undefined) e.pose = p.pose
        if (p.gamemode !== undefined) e.gamemode = p.gamemode
        if (p.cosmetic) e.avatar.setCosmetic(p.cosmetic)
        return e
    }

    remove(id) {
        const e = this.entries.get(id)
        if (!e) return
        e.avatar.dispose()
        e.tag.remove()
        this.entries.delete(id)
    }

    swing(id) { this.entries.get(id)?.avatar.playSwing() }

    clear() {
        for (const id of [...this.entries.keys()]) this.remove(id)
    }

    update(dt) {
        if (!this.entries.size) return
        const noa = this.noa
        const scene = noa.rendering.getScene()
        const engine = noa.rendering.engine
        const camera = scene.activeCamera
        const viewport = camera.viewport.toGlobal(engine.getRenderWidth(), engine.getRenderHeight())
        const transform = scene.getTransformMatrix()

        for (const e of this.entries.values()) {
            const before = [e.pos[0], e.pos[1], e.pos[2]]
            const gap = Math.hypot(e.target[0] - e.pos[0], e.target[1] - e.pos[1], e.target[2] - e.pos[2])
            if (gap > 8) {
                // Teleport / respawn / first update after a long gap: snap rather
                // than sliding an avatar across the whole map.
                for (let i = 0; i < 3; i++) e.pos[i] = e.target[i]
            } else {
                for (let i = 0; i < 3; i++) e.pos[i] += (e.target[i] - e.pos[i]) * LERP
            }
            const moved = Math.hypot(e.pos[0] - before[0], e.pos[2] - before[2])
            e.speed = dt > 0 ? (moved / dt) * 1000 : 0

            noa.globalToLocal(e.pos, null, this._tmp)
            e.avatar.update(this._tmp, e.heading, e.pitch, e.speed, dt)

            // Nametag above the head, hidden when off-screen or too far.
            const eyeLocal = [this._tmp[0], this._tmp[1] + 2.05, this._tmp[2]]
            this._v.set(eyeLocal[0], eyeLocal[1], eyeLocal[2])
            const proj = Vector3.Project(this._v, Matrix.Identity(), transform, viewport)
            const dist = Math.hypot(e.pos[0] - this.game.playerPos()[0], e.pos[2] - this.game.playerPos()[2])
            const visible = proj.z > 0 && proj.z < 1 && dist < 90 &&
                proj.x > -80 && proj.x < viewport.width + 80 && proj.y > -40 && proj.y < viewport.height + 40
            if (visible) {
                e.tag.style.display = 'block'
                e.tag.style.transform = `translate(-50%,-100%) translate(${proj.x}px,${proj.y}px)`
                e.tag.style.opacity = String(Math.max(0.35, 1 - dist / 110))
            } else {
                e.tag.style.display = 'none'
            }
        }
    }
}
