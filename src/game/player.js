/**
 * Player controls and block interaction.
 *
 * Bindings follow the archived client (W/A/S/D, shift = Run, LMB = Break,
 * RMB or E = Place, MMB or Q = Pick, Space = Jump, Ctrl/C = Crouch.
 * Creative Classic supports flight; Survival adds health and fall damage.
 * Hotbar slots are 1-9 / scroll, and Tab opens the block inventory.
 */

import { BY_ID, ID, DEFAULT_HOTBAR } from './blocks.js'

const WALK = 5.6
const SPRINT = 8.8
const CROUCH = 2.4
const REPEAT_DELAY = 220
const REPEAT_RATE = 180
// noa's normal jump settings
const JUMP_FORCE = 12
const JUMP_IMPULSE = 10

export class Player {
    constructor(game) {
        this.game = game
        this.noa = game.noa
        this.store = game.store
        this.sound = game.sound

        this.hotbar = (this.store.hotbar && this.store.hotbar.length === 9)
            ? [...this.store.hotbar] : [...DEFAULT_HOTBAR]
        this.selected = this.store.selected || 0
        this.flying = false
        this._lastSpace = 0
        this.maxHealth = 100
        this.health = 100
        this._fallSpeed = 0
        this._wasGrounded = false
        this._lastDamageAt = 0
        this._healthRegenMs = 0
        this._dead = false
        this._respawnTimer = null
        this._holdTimer = null
        this._holdAction = null
        this._inWater = false

        this._bindInputs()
        this._bindTick()
    }

    get heldId() { return this.hotbar[this.selected] || 0 }

    get survivalActive() {
        return this.game.opts.playStyle === 'survival' && !this.game.minigames?.running
    }

    get flightAllowed() {
        return this.game.opts.playStyle !== 'survival' && !this.game.minigames?.running
    }

    setPlayStyle(style) {
        clearTimeout(this._respawnTimer)
        this._respawnTimer = null
        this._dead = false
        if (style === 'survival') {
            if (this.stopFlying()) this.game.ui.flashMessage('Flight is only available in Creative Classic')
            this.health = this.maxHealth
            this._fallSpeed = 0
        } else {
            this.health = this.maxHealth
        }
        if (this.game.ui.inGame) this.game.pauseForMenu(this.game.ui.isMenuOpen())
        this.game.ui.renderHealth(this.health, this.maxHealth)
        if (this.game.net?.connected) {
            this.game.net.send('playerLogIn', {
                name: this.game.opts.playerName || 'Player',
                cosmetic: this.game.opts.cosmetic,
                gamemode: style,
            })
        }
    }

    takeDamage(amount, reason = 'Damage') {
        if (!this.survivalActive || this._dead || !Number.isFinite(amount) || amount <= 0) return false
        const damage = Math.max(1, Math.ceil(amount))
        this.health = Math.max(0, this.health - damage)
        this._lastDamageAt = performance.now()
        this._healthRegenMs = 0
        this.game.ui.renderHealth(this.health, this.maxHealth)
        if (this.health <= 0) this._die()
        else this.game.ui.flashMessage(`${reason}: -${damage} health`)
        return true
    }

    heal(amount) {
        if (!this.survivalActive || this._dead || !Number.isFinite(amount) || amount <= 0) return false
        const before = this.health
        this.health = Math.min(this.maxHealth, this.health + amount)
        if (this.health !== before) this.game.ui.renderHealth(this.health, this.maxHealth)
        return this.health !== before
    }

    _die() {
        if (this._dead) return
        this._dead = true
        this._fallSpeed = 0
        this.game.ui.flashMessage('You died — respawning...')
        this.game.pauseForMenu(true)
        this._respawnTimer = setTimeout(() => {
            this._respawnTimer = null
            this.game.teleportPlayer(this.game.worldgen.findSpawn())
            this.health = this.maxHealth
            this._dead = false
            this._lastDamageAt = performance.now()
            this.game.ui.renderHealth(this.health, this.maxHealth)
            if (this.game.ui.inGame) this.game.pauseForMenu(this.game.ui.isMenuOpen())
        }, 1400)
    }

    _tickSurvival(dt, body) {
        if (!this.survivalActive || this._dead) {
            this._fallSpeed = 0
            this._wasGrounded = body.resting[1] < 0
            this._healthRegenMs = 0
            return
        }

        const grounded = body.resting[1] < 0
        if (!grounded && body.velocity[1] < 0) {
            this._fallSpeed = Math.max(this._fallSpeed, -body.velocity[1])
        } else if (grounded && !this._wasGrounded) {
            const impactSpeed = this._fallSpeed
            this._fallSpeed = 0
            if (impactSpeed > 14) this.takeDamage((impactSpeed - 12) * 3, 'Fall damage')
        }
        this._wasGrounded = grounded

        if (this.health < this.maxHealth && performance.now() - this._lastDamageAt > 10_000) {
            this._healthRegenMs += dt
            if (this._healthRegenMs >= 3000) {
                this._healthRegenMs -= 3000
                this.heal(1)
            }
        }
    }

    _bindInputs() {
        const noa = this.noa
        const inputs = noa.inputs

        // Hotbar slots
        for (let i = 1; i <= 9; i++) {
            const name = `slot${i}`
            inputs.bind(name, `Digit${i}`)
            inputs.down.on(name, () => this.select(i - 1))
        }

        inputs.bind('inventory', 'Tab', 'KeyI')
        inputs.down.on('inventory', () => this.game.ui.toggleInventory())

        inputs.bind('fly', 'KeyF')
        inputs.down.on('fly', () => this.toggleFly())
        inputs.down.on('jump', () => {
            const now = performance.now()
            if (now - this._lastSpace < 280) this.toggleFly()
            this._lastSpace = now
        })

        inputs.bind('debug', 'F3')
        inputs.down.on('debug', () => this.game.ui.toggleDebug())

        // Perspective cycling: first -> third -> second.
        inputs.bind('viewmode', 'F5')
        inputs.down.on('viewmode', () => this.game.cycleViewMode())

        // Restart the current minigame, otherwise a no-op hint.
        inputs.bind('restart', 'KeyR')
        inputs.down.on('restart', () => {
            if (this.game.minigames?.running) this.game.minigames.restart()
            else this.game.ui.flashMessage('Creative mode -- nothing to drop')
        })

        inputs.bind('chat', 'KeyT')
        inputs.down.on('chat', () => this.game.ui.openChat())

        inputs.bind('playerlist', 'KeyP')
        inputs.down.on('playerlist', () => this.game.ui.togglePlayerList())

        // Break / place with hold-to-repeat
        inputs.down.on('fire', () => this._startHold('break'))
        inputs.up.on('fire', () => this._endHold())
        inputs.down.on('alt-fire', () => this._startHold('place'))
        inputs.up.on('alt-fire', () => this._endHold())
        inputs.down.on('mid-fire', () => this.pickBlock())

    }

    _startHold(action) {
        if (this.game.ui.isMenuOpen()) return
        // Without pointer lock a press starts a look-drag; the click action is
        // resolved on release instead (see Game._wirePointerLock).
        if (this.game.dragLookActive) return
        this._holdAction = action
        this._doAction(action)
        clearTimeout(this._holdTimer)
        this._holdTimer = setTimeout(() => {
            this._holdTimer = setInterval(() => this._doAction(action), REPEAT_RATE)
        }, REPEAT_DELAY)
    }

    _endHold() {
        clearTimeout(this._holdTimer)
        clearInterval(this._holdTimer)
        this._holdTimer = null
        this._holdAction = null
    }

    _doAction(action) {
        if (this.game.ui.isMenuOpen()) return
        const tgt = this.noa.targetedBlock
        if (!tgt) return
        if (action === 'break') this.breakBlock(tgt)
        else this.placeBlock(tgt)
    }

    breakBlock(tgt) {
        const [x, y, z] = tgt.position
        const id = this.noa.world.getBlockID(x, y, z)
        const block = BY_ID[id]
        if (!block) return
        if (block.unbreakable) {
            this.game.ui.flashMessage('Bedrock cannot be broken')
            return
        }
        this.noa.setBlock(0, x, y, z)
        this.store.setBlock(x, y, z, 0)
        this.sound.break()
        this.game.avatar?.playSwing()
        this.game.net?.sendBlockChange([x, y, z], 0)
        this.game.ui.onWorldChanged()
    }

    placeBlock(tgt) {
        const [x, y, z] = tgt.adjacent
        const id = this.heldId
        if (!id) return
        const existing = this.noa.world.getBlockID(x, y, z)
        const exBlock = BY_ID[existing]
        if (existing !== 0 && !exBlock?.fluid && !exBlock?.plant) return

        // Don't place a solid block inside the player.
        const block = BY_ID[id]
        if (block && !block.plant && !block.fluid && this._intersectsPlayer(x, y, z)) return

        this.noa.setBlock(id, x, y, z)
        this.store.setBlock(x, y, z, id)
        this.sound.place()
        this.game.avatar?.playSwing()
        this.game.net?.sendBlockChange([x, y, z], id)
        this.game.ui.onWorldChanged()
    }

    _intersectsPlayer(x, y, z) {
        const p = this.noa.entities.getPosition(this.noa.playerEntity)
        const w = this.noa.entities.getPositionData(this.noa.playerEntity).width / 2
        const h = this.noa.entities.getPositionData(this.noa.playerEntity).height
        return (x + 1 > p[0] - w && x < p[0] + w &&
            y + 1 > p[1] && y < p[1] + h &&
            z + 1 > p[2] - w && z < p[2] + w)
    }

    pickBlock() {
        const tgt = this.noa.targetedBlock
        if (!tgt) return
        const id = this.noa.world.getBlockID(...tgt.position)
        if (!id || !BY_ID[id]) return
        const existing = this.hotbar.indexOf(id)
        if (existing >= 0) this.select(existing)
        else {
            this.hotbar[this.selected] = id
            this.select(this.selected)
        }
        this.game.ui.flashMessage(BY_ID[id].name)
    }

    select(i) {
        this.selected = ((i % 9) + 9) % 9
        this.game.ui.renderHotbar()
        this.game.net?.send('newSelectedInventorySlotI', { idx: this.selected })
        this.persist()
    }

    setSlot(i, blockId) {
        this.hotbar[i] = blockId
        this.game.ui.renderHotbar()
        this.persist()
    }

    stopFlying() {
        if (!this.flying) return false
        this.flying = false
        const body = this.noa.entities.getPhysics(this.noa.playerEntity).body
        body.gravityMultiplier = 2
        body.velocity[1] = 0
        this.game.ui.renderStatus()
        return true
    }

    toggleFly() {
        if (!this.flightAllowed) {
            this.game.ui.flashMessage(this.game.minigames?.running
                ? 'Flight is disabled in minigames'
                : 'Flight is only available in Creative Classic')
            return false
        }
        this.flying = !this.flying
        const body = this.noa.entities.getPhysics(this.noa.playerEntity).body
        body.gravityMultiplier = this.flying ? 0 : 2
        body.velocity[1] = 0
        this.game.ui.flashMessage(this.flying ? 'Flight enabled' : 'Flight disabled')
        this.game.ui.renderStatus()
        return true
    }

    persist() {
        const p = this.noa.entities.getPosition(this.noa.playerEntity)
        this.store.setPlayer([p[0], p[1], p[2]], this.hotbar, this.selected)
    }

    _bindTick() {
        const noa = this.noa
        const ents = noa.entities
        let saveTimer = 0

        noa.on('tick', (dt) => {
            const eid = noa.playerEntity
            const body = ents.getPhysics(eid).body
            const move = ents.getMovement(eid)
            const inputs = noa.inputs.state
            const pos = ents.getPosition(eid)
            this._tickSurvival(dt, body)

            // Scroll wheel cycles the hotbar.
            const scroll = noa.inputs.pointerState.scrolly
            if (scroll && !this.game.ui.isMenuOpen()) {
                this.select(this.selected + (scroll > 0 ? 1 : -1))
            }

            const crouching = !!inputs.crouch
            const sprinting = !!inputs.sprint && !crouching

            if (this.flying) {
                move.maxSpeed = sprinting ? 20 : 12
                move.moveForce = 90
                move.airMoveMult = 1
                move.jumpForce = 0
                move.jumpImpulse = 0
                let vy = 0
                if (inputs.jump) vy += 1
                if (crouching) vy -= 1
                body.velocity[1] = vy * (sprinting ? 14 : 8)
                body.gravityMultiplier = 0
                body._markActive()
            } else {
                move.maxSpeed = crouching ? CROUCH : sprinting ? SPRINT : WALK
                move.moveForce = 30
                move.airMoveMult = 0.5
                move.jumpForce = JUMP_FORCE
                move.jumpImpulse = JUMP_IMPULSE
                body.gravityMultiplier = 2
            }

            // Archived option: stop sprint momentum from carrying into jumps.
            if (this.game.opts.disableBunnyHopping && !this.flying && body.resting[1] === 0) {
                const vx = body.velocity[0], vz = body.velocity[2]
                const speed = Math.hypot(vx, vz)
                if (speed > WALK) {
                    const k = WALK / speed
                    body.velocity[0] = vx * k
                    body.velocity[2] = vz * k
                }
            }

            // Water: slow swim, buoyancy while holding jump.
            const headBlock = noa.world.getBlockID(
                Math.floor(pos[0]), Math.floor(pos[1] + 1.5), Math.floor(pos[2]))
            const inWater = headBlock === ID.water
            if (inWater !== this._inWater) {
                this._inWater = inWater
                this.game.ui.setUnderwater(inWater)
                if (inWater) this.sound.splash()
            }
            if (inWater && !this.flying) {
                move.maxSpeed = 4.2
                if (inputs.jump) body.velocity[1] = 4.5
            }

            // Footsteps
            if (!this.flying && !inWater && body.resting[1] < 0 && move.running) {
                this.sound.step()
            }

            // Periodic save of position/hotbar
            saveTimer += dt
            if (saveTimer > 5000) { saveTimer = 0; this.persist() }
        })
    }
}
