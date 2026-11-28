/**
 * Blocky player avatar: head / torso / two arms / two legs.
 *
 * Parts are textured from the recovered cosmetic table (skins.js). Arms reuse
 * the torso texture, which is how the archived three-slot system worked -- there
 * was no separate arm slot, sleeves came from the body texture.
 *
 * Proportions add up to noa's playerHeight of 1.8 and sit inside playerWidth 0.6.
 */

import { Texture } from '@babylonjs/core/Materials/Textures/texture'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import { Vector4 } from '@babylonjs/core/Maths/math.vector'
import { Matrix } from '@babylonjs/core/Maths/math.vector'
import { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder'

import { COSMETICS, PART_GRID, TILE_ORDER, partCanvas, normaliseCosmetic } from './skins.js'

/** CreateBox face order, from its normals array: +Z, -Z, +X, -X, +Y, -Y. */
const FACE_TILES = ['front', 'back', 'right', 'left', 'top', 'bottom']
/**
 * CreateBox winds the -Z / +X / -X faces starting from their TOP edge, while the
 * others start at the bottom, so those three need their v range swapped or the
 * tile lands upside down (hair under the chin).
 */
const FLIP_V = [false, true, true, true, false, false]

function faceUVs() {
    const { cols, rows } = PART_GRID
    return FACE_TILES.map((tile, face) => {
        const i = TILE_ORDER.indexOf(tile)
        const col = i % cols, row = Math.floor(i / cols)
        const u0 = col / cols, u1 = (col + 1) / cols
        // The skin texture is loaded with invertY = false, so v runs DOWN the
        // canvas: v0 is the tile's top edge, v1 its bottom edge. CreateBox gives
        // the face's bottom vertices `.w` and its top vertices `.y`.
        const v0 = row / rows, v1 = (row + 1) / rows
        return FLIP_V[face] ? new Vector4(u0, v1, u1, v0) : new Vector4(u0, v0, u1, v1)
    })
}

const DIMS = {
    head: { w: 0.5, h: 0.5, d: 0.5 },
    body: { w: 0.5, h: 0.6, d: 0.26 },
    arm: { w: 0.16, h: 0.56, d: 0.18 },
    leg: { w: 0.22, h: 0.7, d: 0.24 },
}
const LEG_TOP = 0.7
const BODY_TOP = 1.3
const SHOULDER = 1.26

export class Avatar {
    /**
     * @param {object} noa
     * @param {object} cosmetic  { head, body, legs }
     * @param {Map} overrides    optional real skin PNGs
     */
    constructor(noa, cosmetic, overrides) {
        this.noa = noa
        this.scene = noa.rendering.getScene()
        this.overrides = overrides
        this.cosmetic = normaliseCosmetic(cosmetic)
        this.materials = {}
        this.textures = {}
        this.walkPhase = 0
        this.swing = 0

        this.root = new TransformNode('avatar', this.scene)

        const mk = (name, slot, dim, pivotTop) => {
            const mesh = CreateBox(`av_${name}`, {
                width: dim.w, height: dim.h, depth: dim.d,
                faceUV: faceUVs(),
            }, this.scene)
            // Move geometry so the node origin is the limb's top (rotation pivot).
            if (pivotTop) mesh.bakeTransformIntoVertices(Matrix.Translation(0, -dim.h / 2, 0))
            mesh.material = this._material(slot)
            mesh.parent = this.root
            mesh.isPickable = false
            mesh.receiveShadows = false
            // noa replaces Babylon's mesh selection with its own octree, so a
            // plain scene mesh is never drawn. Registering as dynamic content
            // (isStatic=false) puts the part in the always-considered list.
            this.noa.rendering.addMeshToScene(mesh, false)
            return mesh
        }

        this.head = mk('head', 'head', DIMS.head, false)
        this.head.position.y = BODY_TOP + DIMS.head.h / 2

        this.body = mk('body', 'body', DIMS.body, false)
        this.body.position.y = LEG_TOP + DIMS.body.h / 2

        this.armL = mk('armL', 'body', DIMS.arm, true)
        this.armL.position.set(-(DIMS.body.w / 2 + DIMS.arm.w / 2 + 0.01), SHOULDER, 0)
        this.armR = mk('armR', 'body', DIMS.arm, true)
        this.armR.position.set(DIMS.body.w / 2 + DIMS.arm.w / 2 + 0.01, SHOULDER, 0)

        this.legL = mk('legL', 'legs', DIMS.leg, true)
        this.legL.position.set(-(DIMS.leg.w / 2 + 0.01), LEG_TOP, 0)
        this.legR = mk('legR', 'legs', DIMS.leg, true)
        this.legR.position.set(DIMS.leg.w / 2 + 0.01, LEG_TOP, 0)

        this.parts = [this.head, this.body, this.armL, this.armR, this.legL, this.legR]
        this.setEnabled(true)
    }

    _material(slot) {
        if (this.materials[slot]) return this.materials[slot]
        const name = COSMETICS[slot][this.cosmetic[slot]] ? this.cosmetic[slot] : Object.keys(COSMETICS[slot])[0]
        const skinColour = COSMETICS.head[this.cosmetic.head]?.skinColour
        const canvas = partCanvas(slot, name, skinColour, this.overrides)
        const tex = new Texture(canvas.toDataURL('image/png'), this.scene, true, false, Texture.NEAREST_SAMPLINGMODE)
        const mat = this.noa.rendering.makeStandardMaterial(`avatar_${slot}_${name}`)
        mat.diffuseTexture = tex
        mat.specularColor = new Color3(0, 0, 0)
        // A touch of emissive keeps avatars readable in shadowed spots.
        mat.emissiveColor = new Color3(0.18, 0.18, 0.18)
        this.materials[slot] = mat
        this.textures[slot] = tex
        return mat
    }

    /** Swap one slot (or the whole set) and rebuild only what changed. */
    setCosmetic(cosmetic) {
        const next = normaliseCosmetic(cosmetic)
        const changed = []
        for (const slot of ['head', 'body', 'legs']) {
            if (next[slot] !== this.cosmetic[slot]) changed.push(slot)
        }
        this.cosmetic = next
        if (!changed.length) return
        // Head skinColour feeds the body/legs textures too, so a head change
        // invalidates every part.
        const slots = changed.includes('head') ? ['head', 'body', 'legs'] : changed
        for (const slot of slots) {
            const oldMat = this.materials[slot]
            const oldTex = this.textures[slot]
            delete this.materials[slot]
            delete this.textures[slot]
            const mat = this._material(slot)
            for (const p of this.parts) {
                if (p.material === oldMat) p.material = mat
            }
            oldTex?.dispose()
            oldMat?.dispose()
        }
    }

    setEnabled(on) {
        this.root.setEnabled(on)
        for (const p of this.parts) p.setEnabled(on)
    }

    /**
     * @param {number[]} pos    feet position in noa's LOCAL (scene) space
     * @param {number} heading  radians, 0 = facing +Z
     * @param {number} pitch    head pitch, radians
     * @param {number} speed    horizontal speed, blocks/sec
     * @param {number} dt       ms
     */
    update(pos, heading, pitch, speed, dt) {
        this.root.position.set(pos[0], pos[1], pos[2])
        this.root.rotation.y = heading

        const moving = speed > 0.4
        this.walkPhase += dt * 0.011 * Math.min(speed, 9)
        const amp = moving ? Math.min(0.85, 0.16 * speed) : 0
        const s = Math.sin(this.walkPhase) * amp
        this.legL.rotation.x = s
        this.legR.rotation.x = -s
        this.armL.rotation.x = -s * 0.8
        this.armR.rotation.x = s * 0.8

        // Idle breathing / arm rest so a standing avatar isn't rigid.
        if (!moving) {
            const idle = Math.sin(performance.now() * 0.0016) * 0.04
            this.armL.rotation.x = idle
            this.armR.rotation.x = -idle
            this.armL.rotation.z = 0.04
            this.armR.rotation.z = -0.04
        } else {
            this.armL.rotation.z = 0
            this.armR.rotation.z = 0
        }

        // Attack / place swing overrides the right arm.
        if (this.swing > 0) {
            this.swing = Math.max(0, this.swing - dt / 260)
            const k = Math.sin((1 - this.swing) * Math.PI)
            this.armR.rotation.x = -1.9 * k
        }

        this.head.rotation.x = Math.max(-0.9, Math.min(0.9, pitch))
    }

    playSwing() { this.swing = 1 }

    dispose() {
        for (const p of this.parts) p.dispose()
        this.root.dispose()
        for (const slot of Object.keys(this.materials)) {
            this.textures[slot]?.dispose()
            this.materials[slot]?.dispose()
        }
        this.materials = {}
        this.textures = {}
    }
}
