/**
 * Camera perspectives.
 *
 *   first  - eye view, own avatar hidden (noa's default, zoomDistance 0)
 *   third  - over the shoulder, camera behind the player
 *   second - camera in FRONT of the player, looking back at their face
 *
 * noa positions the rig as: holder at the eye position, rotated by pitch/heading,
 * with the Babylon camera pushed back along local Z by `currentZoom`. For second
 * person we push it forward instead and yaw the camera 180 degrees, applied in
 * scene.onBeforeRenderObservable so it lands after noa's own camera update but
 * before the frame is drawn.
 */

import { saveOptions } from './settings.js'

export const VIEW_MODES = ['first', 'third', 'second']
export const VIEW_LABELS = { first: 'First Person', third: 'Third Person', second: 'Second Person' }

const DISTANCE = { first: 0, third: 4.2, second: 3.6 }

export class ViewMode {
    constructor(noa, opts, getAvatar, onChange) {
        this.noa = noa
        this.opts = opts
        this.getAvatar = getAvatar
        this.onChange = onChange
        this.mode = VIEW_MODES.includes(opts.viewMode) ? opts.viewMode : 'first'
        this._secondDist = DISTANCE.second

        const scene = noa.rendering.getScene()
        this.camera = noa.rendering.camera

        this._observer = scene.onBeforeRenderObservable.add(() => this._apply())
        this.apply()
    }

    /** Cycle first -> third -> second -> first. */
    cycle() {
        const i = VIEW_MODES.indexOf(this.mode)
        this.set(VIEW_MODES[(i + 1) % VIEW_MODES.length])
        return this.mode
    }

    set(mode) {
        if (!VIEW_MODES.includes(mode)) return
        this.mode = mode
        this.opts.viewMode = mode
        saveOptions()          // F5 and the settings chips both persist
        this.apply()
        this.onChange?.(mode)
    }

    apply() {
        const noa = this.noa
        noa.camera.zoomDistance = DISTANCE[this.mode]
        // Snap rather than glide when switching, so the change is immediate.
        noa.camera.currentZoom = DISTANCE[this.mode]
        const avatar = this.getAvatar?.()
        if (avatar) avatar.setEnabled(this.mode !== 'first')
        if (this.mode !== 'second') {
            this.camera.rotation.y = 0
            this.camera.position.z = -noa.camera.currentZoom
        }
    }

    /**
     * March forward from the eye to find how far the second-person camera can
     * sit before it clips into terrain. noa's own sweep only handles behind.
     */
    _frontClearance(want) {
        const noa = this.noa
        const eye = noa.camera.getTargetPosition()
        const dir = noa.camera.getDirection()
        const step = 0.2
        for (let d = step; d <= want; d += step) {
            const x = Math.floor(eye[0] + dir[0] * d)
            const y = Math.floor(eye[1] + dir[1] * d)
            const z = Math.floor(eye[2] + dir[2] * d)
            const id = noa.world.getBlockID(x, y, z)
            if (id && noa.registry.getBlockSolidity(id)) return Math.max(0.4, d - 0.35)
        }
        return want
    }

    _apply() {
        const noa = this.noa
        const avatar = this.getAvatar?.()
        if (avatar) {
            const want = this.mode !== 'first'
            if (avatar.root.isEnabled() !== want) avatar.setEnabled(want)
        }
        if (this.mode !== 'second') {
            // Keep the camera honest if something else nudged it.
            if (this.camera.rotation.y !== 0) this.camera.rotation.y = 0
            return
        }
        const want = DISTANCE.second
        this._secondDist = this._frontClearance(want)
        noa.camera.currentZoom = this._secondDist
        this.camera.position.z = this._secondDist
        this.camera.rotation.y = Math.PI
    }

    dispose() {
        const scene = this.noa.rendering.getScene()
        if (this._observer) scene.onBeforeRenderObservable.remove(this._observer)
    }
}
