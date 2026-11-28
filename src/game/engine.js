/**
 * noa engine instantiation + scene dressing.
 *
 * Engine options follow the archived 2022 client: chunkSize 24, chunk add
 * distance [2,2] / remove [3,3], 1.8 x 0.6 player, 30 ticks/sec, AO on with
 * multipliers [0.93, 0.8, 0.5].
 */

import { Engine } from 'noa-engine'
import { Scene } from '@babylonjs/core/scene'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import { Texture } from '@babylonjs/core/Materials/Textures/texture'
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder'
import { Value3 } from './noise.js'
import { BINDINGS } from './settings.js'

export const SKY = [0.53, 0.72, 0.96]

export function createNoa(domElement, opts) {
    const bindings = {}
    for (const b of BINDINGS) {
        if (b.noaName === 'fire') { bindings.fire = 'Mouse1'; continue }
        if (b.noaName === 'alt-fire') { bindings['alt-fire'] = ['Mouse3', ...b.keys]; continue }
        if (b.noaName === 'mid-fire') { bindings['mid-fire'] = ['Mouse2', ...b.keys]; continue }
        bindings[b.noaName] = b.keys
    }

    const noa = new Engine({
        domElement,
        debug: false,
        silentBabylon: true,

        chunkSize: 24,
        chunkAddDistance: [opts.chunkHorizAddDist, opts.chunkVertAddDist],
        chunkRemoveDistance: [opts.chunkHorizAddDist + 1, opts.chunkVertAddDist + 1],
        worldGenWhilePaused: false,

        playerHeight: 1.8,
        playerWidth: 0.6,
        playerAutoStep: true,
        playerStart: opts.playerStart || [0.5, 40, 0.5],
        playerShadowComponent: false,

        tickRate: 30,
        blockTestDistance: 6,
        originRebaseDistance: 25,

        inverseY: opts.invertY,
        sensitivityX: opts.mouseSensitivity,
        sensitivityY: opts.mouseSensitivity,

        clearColor: SKY,
        ambientColor: [0.72, 0.72, 0.74],
        lightDiffuse: [0.62, 0.62, 0.6],
        lightSpecular: [0, 0, 0],
        lightVector: [0.45, -1, 0.3],
        useAO: true,
        AOmultipliers: [0.93, 0.8, 0.5],
        reverseAOmultiplier: 1.0,

        bindings,
        preventDefaults: true,
        allowContextMenu: false,
        // menus manage pointer lock themselves
        stickyPointerLock: false,
    })

    noa.camera.zoomDistance = 0

    // game-inputs listens on `window`, so typing in a menu's text field would
    // otherwise move the player and swallow the keystroke.
    noa.inputs.filterEvents = (ev) => {
        const t = ev.target
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return false
        return !noa._paused
    }

    return noa
}

/**
 * Turn gameplay input on/off. Called when a menu opens or closes, so held keys
 * don't stay stuck down and menu typing isn't preventDefault'ed.
 */
export function gateInputs(noa, enabled) {
    noa.inputs.disabled = !enabled
    noa.inputs.preventDefaults = enabled
    if (enabled) return
    for (const k in noa.inputs.state) noa.inputs.state[k] = false
    for (const k in noa.inputs._bindPressCount) noa.inputs._bindPressCount[k] = 0
    const ps = noa.inputs.pointerState
    ps.dx = ps.dy = ps.scrollx = ps.scrolly = ps.scrollz = 0
}

/** Blocky scrolling cloud sheet, in the spirit of the original sky. */
function makeClouds(noa) {
    const scene = noa.rendering.getScene()
    const size = 64
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')
    const img = ctx.createImageData(size, size)
    const n = new Value3('bloxd-clouds')
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            // tileable-ish by sampling a torus
            const a = (x / size) * Math.PI * 2
            const b = (y / size) * Math.PI * 2
            const v = n.noise(Math.cos(a) * 3 + 8, Math.sin(a) * 3 + Math.cos(b) * 3 + 8, Math.sin(b) * 3 + 8)
            const on = v > 0.56
            const i = (y * size + x) * 4
            img.data[i] = img.data[i + 1] = img.data[i + 2] = 255
            img.data[i + 3] = on ? 205 : 0
        }
    }
    ctx.putImageData(img, 0, 0)

    const tex = new Texture(canvas.toDataURL('image/png'), scene, true, false, Texture.NEAREST_SAMPLINGMODE)
    tex.hasAlpha = true
    tex.wrapU = Texture.WRAP_ADDRESSMODE
    tex.wrapV = Texture.WRAP_ADDRESSMODE
    tex.uScale = 5
    tex.vScale = 5

    const mat = noa.rendering.makeStandardMaterial('clouds')
    mat.diffuseTexture = tex
    mat.emissiveColor = new Color3(1, 1, 1)
    mat.backFaceCulling = false
    mat.useAlphaFromDiffuseTexture = true
    mat.freeze()

    const mesh = CreatePlane('cloudSheet', { size: 900 }, scene)
    mesh.rotation.x = Math.PI / 2
    mesh.material = mat
    mesh.isPickable = false
    noa.rendering.addMeshToScene(mesh)
    return { mesh, tex, mat }
}

/** Sky colour, distance fog and clouds. */
export function dressScene(noa, opts) {
    const scene = noa.rendering.getScene()
    const camera = noa.rendering.camera
    camera.fov = (opts.fov * Math.PI) / 180
    camera.maxZ = 1200

    scene.fogMode = Scene.FOGMODE_LINEAR
    scene.fogColor = new Color3(...SKY)

    // Created lazily so the option can be turned on later.
    let clouds = opts.renderClouds ? makeClouds(noa) : null
    let t = 0

    const updateFog = () => {
        const reach = noa.world._chunkSize * noa.world._chunkAddDistance[0]
        scene.fogStart = reach * 0.85
        scene.fogEnd = reach * 1.3
    }
    updateFog()

    noa.on('beforeRender', (dt) => {
        if (!clouds) return
        t += dt
        const pos = noa.entities.getPosition(noa.playerEntity)
        clouds.mesh.position.x = pos[0]
        clouds.mesh.position.z = pos[2]
        clouds.mesh.position.y = 104
        clouds.tex.uOffset = (t / 90000) % 1
        clouds.tex.vOffset = (t / 240000) % 1
    })

    return {
        scene,
        camera,
        updateFog,
        setClouds(on) {
            if (on && !clouds) clouds = makeClouds(noa)
            if (clouds) clouds.mesh.setEnabled(on)
        },
        setFov(deg) { camera.fov = (deg * Math.PI) / 180 },
    }
}
