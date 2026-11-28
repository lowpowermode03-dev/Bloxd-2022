/**
 * Tiny procedural sound effects (no audio assets needed).
 * Break / place / step / splash, mixed at the archived default volume of 0.4.
 */

export class Sound {
    constructor(opts) {
        this.enabled = opts.soundOn
        this.volume = opts.volume
        this.ctx = null
        this._lastStep = 0
    }

    _ensure() {
        if (!this.enabled) return null
        if (!this.ctx) {
            const AC = window.AudioContext || window.webkitAudioContext
            if (!AC) return null
            this.ctx = new AC()
            this.master = this.ctx.createGain()
            this.master.gain.value = this.volume
            this.master.connect(this.ctx.destination)
        }
        if (this.ctx.state === 'suspended') this.ctx.resume()
        return this.ctx
    }

    setVolume(v) {
        this.volume = v
        if (this.master) this.master.gain.value = v
    }

    setEnabled(on) {
        this.enabled = on
        if (this.master) this.master.gain.value = on ? this.volume : 0
    }

    /** Short filtered noise burst -- a crunchy voxel thud. */
    _noise(dur, freq, q, gain, type = 'bandpass') {
        const ctx = this._ensure()
        if (!ctx) return
        const n = Math.floor(ctx.sampleRate * dur)
        const buf = ctx.createBuffer(1, n, ctx.sampleRate)
        const d = buf.getChannelData(0)
        for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n)
        const src = ctx.createBufferSource()
        src.buffer = buf
        const filt = ctx.createBiquadFilter()
        filt.type = type
        filt.frequency.value = freq
        filt.Q.value = q
        const g = ctx.createGain()
        g.gain.value = gain
        src.connect(filt); filt.connect(g); g.connect(this.master)
        src.start()
    }

    break() { this._noise(0.16, 900, 1.1, 0.5) }
    place() { this._noise(0.11, 480, 1.6, 0.45) }
    step() {
        const now = performance.now()
        if (now - this._lastStep < 320) return
        this._lastStep = now
        this._noise(0.07, 320, 0.9, 0.16)
    }
    splash() { this._noise(0.3, 1500, 0.6, 0.3, 'lowpass') }
    click() { this._noise(0.05, 1800, 2.5, 0.22) }
}
