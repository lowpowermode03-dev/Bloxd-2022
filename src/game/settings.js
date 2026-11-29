/**
 * Options, with the same defaults the 2022 BloxdHop client used.
 *
 * Recycled from the archived bundle (main.82e0f66b.js):
 *   mouseSensitivity 10, touchscreenSensitivity 150, showCoordinates true,
 *   autoOpenMenu true, showChat true, useOldMovement false,
 *   disableBunnyHopping false, chunk load distance 2 horiz / 2 vert.
 *
 * The texture pack defaults to `default`.
 */

import { DEFAULT_PACK } from './blocks.js'

const KEY = 'bloxd2022.options'

export const DEFAULTS = {
    // General (archived names/labels)
    chunkHorizAddDist: 2,
    chunkVertAddDist: 2,
    autoOpenMenu: true,
    showChat: true,
    showCoordinates: true,
    useOldMovement: false,
    disableBunnyHopping: false,
    showFPS: false,

    // Controls
    mouseSensitivity: 10,
    touchscreenSensitivity: 150,
    invertY: false,
    touchScreen: false,

    // Video
    fov: 70,
    renderClouds: true,

    // Sound
    soundOn: true,
    volume: 0.4,          // archived music player default volumeFrac

    // Texture pack
    texturePack: DEFAULT_PACK,

    // Player
    playerName: '',

    // Camera: 'first' | 'third' | 'second'
    viewMode: 'first',

    // Touch controls: 'auto' | 'on' | 'off'
    touchControls: 'auto',

    // Multiplayer (server is separately deployed; URL may be build-time prefilled)
    serverUrl: import.meta.env?.VITE_GAME_SERVER_URL || '',
    lobbyName: 'classic',
    netTransport: 'colyseus',
    autoConnect: false,
    showNametags: true,

    // Cosmetic slots, names recovered from the archived client
    cosmetic: { head: 'Bob', body: 'Bob', legs: 'Bob' },

    // Play style: Survival enables health, fall damage, and respawn; Creative Classic may fly.
    playStyle: 'creative',

    // Selected minigame ('' = infinite terrain world)
    gamemode: '',
}

/** Ranges used by the recycled sliders. */
export const LIMITS = {
    chunkHorizAddDist: { min: 1, max: 5, step: 1 },
    chunkVertAddDist: { min: 2, max: 3, step: 1 },
    mouseSensitivity: { min: 1, max: 200, step: 1 },
    touchscreenSensitivity: { min: 1, max: 300, step: 1 },
    fov: { min: 50, max: 110, step: 1 },
    volume: { min: 0, max: 1, step: 0.05 },
}

/**
 * Key bindings, recycled from the archived client. `noaName` is the binding
 * name noa's input module uses; `keys` are KeyboardEvent.code strings for
 * noa v0.33 (the 2022 client used the older game-inputs key names).
 */
export const BINDINGS = [
    { noaName: 'forward', keys: ['KeyW', 'ArrowUp'], display: ['W', '\u2191'], action: 'Move Forward' },
    { noaName: 'left', keys: ['KeyA', 'ArrowLeft'], display: ['A', '\u2190'], action: 'Move Left' },
    { noaName: 'backward', keys: ['KeyS', 'ArrowDown'], display: ['S', '\u2193'], action: 'Move Backward' },
    { noaName: 'right', keys: ['KeyD', 'ArrowRight'], display: ['D', '\u2192'], action: 'Move Right' },
    { noaName: 'sprint', keys: ['ShiftLeft', 'ShiftRight'], display: ['<shift>'], action: 'Run' },
    { noaName: 'fire', keys: [], display: ['Left Mouse Button'], action: 'Break Block' },
    { noaName: 'alt-fire', keys: ['KeyE'], display: ['Right Mouse Button', 'E'], action: 'Place Block' },
    { noaName: 'mid-fire', keys: ['KeyQ'], display: ['Middle Mouse Button', 'Q'], action: 'Pick Block' },
    { noaName: 'jump', keys: ['Space'], display: ['<space>'], action: 'Jump' },
    { noaName: 'crouch', keys: ['ControlLeft', 'KeyC', 'ControlRight'], display: ['<control>', 'C'], action: 'Crouch' },
]

/** Extra bindings the rebuild adds on top of the archived set. */
export const EXTRA_BINDINGS = [
    { action: 'Change Perspective', display: ['F5'] },
    { action: 'Blocks / Inventory', display: ['Tab', 'I'] },
    { action: 'Fly (Creative Classic)', display: ['F', 'double-tap Space'] },
    { action: 'Hotbar Slot', display: ['1 - 9', 'Scroll'] },
    { action: 'Chat', display: ['T'] },
    { action: 'Player List', display: ['P'] },
    { action: 'Restart Minigame', display: ['R'] },
    { action: 'Debug Info', display: ['F3'] },
    { action: 'Menu', display: ['Esc'] },
]

let cache = null

export function loadOptions() {
    if (cache) return cache
    let stored = {}
    try {
        stored = JSON.parse(localStorage.getItem(KEY) || '{}') || {}
    } catch { stored = {} }
    cache = { ...DEFAULTS, cosmetic: { ...DEFAULTS.cosmetic } }
    for (const k of Object.keys(DEFAULTS)) {
        if (stored[k] !== undefined && stored[k] !== null) cache[k] = stored[k]
    }
    // A configured deployment endpoint remains the prefill when an older save
    // contains the default empty value; any explicit saved endpoint wins.
    if (!stored.serverUrl && DEFAULTS.serverUrl) cache.serverUrl = DEFAULTS.serverUrl
    // Merge rather than replace, so a partial saved cosmetic keeps its defaults.
    cache.cosmetic = { ...DEFAULTS.cosmetic, ...(stored.cosmetic || {}) }
    return cache
}

export function saveOptions() {
    try { localStorage.setItem(KEY, JSON.stringify(cache)) } catch { /* quota / private mode */ }
}

export function setOption(key, value) {
    loadOptions()[key] = value
    saveOptions()
    return value
}

export function resetOptions() {
    // Mutate in place: main.js / Game / UI all hold a reference to this object.
    const c = loadOptions()
    for (const k of Object.keys(c)) delete c[k]
    Object.assign(c, DEFAULTS, { cosmetic: { ...DEFAULTS.cosmetic } })
    saveOptions()
    return c
}
