/**
 * Block + texture-pack definitions.
 *
 * Texture names are the ones used by github.com/bloxdy/texture-packs, so any
 * pack in that repo can override any block face just by shipping the same
 * filename. `scripts/fetch-textures.mjs` reads this file to know which PNGs
 * to copy, and falls back to the `default` pack for anything a pack omits.
 *
 * This module is plain data (no engine imports) so Node can import it too.
 */

/** Selectable texture packs. `default` is the default. */
export const PACKS = [
    { id: 'default', name: 'Default', author: 'Bloxd' },
    { id: 'default2', name: 'Default 2 (early access)', author: 'Harry' },
    { id: 'simpleBetter', name: 'Simple Better', author: 'L16_F51620' },
    { id: 'tinyBits', name: 'Tiny Bits', author: 'L16_F51620' },
    { id: 'h4des', name: 'H4des', author: 'zero.red.eyes' },
    { id: 'jamBloxds', name: 'JamBloxds', author: 'januaryboy' },
    { id: 'jamBloxds16x16', name: 'January 16x16', author: 'januaryboy' },
    { id: 'bareBloxBones', name: 'Bare blox bones', author: 'a_i_x32' },
]

export const DEFAULT_PACK = 'default'

/** Inventory tabs, in display order. */
export const CATEGORIES = [
    'Natural', 'Stone', 'Wood', 'Ores', 'Building', 'Colour', 'Decoration', 'Plants',
]

/**
 * Block table. Array order defines the voxel IDs (index + 1).
 *
 * tex:  string           -> same texture on all six faces
 *       {top,bottom,side} -> three-face block
 *       {top,bottom,side,front} -> front face used on -z
 * plant: true  -> crossed-quad decoration, non-solid
 * fluid: true  -> swim-through, translucent
 * alpha: true  -> texture has cut-out pixels (leaves, glass, ...)
 * light: 0..1  -> emissive amount
 */
export const BLOCKS = [
    // ---- Natural -------------------------------------------------------
    { key: 'grass', name: 'Grass Block', cat: 'Natural', tex: { top: 'grass_top', bottom: 'dirt', side: 'grass_block_side' } },
    { key: 'dirt', name: 'Dirt', cat: 'Natural', tex: 'dirt' },
    { key: 'coarse_dirt', name: 'Coarse Dirt', cat: 'Natural', tex: 'coarse_dirt' },
    { key: 'rocky_dirt', name: 'Rocky Dirt', cat: 'Natural', tex: 'rocky_dirt' },
    { key: 'podzol', name: 'Podzol', cat: 'Natural', tex: { top: 'podzol_top', bottom: 'dirt', side: 'podzol_top' } },
    { key: 'jungle_grass', name: 'Jungle Grass Block', cat: 'Natural', tex: { top: 'jungle_grass_block', bottom: 'dirt', side: 'jungle_grass_block_side' } },
    { key: 'pine_grass', name: 'Pine Grass Block', cat: 'Natural', tex: { top: 'pine_grass_block', bottom: 'dirt', side: 'pine_grass_block_side' } },
    { key: 'sand', name: 'Sand', cat: 'Natural', tex: 'sand' },
    { key: 'red_sand', name: 'Red Sand', cat: 'Natural', tex: 'red_sand' },
    { key: 'gravel', name: 'Gravel', cat: 'Natural', tex: 'gravel' },
    { key: 'clay', name: 'Clay', cat: 'Natural', tex: 'clay' },
    { key: 'snow', name: 'Snow', cat: 'Natural', tex: 'snow' },
    { key: 'packed_snow', name: 'Packed Snow', cat: 'Natural', tex: 'packed_snow' },
    { key: 'ice', name: 'Ice', cat: 'Natural', tex: 'ice' },
    { key: 'ice_brick', name: 'Ice Bricks', cat: 'Natural', tex: 'ice_brick' },
    { key: 'water', name: 'Water', cat: 'Natural', tex: 'water', fluid: true, translucent: true },
    { key: 'lava', name: 'Lava', cat: 'Natural', tex: 'lava0', fluid: true, light: 0.85 },
    { key: 'bedrock', name: 'Bedrock', cat: 'Natural', tex: 'bedrock', unbreakable: true },
    { key: 'obsidian', name: 'Obsidian', cat: 'Natural', tex: 'obsidian' },
    { key: 'glowstone', name: 'Glowstone', cat: 'Natural', tex: 'glowstone', light: 0.9 },
    { key: 'sponge', name: 'Sponge', cat: 'Natural', tex: 'sponge' },
    { key: 'netherrack', name: 'Netherrack', cat: 'Natural', tex: 'netherrack' },
    { key: 'end_stone', name: 'End Stone', cat: 'Natural', tex: 'end_stone' },

    // ---- Stone ---------------------------------------------------------
    { key: 'stone', name: 'Stone', cat: 'Stone', tex: 'stone' },
    { key: 'messy_stone', name: 'Messy Stone', cat: 'Stone', tex: 'messy_stone' },
    { key: 'carved_messy_stone', name: 'Carved Messy Stone', cat: 'Stone', tex: 'carved_messy_stone' },
    { key: 'compressed_messy_stone', name: 'Compressed Messy Stone', cat: 'Stone', tex: 'compressed_messy_stone' },
    { key: 'smooth_stone', name: 'Smooth Stone', cat: 'Stone', tex: 'smooth_stone' },
    { key: 'stonebrick', name: 'Stone Bricks', cat: 'Stone', tex: 'stonebrick' },
    { key: 'stonebrick_mossy', name: 'Mossy Stone Bricks', cat: 'Stone', tex: 'stonebrick_mossy' },
    { key: 'stonebrick_cracked', name: 'Cracked Stone Bricks', cat: 'Stone', tex: 'stonebrick_cracked' },
    { key: 'stonebrick_carved', name: 'Carved Stone Bricks', cat: 'Stone', tex: 'stonebrick_carved' },
    { key: 'mossy_cobblestone', name: 'Mossy Cobblestone', cat: 'Stone', tex: 'mossy_cobblestone' },
    { key: 'andesite', name: 'Andesite', cat: 'Stone', tex: 'stone_andesite' },
    { key: 'andesite_smooth', name: 'Polished Andesite', cat: 'Stone', tex: 'stone_andesite_smooth' },
    { key: 'diorite', name: 'Diorite', cat: 'Stone', tex: 'stone_diorite' },
    { key: 'diorite_smooth', name: 'Polished Diorite', cat: 'Stone', tex: 'stone_diorite_smooth' },
    { key: 'granite', name: 'Granite', cat: 'Stone', tex: 'stone_granite' },
    { key: 'granite_smooth', name: 'Polished Granite', cat: 'Stone', tex: 'stone_granite_smooth' },
    { key: 'green_stone', name: 'Green Stone', cat: 'Stone', tex: 'green_stone' },

    // ---- Wood ----------------------------------------------------------
    ...['maple', 'pine', 'cedar', 'cherry', 'elm', 'aspen', 'palm', 'jungle', 'mango', 'pear', 'plum', 'spectral'].flatMap(w => {
        const label = w[0].toUpperCase() + w.slice(1)
        return [
            { key: `log_${w}`, name: `${label} Log`, cat: 'Wood', tex: `log_${w}` },
            { key: `planks_${w}`, name: `${label} Planks`, cat: 'Wood', tex: `planks_${w}` },
            { key: `leaves_${w}`, name: `${label} Leaves`, cat: 'Wood', tex: `leaves_${w}`, alpha: true },
        ]
    }),

    // ---- Ores + mineral blocks ----------------------------------------
    { key: 'coal_ore', name: 'Coal Ore', cat: 'Ores', tex: 'coal_ore' },
    { key: 'iron_ore', name: 'Iron Ore', cat: 'Ores', tex: 'iron_ore' },
    { key: 'gold_ore', name: 'Gold Ore', cat: 'Ores', tex: 'gold_ore' },
    { key: 'diamond_ore', name: 'Diamond Ore', cat: 'Ores', tex: 'diamond_ore' },
    { key: 'emerald_ore', name: 'Emerald Ore', cat: 'Ores', tex: 'emerald_ore' },
    { key: 'lapis_ore', name: 'Lapis Ore', cat: 'Ores', tex: 'lapis_ore' },
    { key: 'moonstone_ore', name: 'Moonstone Ore', cat: 'Ores', tex: 'moonstone_ore' },
    { key: 'coal_block', name: 'Block of Coal', cat: 'Ores', tex: 'coal_block' },
    { key: 'iron_block', name: 'Block of Iron', cat: 'Ores', tex: 'iron_block' },
    { key: 'gold_block', name: 'Block of Gold', cat: 'Ores', tex: 'gold_block' },
    { key: 'diamond_block', name: 'Block of Diamond', cat: 'Ores', tex: 'diamond_block' },
    { key: 'emerald_block', name: 'Block of Emerald', cat: 'Ores', tex: 'emerald_block' },
    { key: 'lapis_block', name: 'Block of Lapis', cat: 'Ores', tex: 'lapis_block' },
    { key: 'moonstone_block', name: 'Block of Moonstone', cat: 'Ores', tex: 'moonstone_block' },

    // ---- Building ------------------------------------------------------
    { key: 'brick', name: 'Bricks', cat: 'Building', tex: 'brick' },
    { key: 'andesite_brick', name: 'Andesite Bricks', cat: 'Building', tex: 'andesite_brick' },
    { key: 'granite_brick', name: 'Granite Bricks', cat: 'Building', tex: 'granite_brick' },
    { key: 'green_bricks', name: 'Green Bricks', cat: 'Building', tex: 'green_bricks' },
    { key: 'dark_green_bricks', name: 'Dark Green Bricks', cat: 'Building', tex: 'dark_green_bricks' },
    { key: 'nether_brick', name: 'Nether Bricks', cat: 'Building', tex: 'nether_brick' },
    { key: 'sandstone', name: 'Sandstone', cat: 'Building', tex: { top: 'sandstone_top', bottom: 'sandstone_top', side: 'sandstone_normal' } },
    { key: 'sandstone_brick', name: 'Sandstone Bricks', cat: 'Building', tex: 'sandstone_brick' },
    { key: 'cut_sandstone', name: 'Cut Sandstone', cat: 'Building', tex: 'cut_sandstone' },
    { key: 'chiseled_sandstone', name: 'Chiseled Sandstone', cat: 'Building', tex: 'chiseled_sandstone' },
    { key: 'red_sandstone', name: 'Red Sandstone', cat: 'Building', tex: { top: 'red_sandstone_top', bottom: 'red_sandstone_top', side: 'red_sandstone' } },
    { key: 'red_sandstone_brick', name: 'Red Sandstone Bricks', cat: 'Building', tex: 'red_sandstone_brick' },
    { key: 'quartz', name: 'Quartz Block', cat: 'Building', tex: 'quartz_block_side' },
    { key: 'quartz_chiseled', name: 'Chiseled Quartz', cat: 'Building', tex: 'quartz_block_chiseled' },
    { key: 'hardened_clay', name: 'Hardened Clay', cat: 'Building', tex: 'hardened_clay' },
    { key: 'glass', name: 'Glass', cat: 'Building', tex: 'glass', alpha: true },

    // ---- Colour (wool / concrete / stained glass) ----------------------
    ...['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray',
        'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'].flatMap(c => {
        const label = c.split('_').map(s => s[0].toUpperCase() + s.slice(1)).join(' ')
        const wool = c === 'light_gray' ? 'wool_colored_light_grey' : `wool_colored_${c}`
        const glass = c === 'light_gray' ? 'glass_light_gray' : `glass_${c}`
        return [
            { key: `wool_${c}`, name: `${label} Wool`, cat: 'Colour', tex: wool },
            { key: `concrete_${c}`, name: `${label} Concrete`, cat: 'Colour', tex: `${c}_concrete` },
            { key: `glass_${c}`, name: `${label} Stained Glass`, cat: 'Colour', tex: glass, alpha: true },
        ]
    }),

    // ---- Decoration ----------------------------------------------------
    { key: 'bookshelf', name: 'Bookshelf', cat: 'Decoration', tex: { top: 'planks_maple', bottom: 'planks_maple', side: 'bookshelf' } },
    { key: 'crafting_table', name: 'Crafting Table', cat: 'Decoration', tex: { top: 'crafting_table_top', bottom: 'planks_maple', side: 'crafting_table_side' } },
    { key: 'furnace', name: 'Furnace', cat: 'Decoration', tex: { top: 'furnace_top', bottom: 'furnace_top', side: 'furnace_side', front: 'furnace_front' } },
    { key: 'chest', name: 'Chest', cat: 'Decoration', tex: { top: 'chest_top', bottom: 'chest_top', side: 'chest_side', front: 'chest_front' } },
    { key: 'hay', name: 'Hay Bale', cat: 'Decoration', tex: { top: 'hay_block_top', bottom: 'hay_block_top', side: 'hay_block_side' } },
    { key: 'melon', name: 'Melon', cat: 'Decoration', tex: { top: 'melon_top', bottom: 'melon_top', side: 'melon_side' } },
    { key: 'pumpkin', name: 'Pumpkin', cat: 'Decoration', tex: { top: 'pumpkin_top', bottom: 'pumpkin_top', side: 'pumpkin_side' } },
    { key: 'carved_pumpkin', name: 'Carved Pumpkin', cat: 'Decoration', tex: { top: 'pumpkin_top', bottom: 'pumpkin_top', side: 'pumpkin_side', front: 'carved_pumpkin' }, light: 0.35 },
    { key: 'cactus', name: 'Cactus', cat: 'Decoration', tex: { top: 'cactus_top', bottom: 'cactus_top', side: 'cactus_side' } },
    { key: 'explosive', name: 'Moonstone Explosive', cat: 'Decoration', tex: { top: 'moonstone_explosive_top', bottom: 'moonstone_explosive_top', side: 'moonstone_explosive_side' } },
    { key: 'redstone_lamp', name: 'Redstone Lamp', cat: 'Decoration', tex: 'redstone_lamp_on', light: 0.8 },
    { key: 'torch', name: 'Torch', cat: 'Decoration', tex: 'torch', plant: true, light: 0.9 },
    { key: 'ladder', name: 'Maple Ladder', cat: 'Decoration', tex: 'ladder_maple', plant: true },

    // ---- Plants --------------------------------------------------------
    { key: 'tall_grass', name: 'Tall Grass', cat: 'Plants', tex: 'pine_grass', plant: true },
    { key: 'poppy', name: 'Poppy', cat: 'Plants', tex: 'poppy', plant: true },
    { key: 'dandelion', name: 'Dandelion', cat: 'Plants', tex: 'dandelion', plant: true },
    { key: 'blue_orchid', name: 'Blue Orchid', cat: 'Plants', tex: 'blue_orchid', plant: true },
    { key: 'oxeye_daisy', name: 'Daisy', cat: 'Plants', tex: 'oxeye_daisy', plant: true },
    { key: 'cornflower', name: 'Cornflower', cat: 'Plants', tex: 'cornflower', plant: true },
    { key: 'lily_of_the_valley', name: 'Lily of the Valley', cat: 'Plants', tex: 'lily_of_the_valley', plant: true },
    { key: 'red_tulip', name: 'Red Tulip', cat: 'Plants', tex: 'red_tulip', plant: true },
    { key: 'pink_tulip', name: 'Pink Tulip', cat: 'Plants', tex: 'pink_tulip', plant: true },
    { key: 'orange_tulip', name: 'Orange Tulip', cat: 'Plants', tex: 'orange_tulip', plant: true },
    { key: 'shadow_rose', name: 'Shadow Rose', cat: 'Plants', tex: 'shadow_rose', plant: true },
    { key: 'red_mushroom', name: 'Red Mushroom', cat: 'Plants', tex: 'red_mushroom', plant: true },
    { key: 'brown_mushroom', name: 'Brown Mushroom', cat: 'Plants', tex: 'brown_mushroom', plant: true },
    { key: 'sapling_maple', name: 'Maple Sapling', cat: 'Plants', tex: 'maple_sapling', plant: true },
    { key: 'sapling_pine', name: 'Pine Sapling', cat: 'Plants', tex: 'pine_sapling', plant: true },
    { key: 'sapling_cherry', name: 'Cherry Sapling', cat: 'Plants', tex: 'cherry_sapling', plant: true },
]

/** key -> voxel id (1-based; 0 is air) */
export const ID = {}
BLOCKS.forEach((b, i) => { ID[b.key] = i + 1 })

/** id -> block definition */
export const BY_ID = [null, ...BLOCKS]

/** Default hotbar (9 slots), matching the classic creative starter set. */
export const DEFAULT_HOTBAR = [
    ID.grass, ID.dirt, ID.stone, ID.messy_stone,
    ID.planks_maple, ID.log_maple, ID.glass, ID.brick, ID.glowstone,
]

/** Every distinct texture filename the block table needs. */
export function neededTextures() {
    const set = new Set()
    for (const b of BLOCKS) {
        if (typeof b.tex === 'string') set.add(b.tex)
        else Object.values(b.tex).forEach(t => set.add(t))
    }
    return [...set].sort()
}

/** Face texture names for a block, as [top, bottom, side, front]. */
export function facesOf(block) {
    if (typeof block.tex === 'string') {
        return [block.tex, block.tex, block.tex, block.tex]
    }
    const t = block.tex
    return [t.top, t.bottom, t.side, t.front || t.side]
}
