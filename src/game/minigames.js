/**
 * Minigame manager: builds an arena into a void world, then runs its rules.
 *
 * All arenas are original (see maps.js). Rules are deliberately simple and
 * readable: checkpoint progress, lap counting, void falls, goal portals and a
 * run timer. Multiplayer score sync is left to the server when connected.
 */

import { buildMap, GAME_LIST, BASE } from './maps.js'
import { ID } from './blocks.js'

export { GAME_LIST }

const dist2 = (a, b) => {
    const dx = a[0] - b[0], dz = a[2] - b[2]
    return dx * dx + dz * dz
}

export class Minigames {
    constructor(game) {
        this.game = game
        this.active = null
        this.state = null
    }

    get running() { return !!this.active }

    /** Load an arena and drop the player at its spawn. */
    start(mapId) {
        const map = buildMap(mapId)
        if (!map) return false
        const game = this.game

        this.active = map
        this.state = {
            mapId,
            startedAt: performance.now(),
            elapsed: 0,
            checkpoint: 0,
            lap: 0,
            score: 0,
            deaths: 0,
            finished: false,
            bestCheckpointPos: [...map.spawn],
        }

        game.enterVoidWorld(map.blocks)
        game.teleportPlayer(map.spawn)
        // Creative flight would trivialise parkour/race, so start grounded.
        if (game.player.flying) game.player.toggleFly()
        game.player.hotbar = this._hotbarFor(map)
        game.player.select(0)
        game.ui.renderHotbar()
        game.ui.showObjective(map.objective, map.name)
        game.ui.flashMessage(`${map.name} — go!`)
        return true
    }

    _hotbarFor(map) {
        const base = [ID.stonebrick, ID.planks_maple, ID.concrete_white, ID.glass,
            ID.glowstone, ID.concrete_red, ID.concrete_blue, ID.sand, ID.obsidian]
        if (map.kind === 'spleef') return [ID.stone, ...base.slice(1)]
        return base
    }

    /** Back to the infinite terrain world. */
    stop() {
        if (!this.active) return
        this.active = null
        this.state = null
        this.game.leaveVoidWorld()
        this.game.ui.hideObjective()
    }

    restart() {
        if (!this.active) return
        const id = this.active.id
        this.stop()
        this.start(id)
    }

    /** Player fell out of the arena. */
    _fell() {
        const map = this.active, st = this.state
        st.deaths++
        if (map.rules.fallReset) {
            const at = map.kind === 'parkour' || map.kind === 'race'
                ? st.bestCheckpointPos : map.spawn
            this.game.teleportPlayer(at)
            this.game.ui.flashMessage(map.kind === 'parkour' || map.kind === 'race'
                ? 'Back to last checkpoint' : 'Respawned')
        } else {
            // Spleef: a fall eliminates you; offer a restart.
            st.finished = true
            this.game.ui.flashMessage('You fell! Press R to restart')
            this.game.ui.showObjective('Eliminated — press R to restart', map.name)
        }
    }

    tick(dt, pos) {
        const map = this.active, st = this.state
        if (!map || !st) return

        if (!st.finished) {
            st.elapsed = performance.now() - st.startedAt
        }

        // Void fall. A finished Spleef player remains below the arena; don't
        // process the same elimination on every subsequent tick.
        if (!st.finished && pos[1] < (map.rules.voidY ?? BASE - 25)) {
            this._fell()
            return
        }
        if (st.finished) {
            this._pushHud()
            return
        }

        // Checkpoint courses (parkour, race).
        if (map.checkpoints?.length) {
            const next = map.checkpoints[st.checkpoint]
            if (next && dist2(pos, next.pos) < 6.25 && Math.abs(pos[1] - next.pos[1]) < 3.5) {
                st.checkpoint++
                st.bestCheckpointPos = [...next.pos]
                this.game.sound.click()
                if (st.checkpoint >= map.checkpoints.length) {
                    if (map.kind === 'race') {
                        st.lap++
                        st.checkpoint = 0
                        st.bestCheckpointPos = [...map.spawn]
                        if (st.lap >= (map.laps || 3)) this._finish()
                        else this.game.ui.flashMessage(`Lap ${st.lap} of ${map.laps}`)
                    }
                } else {
                    this.game.ui.flashMessage(next.label)
                }
            }
        }

        // Parkour finish pad.
        if (map.finish && dist2(pos, map.finish.pos) < map.finish.radius ** 2 &&
            Math.abs(pos[1] - map.finish.pos[1]) < 4) {
            this._finish()
        }

        // Bridge goals: entering the *far* portal scores.
        if (map.goals) {
            for (const g of map.goals) {
                const isOwn = (g.pos[2] < 0) === (map.spawn[2] < 0)
                if (isOwn) continue
                if (dist2(pos, g.pos) < g.radius ** 2 && Math.abs(pos[1] - g.pos[1]) < 3) {
                    st.score++
                    this.game.sound.click()
                    if (st.score >= (map.targetScore || 5)) this._finish()
                    else {
                        this.game.ui.flashMessage(`Goal! ${st.score} / ${map.targetScore}`)
                        this.game.teleportPlayer(map.spawn)
                    }
                    break
                }
            }
        }

        this._pushHud()
    }

    _finish() {
        const st = this.state, map = this.active
        if (st.finished) return
        st.finished = true
        const secs = (st.elapsed / 1000).toFixed(2)
        this.game.ui.flashMessage(`Finished in ${secs}s`)
        this.game.ui.showObjective(`Finished — ${secs}s · press R to run again`, map.name)
        this.game.sound.place()
    }

    _pushHud() {
        const map = this.active, st = this.state
        const bits = []
        if (map.rules.timer) bits.push(fmtTime(st.elapsed))
        if (map.checkpoints?.length) {
            if (map.kind === 'race') bits.push(`Lap ${Math.min(st.lap + 1, map.laps)}/${map.laps}`)
            bits.push(`Gate ${st.checkpoint}/${map.checkpoints.length}`)
        }
        if (map.goals) bits.push(`Goals ${st.score}/${map.targetScore}`)
        if (st.deaths) bits.push(`Falls ${st.deaths}`)
        this.game.ui.updateObjective(bits.join('  ·  '))
    }
}

function fmtTime(ms) {
    const t = Math.max(0, ms)
    const m = Math.floor(t / 60000)
    const s = Math.floor((t % 60000) / 1000)
    const cs = Math.floor((t % 1000) / 10)
    return `${m}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`
}
