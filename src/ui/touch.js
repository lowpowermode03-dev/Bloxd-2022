/**
 * Touch controls, built on nipplejs -- the same library the archived client
 * bundled (its `nipple collection_` DOM is visible in 814.90d5d28e.chunk.js).
 *
 * Layout:
 *   left half  - dynamic joystick, drives movement
 *   right half - drag to look
 *   buttons    - jump, break, place, creative flight, perspective, inventory
 *
 * The joystick writes straight into noa's input state so the existing movement
 * component handles it identically to keyboard input.
 */

import nipplejs from 'nipplejs'

export class TouchControls {
    constructor(game, opts) {
        this.game = game
        this.noa = game.noa
        this.opts = opts
        this.enabled = false
        this.manager = null
        this.moveVec = { x: 0, y: 0 }
        this._lookId = null
        this._lookLast = null
        this._held = { break: false, place: false }
        this._repeatTimer = null
        this._els = {}
    }

    /** Touch device detection matching the archived client's approach. */
    static isTouchDevice() {
        return ('ontouchstart' in window) ||
            (navigator.maxTouchPoints > 0) ||
            /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
    }

    shouldEnable() {
        if (this.opts.touchControls === 'on') return true
        if (this.opts.touchControls === 'off') return false
        return TouchControls.isTouchDevice()
    }

    enable() {
        if (this.enabled) return
        this.enabled = true
        document.body.classList.add('TouchMode')
        // The stick and look zone need real pointer events, so give up the lock.
        this.noa.container.setPointerLock(false)
        // noa zeroes look input outside pointer lock unless this multiplier is
        // raised -- the drag-look fallback does the same for mouse drags.
        this.noa.camera.sensitivityMultOutsidePointerlock = 1
        this._build()
    }

    disable() {
        if (!this.enabled) return
        this.enabled = false
        document.body.classList.remove('TouchMode')
        this._teardown()
        // Back to mouse play: re-lock unless a menu is up.
        this.noa.camera.sensitivityMultOutsidePointerlock = 0
        if (this.game.ui?.inGame && !this.game.ui.isMenuOpen()) {
            this.noa.container.setPointerLock(true)
        }
    }

    refresh() {
        if (this.shouldEnable()) this.enable()
        else this.disable()
    }

    _build() {
        const layer = document.getElementById('touchLayer')
        layer.classList.remove('hidden')
        this._els.layer = layer

        // Movement joystick: dynamic, appears wherever the left thumb lands.
        const moveZone = document.getElementById('touchMoveZone')
        this.manager = nipplejs.create({
            zone: moveZone,
            mode: 'dynamic',
            position: { left: '50%', top: '50%' },
            color: '#ffffff',
            size: 120,
            threshold: 0.12,
            fadeTime: 180,
            restOpacity: 0.45,
            multitouch: false,
        })
        // nipplejs 1.x hands the payload over as `evt.data` (0.9 passed it as a
        // second argument) -- accept both so either version drives the stick.
        this.manager.on('move', (evt, legacy) => {
            const data = evt?.data ?? legacy ?? {}
            const f = Math.min(1, data.force || 0)
            const a = data.angle?.radian ?? 0
            this.moveVec.x = Math.cos(a) * f
            this.moveVec.y = Math.sin(a) * f
            this._applyMove()
        })
        this.manager.on('end', () => {
            this.moveVec.x = this.moveVec.y = 0
            this._applyMove()
        })

        // Look zone: relative drag, scaled by the archived touchscreen sensitivity.
        const lookZone = document.getElementById('touchLookZone')
        this._onLookDown = (ev) => {
            if (this._lookId !== null) return
            this._lookId = ev.pointerId
            this._lookLast = { x: ev.clientX, y: ev.clientY }
            lookZone.setPointerCapture?.(ev.pointerId)
            ev.preventDefault()
        }
        this._onLookMove = (ev) => {
            if (ev.pointerId !== this._lookId || !this._lookLast) return
            const dx = ev.clientX - this._lookLast.x
            const dy = ev.clientY - this._lookLast.y
            this._lookLast = { x: ev.clientX, y: ev.clientY }
            // Touch look uses the archived touchscreen sensitivity, independent
            // of the mouse slider. noa converts pixels to radians with
            // `sensitivityX * 0.0066` degrees per pixel, so scale the delta to
            // land on the degrees-per-pixel we want for a thumb swipe.
            const degPerPx = 0.22 * ((this.opts.touchscreenSensitivity || 150) / 150)
            const perPx = 0.0066 * (this.noa.camera.sensitivityX || 10)
            const k = perPx > 0 ? degPerPx / perPx : 1
            const ps = this.noa.inputs.pointerState
            ps.dx += dx * k
            ps.dy += dy * k
            ev.preventDefault()
        }
        this._onLookUp = (ev) => {
            if (ev.pointerId !== this._lookId) return
            this._lookId = null
            this._lookLast = null
        }
        lookZone.addEventListener('pointerdown', this._onLookDown, { passive: false })
        lookZone.addEventListener('pointermove', this._onLookMove, { passive: false })
        lookZone.addEventListener('pointerup', this._onLookUp)
        lookZone.addEventListener('pointercancel', this._onLookUp)

        // Buttons
        this._bindHold('touchBreak', 'break')
        this._bindHold('touchPlace', 'place')
        this._bindTap('touchJump', () => { this.noa.inputs.state.jump = true },
            () => { this.noa.inputs.state.jump = false })
        this._bindTap('touchFly', () => this.game.player.toggleFly())
        this._bindTap('touchInventory', () => this.game.ui.toggleInventory())
        this._bindTap('touchView', () => this.game.cycleViewMode())
    }

    _bindHold(id, action) {
        const el = document.getElementById(id)
        if (!el) return
        const start = (ev) => {
            ev.preventDefault()
            el.classList.add('Pressed')
            this._held[action] = true
            this._doHeld(action)
            clearInterval(this._repeatTimer)
            this._repeatTimer = setInterval(() => {
                if (this._held.break) this._doHeld('break')
                else if (this._held.place) this._doHeld('place')
            }, 220)
        }
        const end = () => {
            el.classList.remove('Pressed')
            this._held[action] = false
            if (!this._held.break && !this._held.place) {
                clearInterval(this._repeatTimer)
                this._repeatTimer = null
            }
        }
        el.addEventListener('pointerdown', start, { passive: false })
        el.addEventListener('pointerup', end)
        el.addEventListener('pointercancel', end)
        el.addEventListener('pointerleave', end)
        this._els[id] = el
    }

    _doHeld(action) {
        if (this.game.ui.isMenuOpen()) return
        const tgt = this.noa.targetedBlock
        if (!tgt) return
        if (action === 'break') this.game.player.breakBlock(tgt)
        else this.game.player.placeBlock(tgt)
    }

    _bindTap(id, down, up) {
        const el = document.getElementById(id)
        if (!el) return
        el.addEventListener('pointerdown', (ev) => {
            ev.preventDefault()
            el.classList.add('Pressed')
            down?.()
        }, { passive: false })
        const end = () => { el.classList.remove('Pressed'); up?.() }
        el.addEventListener('pointerup', end)
        el.addEventListener('pointercancel', end)
        el.addEventListener('pointerleave', end)
        this._els[id] = el
    }

    /** Translate the joystick vector into noa's discrete movement bindings. */
    _applyMove() {
        const st = this.noa.inputs.state
        const { x, y } = this.moveVec
        const dead = 0.28
        st.forward = y > dead
        st.backward = y < -dead
        st.right = x > dead
        st.left = x < -dead
        // Push past 0.8 to sprint, like flicking the stick fully.
        st.sprint = Math.hypot(x, y) > 0.85
    }

    setSensitivity(v) { this.opts.touchscreenSensitivity = v }

    /** Called when a menu opens/closes so sticks don't stay stuck down. */
    setActive(on) {
        if (!this.enabled) return
        this._els.layer?.classList.toggle('hidden', !on)
        if (!on) {
            this.moveVec.x = this.moveVec.y = 0
            const st = this.noa.inputs.state
            st.forward = st.backward = st.left = st.right = st.sprint = st.jump = false
            this._held.break = this._held.place = false
            clearInterval(this._repeatTimer)
            this._repeatTimer = null
        }
    }

    _teardown() {
        this.manager?.destroy()
        this.manager = null
        clearInterval(this._repeatTimer)
        this._repeatTimer = null
        const lookZone = document.getElementById('touchLookZone')
        if (lookZone && this._onLookDown) {
            lookZone.removeEventListener('pointerdown', this._onLookDown)
            lookZone.removeEventListener('pointermove', this._onLookMove)
            lookZone.removeEventListener('pointerup', this._onLookUp)
            lookZone.removeEventListener('pointercancel', this._onLookUp)
        }
        document.getElementById('touchLayer')?.classList.add('hidden')
        // Button listeners are on persistent elements; drop them by cloning.
        for (const id of ['touchBreak', 'touchPlace', 'touchJump', 'touchFly', 'touchInventory', 'touchView']) {
            const el = document.getElementById(id)
            if (el) el.replaceWith(el.cloneNode(true))
        }
        this._els = {}
        const st = this.noa.inputs.state
        st.forward = st.backward = st.left = st.right = st.sprint = false
    }
}
