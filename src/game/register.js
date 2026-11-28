/**
 * Registers every block with noa.
 *
 * Most faces use the shared texture atlases so the greedy mesher can merge a
 * whole chunk into one mesh. Plants (cross quads), water (translucent) and
 * light-emitting blocks get their own Babylon materials; those are tracked so
 * a texture-pack swap can re-point them at the new pack's PNGs.
 */

import { Texture } from '@babylonjs/core/Materials/Textures/texture'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import { Matrix } from '@babylonjs/core/Maths/math.vector'
import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder'

import { BLOCKS, facesOf } from './blocks.js'
import { ATLAS_LAYOUT } from './textures.js'

const nearest = (url, scene) =>
    new Texture(url, scene, true, false, Texture.NEAREST_SAMPLINGMODE)

/** Two crossed quads, used for flowers / grass / torches / ladders. */
function makeCrossMesh(scene, material) {
    const a = CreatePlane('plant_a', { size: 1, sideOrientation: Mesh.DOUBLESIDE }, scene)
    a.material = material
    a.rotation.y = Math.PI / 4
    a.bakeTransformIntoVertices(Matrix.Translation(0, 0.5, 0))
    const b = a.clone('plant_b')
    b.rotation.y = Math.PI / 2
    b.bakeCurrentTransformIntoVertices()
    const merged = Mesh.MergeMeshes([a, b], true, true)
    merged.material = material
    return merged
}

export class BlockRegistry {
    constructor(noa, pack, atlases) {
        this.noa = noa
        this.pack = pack
        this.atlases = atlases
        /** name -> { material, texture } for materials that need re-pointing */
        this.soloMaterials = new Map()
        this.plantMeshes = []
    }

    /** Material for a texture that lives outside the atlases. */
    _solo(texture, { light = 0, translucent = false, alpha = false, plant = false } = {}) {
        const key = `${texture}|${light}|${translucent}|${alpha}|${plant}`
        const existing = this.soloMaterials.get(key)
        if (existing) return existing.name

        const scene = this.noa.rendering.getScene()
        const name = `solo_${key}`
        const mat = this.noa.rendering.makeStandardMaterial(name)
        const tex = nearest(`packs/${this.pack}/${texture}.png`, scene)
        if (alpha || translucent || plant) tex.hasAlpha = true
        mat.diffuseTexture = tex
        mat.backFaceCulling = !plant && !translucent

        if (light > 0) mat.emissiveColor = new Color3(light, light, light)
        else if (plant) mat.emissiveColor = new Color3(0.25, 0.25, 0.25)

        if (translucent) {
            mat.alpha = 0.72
            mat.specularColor = new Color3(0.1, 0.1, 0.1)
        }

        // Hand the Babylon material to noa as a renderMaterial. Without this,
        // noa lazily registers the bare name and meshes the block with its
        // plain white default material.
        this.noa.registry.registerMaterial(name, { renderMaterial: mat })

        this.soloMaterials.set(key, { name, material: mat, texture })
        return name
    }

    /** Material name for one block face. */
    _faceMaterial(block, texture) {
        if (block.plant) return this._solo(texture, { light: block.light || 0, plant: true })
        if (block.translucent) return this._solo(texture, { translucent: true })
        if (block.light) return this._solo(texture, { light: block.light })

        // Atlased face.
        const strip = block.alpha ? this.atlases.alpha : this.atlases.opaque
        const index = strip.index.get(texture)
        const name = `${block.alpha ? 'a' : 'o'}_${texture}`
        this.noa.registry.registerMaterial(name, {
            textureURL: strip.url,
            atlasIndex: index,
            texHasAlpha: !!block.alpha,
        })
        return name
    }

    registerAll() {
        const reg = this.noa.registry
        const scene = this.noa.rendering.getScene()

        BLOCKS.forEach((block, i) => {
            const id = i + 1
            const faces = facesOf(block)   // [top, bottom, side, front]

            if (block.plant) {
                const matName = this._faceMaterial(block, faces[0])
                const mat = this.soloMaterials.get(
                    `${faces[0]}|${block.light || 0}|false|false|true`
                ).material
                const mesh = makeCrossMesh(scene, mat)
                this.plantMeshes.push(mesh)
                reg.registerBlock(id, {
                    blockMesh: mesh,
                    solid: false,
                    opaque: false,
                    fluid: false,
                })
                return
            }

            // noa's mesher indexes faces as [+x, -x, +y, -y, +z, -z]
            // (see terrainMesher: `materialDir // 0..5: x,-x, y,-y, z,-z`).
            const top = this._faceMaterial(block, faces[0])
            const bottom = this._faceMaterial(block, faces[1])
            const side = this._faceMaterial(block, faces[2])
            const front = this._faceMaterial(block, faces[3])
            const material = [side, side, top, bottom, front, side]

            reg.registerBlock(id, {
                material,
                solid: !block.fluid,
                opaque: !block.fluid && !block.alpha && !block.translucent,
                fluid: !!block.fluid,
                fluidDensity: block.key === 'lava' ? 2 : 1,
                viscosity: block.key === 'lava' ? 0.9 : 0.5,
            })
        })
    }

    /**
     * Re-register the atlased materials against the current strips.
     *
     * Materials already created keep their identity (noa caches matID ->
     * terrainID) and get their pixels updated in place by swapTerrainAtlases.
     * Anything not yet meshed will now be created from the new pack's atlas.
     */
    updateAtlasMaterials() {
        for (const block of BLOCKS) {
            if (block.plant || block.translucent || block.light) continue
            const strip = block.alpha ? this.atlases.alpha : this.atlases.opaque
            for (const texture of new Set(facesOf(block))) {
                this.noa.registry.registerMaterial(`${block.alpha ? 'a' : 'o'}_${texture}`, {
                    textureURL: strip.url,
                    atlasIndex: strip.index.get(texture),
                    texHasAlpha: !!block.alpha,
                })
            }
        }
    }

    /** Point every non-atlased material at the new pack's textures. */
    repointSoloMaterials(pack) {
        this.pack = pack
        const scene = this.noa.rendering.getScene()
        for (const entry of this.soloMaterials.values()) {
            const old = entry.material.diffuseTexture
            const hadAlpha = old?.hasAlpha
            const tex = nearest(`packs/${pack}/${entry.texture}.png`, scene)
            tex.hasAlpha = !!hadAlpha
            entry.material.diffuseTexture = tex
            old?.dispose()
        }
    }
}

export { ATLAS_LAYOUT }
