/**
 * UI layer.
 *
 * The settings menu, window chrome and home screen reuse the class names and
 * markup of the archived 2022 client, so the recycled stylesheet drives them.
 * Categories follow the original (General / Controls) plus Texture Packs,
 * Video and Sound.
 */

import { BLOCKS, BY_ID, CATEGORIES, PACKS, DEFAULT_PACK } from '../game/blocks.js'
import { LIMITS, DEFAULTS, BINDINGS, loadOptions, setOption, resetOptions } from '../game/settings.js'
import { WORLD_SLOTS, WorldStore, activeWorldId, setActiveWorld } from '../game/storage.js'
import { blockIcon, clearIconCache } from '../game/icons.js'
import { COSMETICS, SLOTS, characterPreview, partPreview, normaliseCosmetic } from '../game/skins.js'
import { VIEW_MODES, VIEW_LABELS } from '../game/viewmode.js'
import { GAME_LIST, buildMap } from '../game/maps.js'
import { EXTRA_BINDINGS } from '../game/settings.js'

const $ = (id) => document.getElementById(id)

/**
 * Home-screen game tiles. The archived client rendered one `.AvailableGame`
 * image tile per gamemode with `shortTitle`, optional `subText` and a hover
 * `popupDesc`; "Peaceful" and "BloxdHop" are its own names for the open world
 * and the parkour mode. The rest are this rebuild's arenas.
 */
const HOME_MODES = [
    {
        id: '', dir: 'classic', shortTitle: 'Peaceful',
        popupDesc: 'Mine, build, and explore in a\npersistent open world',
    },
    {
        id: 'parkour', dir: 'parkour', shortTitle: 'BloxdHop', subText: 'Parkour',
        popupDesc: 'Jump your way through\nvaried parkour maps',
    },
    {
        id: 'spleef', dir: 'spleef', shortTitle: 'Spleef',
        popupDesc: 'Break the floor out from\nunder everyone else',
    },
    {
        id: 'skywars', dir: 'skywars', shortTitle: 'Skywars',
        popupDesc: 'Bridge out, gear up, knock\nthem into the void',
    },
    {
        id: 'bridge', dir: 'bridge', shortTitle: 'Bridge',
        popupDesc: 'Cross the gap and score in\nthe enemy portal. First to 5',
    },
    {
        id: 'duels', dir: 'duels', shortTitle: 'Duels',
        popupDesc: 'A straight fight in a\nwalled pit arena',
    },
    {
        id: 'race', dir: 'race', shortTitle: 'Race',
        popupDesc: 'Three laps through six\ngates, in order',
    },
]

/** Rotating home backdrops, as the archived HomeScreen did every 5 s. */
const HOME_BACKDROPS = [
    'textures/landing_page/parkour/big-house-snip.jpg',   // the real 2022 image
    'textures/landing_page/classic/screenie-min.jpg',
    'textures/landing_page/skywars/screenie-min.jpg',
    'textures/landing_page/parkour/screenie-min.jpg',
]

const PUBLIC_LOBBIES = ['classic', 'doodle', 'eviltower', 'parkour', 'shooting']

function el(tag, className, text) {
    const e = document.createElement(tag)
    if (className) e.className = className
    if (text !== undefined) e.textContent = text
    return e
}

function newButton(label, colour, onClick, extraClass) {
    const b = el('div', `NewButton ${colour} ${extraClass || ''}`)
    b.appendChild(el('div', 'ButtonBottomBorder'))
    b.appendChild(el('div', 'ButtonTopBorder'))
    b.appendChild(el('div', 'MainButtonBody', label))
    b.addEventListener('click', onClick)
    return b
}

export class UI {
    constructor(manifest) {
        this.manifest = manifest
        this.opts = loadOptions()
        this.game = null
        this.images = null
        this.menu = null            // null | 'settings' | 'inventory' | 'lobby' | 'credits'
        this.inGame = false
        this.category = 'General'
        this.invCategory = 'All'
        this.invSearch = ''
        this.debug = false
        this.skinOverrides = null
        this._chatOpen = false
        this._fpsFrames = 0
        this._fpsTime = 0
        this.onPlay = null
        this.onStart = null
        this.onStartPackChange = null
        this.playReady = false
        this._bgIndex = 0
        this._bgTimer = null

        this._wireStart()
        this._wireHome()
        this._wireOverlays()
        this._buildHotbar()
        this.refreshPackLine()
    }

    attachGame(game) {
        this.game = game
        this.images = game.images
    }

    /* ----------------------------- home ----------------------------- */

    /* --------------------------- start gate --------------------------- */

    _wireStart() {
        const go = () => this.leaveStart()
        $('startButton').addEventListener('click', go)
        $('startCreditsLink').addEventListener('click', (e) => { e.preventDefault(); this.openCredits() })
        window.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && this.startVisible()) { e.preventDefault(); go() }
        })
    }

    startVisible() {
        const s = $('startScreen')
        return !!s && !s.classList.contains('hidden') && !s.classList.contains('Leaving')
    }

    /** Start -> the recovered Bloxd home page. */
    leaveStart() {
        const s = $('startScreen')
        if (!this.startVisible()) return
        s.classList.add('Leaving')
        setTimeout(() => s.classList.add('hidden'), 460)
        this.showHome(true)
        this._startBackdrops()
        this.onStart?.()
        setTimeout(() => $('nameInput')?.focus(), 500)
    }

    /* ----------------------------- home ----------------------------- */

    _wireHome() {
        const nameInput = $('nameInput')
        nameInput.value = this.opts.playerName || ''
        const saveName = () => {
            const v = nameInput.value.slice(0, 16)
            setOption('playerName', v)
            if (v.trim().length >= 4) $('nameError').classList.add('hidden')
        }
        nameInput.addEventListener('input', saveName)
        nameInput.addEventListener('change', saveName)

        $('playButton').addEventListener('click', () => this.tryPlay())
        $('lobbyButton').addEventListener('click', () => this.openSelectLobby())
        $('homeWorldsButton').addEventListener('click', () => this.openLobby())
        $('homeOptionsButton').addEventListener('click', () => this.openSettings())
        $('homeMultiplayerButton').addEventListener('click', () => this.openNet())
        $('creditsLink').addEventListener('click', (e) => { e.preventDefault(); this.openCredits() })

        $('loginButton').addEventListener('click', () => this.openLogin())
        $('loginClose').addEventListener('click', () => this.closeMenu())
        $('loginOpenNet').addEventListener('click', () => { this.closeMenu(); this.openNet() })

        $('selectLobbyClose').addEventListener('click', () => this.closeMenu())
        $('selectLobbyPlay').addEventListener('click', () => {
            const name = $('selectLobbyInput').value.trim().slice(0, 16) || 'classic'
            this.opts.lobbyName = name
            setOption('lobbyName', name)
            try { localStorage.setItem('bloxd2022.lastLobbyName', name) } catch { /* ignore */ }
            this.closeMenu()
            this.tryPlay()
        })
        $('selectLobbyInput').addEventListener('input', () => this._renderSelectLobbyInfo())
        $('selectLobbyInput').addEventListener('keydown', (e) => {
            e.stopPropagation()
            if (e.key === 'Enter') $('selectLobbyPlay').click()
            if (e.key === 'Escape') this.closeMenu()
        })

        this._buildGamePicker()
        this._wireHomeIcons()

        // The archived home screen played on Enter.
        window.addEventListener('keydown', (e) => {
            if (e.key !== 'Enter') return
            if (this.inGame || this.isMenuOpen() || !this.homeVisible()) return
            if (document.activeElement === $('selectLobbyInput')) return
            e.preventDefault()
            this.tryPlay()
        })
    }

    _wireHomeIcons() {
        const paintSound = () => {
            const icon = $('soundIcon')
            icon.classList.toggle('off', !this.opts.soundOn)
            // fa-volume-down / fa-volume-xmark, from the archived icon font.
            icon.textContent = this.opts.soundOn ? '\uf027' : '\uf6a9'
            $('soundToggle').title = this.opts.soundOn ? 'Sound on' : 'Sound off'
        }
        paintSound()
        $('soundToggle').addEventListener('click', () => {
            this.opts.soundOn = !this.opts.soundOn
            setOption('soundOn', this.opts.soundOn)
            this.game?.sound.setEnabled(this.opts.soundOn)
            paintSound()
        })

        const paintFull = () => {
            $('fullscreenIcon').textContent = document.fullscreenElement ? '\uf066' : '\uf065'
            $('fullscreenToggle').title = document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen'
        }
        paintFull()
        $('fullscreenToggle').addEventListener('click', () => {
            if (document.fullscreenElement) document.exitFullscreen?.()
            else document.documentElement.requestFullscreen?.().catch(() => {})
        })
        document.addEventListener('fullscreenchange', paintFull)
    }

    homeVisible() {
        return !this.inGame && !$('root').classList.contains('hidden') && !this.startVisible()
    }

    /** Play, with the archived 4-character name rule. */
    tryPlay() {
        const name = $('nameInput').value.slice(0, 16)
        setOption('playerName', name)
        if (name.trim().length < 4) {
            $('nameError').classList.remove('hidden')
            $('nameInput').focus()
            return false
        }
        $('nameError').classList.add('hidden')
        if (!this.playReady) return false
        this.onPlay?.()
        return true
    }

    /** The archive showed "Loading game..." until its libraries were ready. */
    setPlayReady(ready) {
        this.playReady = !!ready
        $('playAndLobbyWrapper').classList.toggle('hidden', !ready)
        $('playLoadingText').classList.toggle('hidden', !!ready)
    }

    /* ------------------------- home backdrops ------------------------- */

    _startBackdrops() {
        if (this._bgTimer) return
        this._bgTimer = setInterval(() => this._rotateBackdrop(), 5000)
    }

    _stopBackdrops() {
        clearInterval(this._bgTimer)
        this._bgTimer = null
    }

    _rotateBackdrop() {
        if (!this.homeVisible() || document.hidden) return
        const base = $('homeBackground'), next = $('homeBackgroundNext')
        this._bgIndex = (this._bgIndex + 1) % HOME_BACKDROPS.length
        const src = HOME_BACKDROPS[this._bgIndex]
        next.onload = () => next.classList.add('Shown')
        next.src = src
        setTimeout(() => {
            base.src = src
            next.classList.remove('Shown')
        }, 1300)
    }

    /* --------------------------- join lobby --------------------------- */

    openSelectLobby() {
        this.menu = 'selectLobby'
        this._showOverlay('selectLobbyOverlay')
        const mode = HOME_MODES.find(m => m.id === this.opts.gamemode) || HOME_MODES[0]
        $('selectLobbyTitle').textContent = `Join ${mode.shortTitle} Lobby`
        let last = this.opts.lobbyName || 'classic'
        try { last = localStorage.getItem('bloxd2022.lastLobbyName') || last } catch { /* ignore */ }
        $('selectLobbyInput').value = last
        this._renderSelectLobbyInfo()
        setTimeout(() => $('selectLobbyInput').focus(), 0)
    }

    _renderSelectLobbyInfo() {
        const name = $('selectLobbyInput').value.trim()
        const info = $('selectLobbyInfo')
        info.classList.remove('SelectLobbyInfoError')
        info.textContent = name
            ? `${name} is a ${PUBLIC_LOBBIES.includes(name) ? 'public' : 'custom'} lobby`
            : 'Leave blank for the default lobby'
        $('selectLobbyNote').textContent = this.opts.serverUrl
            ? `Connecting to ${this.opts.serverUrl} after the world loads.`
            : 'No server address set yet, so this plays offline. Add one under Multiplayer to join a real lobby.'
    }

    /* ----------------------------- login ------------------------------ */

    openLogin() {
        this.menu = 'login'
        this._showOverlay('loginOverlay')
    }

    refreshPackLine() {
        const p = PACKS.find(p => p.id === this.opts.texturePack) || PACKS[0]
        $('homePackLine').textContent = `Texture pack: ${p.name}`
    }

    showHome(show) {
        $('root').classList.toggle('hidden', !show)
        $('hud').classList.toggle('hidden', show || !this.inGame)
        if (show) this._startBackdrops()
        else this._stopBackdrops()
    }

    /* --------------------------- loading ---------------------------- */

    setLoading(text, frac) {
        $('loadingOverlay').classList.remove('hidden')
        $('loadingText').textContent = text
        $('loadingBar').style.width = `${Math.round((frac || 0) * 100)}%`
    }

    hideLoading() { $('loadingOverlay').classList.add('hidden') }

    /* --------------------------- overlays --------------------------- */

    _wireOverlays() {
        $('settingsResume').addEventListener('click', () => this.closeMenu())
        $('settingsExit').addEventListener('click', () => this.exitGame())
        $('inventoryClose').addEventListener('click', () => this.closeMenu())
        $('lobbyClose').addEventListener('click', () => this.closeMenu())
        $('creditsClose').addEventListener('click', () => this.closeMenu())
        $('netClose').addEventListener('click', () => this.closeMenu())
        $('gamesClose').addEventListener('click', () => this.closeMenu())

        $('inventorySearch').addEventListener('input', (e) => {
            this.invSearch = e.target.value.toLowerCase()
            this._renderInventoryGrid()
        })

        document.addEventListener('keydown', (e) => {
            if (e.code === 'Escape') {
                if (this.menu) { this.closeMenu(); e.preventDefault() }
                else if (this.inGame) { this.openSettings(); e.preventDefault() }
            }
            if (e.code === 'Tab' && this.menu === 'inventory') e.preventDefault()
        })
    }

    isMenuOpen() { return !!this.menu }

    _showOverlay(id) {
        for (const o of ['settingsOverlay', 'inventoryOverlay', 'lobbyOverlay', 'creditsOverlay', 'netOverlay',
            'gamesOverlay', 'selectLobbyOverlay', 'loginOverlay']) {
            $(o).classList.toggle('hidden', o !== id)
        }
    }

    _hideOverlays() {
        for (const o of ['settingsOverlay', 'inventoryOverlay', 'lobbyOverlay', 'creditsOverlay', 'netOverlay',
            'gamesOverlay', 'selectLobbyOverlay', 'loginOverlay']) {
            $(o).classList.add('hidden')
        }
    }

    openSettings() {
        this.menu = 'settings'
        this._showOverlay('settingsOverlay')
        this._renderSettings()
        if (this.inGame) { this.game.pauseForMenu(true); this.game.touch.setActive(false) }
    }

    openCredits() {
        this.menu = 'credits'
        this._showOverlay('creditsOverlay')
    }

    openNet() {
        this.menu = 'net'
        this._showOverlay('netOverlay')
        this._renderNet()
        if (this.inGame) { this.game.pauseForMenu(true); this.game.touch.setActive(false) }
    }

    openGames() {
        this.menu = 'games'
        this._showOverlay('gamesOverlay')
        this._renderGames()
        if (this.inGame) this.game.pauseForMenu(true)
    }

    openLobby() {
        this.menu = 'lobby'
        this._showOverlay('lobbyOverlay')
        this._renderLobby()
    }

    toggleInventory() {
        if (this.menu === 'inventory') { this.closeMenu(); return }
        if (!this.inGame) return
        this.menu = 'inventory'
        this._showOverlay('inventoryOverlay')
        this.game.pauseForMenu(true)
        this._renderInventory()
        this.game.touch.setActive(false)
    }

    closeMenu() {
        const was = this.menu
        this.menu = null
        this._hideOverlays()
        if (this.inGame) {
            this.game.pauseForMenu(false)
            this.game.touch.setActive(true)
        } else if (was === 'settings') {
            this.refreshPackLine()
        }
    }

    exitGame() {
        if (!this.inGame) { this.closeMenu(); return }
        // Leaving during an arena must restore the classic world context before
        // flushing the save, otherwise a temporary map can leak into the save.
        if (this.game.minigames?.running) this.game.minigames.stop()
        this.game.player.persist()
        this.game.store.save()
        this.game.pauseForMenu(true)
        this.menu = null
        this._hideOverlays()
        this.inGame = false
        this.showHome(true)
        this.refreshPackLine()
    }

    enterGame() {
        this.inGame = true
        this.menu = null
        this._hideOverlays()
        this.showHome(false)
        $('hud').classList.remove('hidden')
        this.game.pauseForMenu(false)
        this.game.touch.setActive(true)
        this.renderHotbar()
        this.renderStatus()
        this.renderPlayerList()
        if (this.opts.gamemode) this._buildGamePicker()
    }

    /* --------------------------- settings --------------------------- */

    _renderSettings() {
        const cats = ['General', 'Controls', 'Video', 'Texture Packs', 'Skin', 'Sound', 'Multiplayer']
        const list = $('settingsCategories')
        list.textContent = ''
        for (const c of cats) {
            const item = el('div',
                'SettingsSectionTitle' + (this.category === c ? ' ActiveSettingsSectionTitle' : ''),
                '\u00a0' + c)
            item.addEventListener('click', () => { this.category = c; this._renderSettings() })
            list.appendChild(item)
        }

        const body = $('settingsBody')
        body.textContent = ''
        if (this.category === 'General') this._settingsGeneral(body)
        else if (this.category === 'Controls') this._settingsControls(body)
        else if (this.category === 'Video') this._settingsVideo(body)
        else if (this.category === 'Texture Packs') this._settingsPacks(body)
        else if (this.category === 'Skin') this._settingsSkin(body)
        else if (this.category === 'Multiplayer') this._settingsNet(body)
        else this._settingsSound(body)
    }

    _slider(parent, label, key, onChange) {
        const lim = LIMITS[key]
        const wrap = el('div', 'SettingsSliderDiv')
        const text = el('div', 'SliderText')
        text.appendChild(el('span', null, label))
        const val = el('span', 'SliderValue', String(this.opts[key]))
        text.appendChild(val)
        wrap.appendChild(text)

        const input = el('input', 'BloxdSlider')
        input.type = 'range'
        input.min = lim.min; input.max = lim.max; input.step = lim.step
        input.value = this.opts[key]
        input.addEventListener('input', () => {
            const v = Number(input.value)
            val.textContent = String(v)
            this.opts[key] = v
            setOption(key, v)
            onChange?.(v)
        })
        wrap.appendChild(input)
        parent.appendChild(wrap)
        return input
    }

    _checkbox(parent, label, key, onChange) {
        const wrap = el('div', 'CheckboxContainer')
        const lab = el('label', 'CheckboxInputAndText')
        const input = el('input')
        input.type = 'checkbox'
        input.checked = !!this.opts[key]
        input.addEventListener('change', () => {
            this.opts[key] = input.checked
            setOption(key, input.checked)
            onChange?.(input.checked)
        })
        lab.appendChild(input)
        lab.appendChild(el('span', 'CheckboxText', label))
        wrap.appendChild(lab)
        parent.appendChild(wrap)
        return input
    }

    _settingsGeneral(body) {
        this._slider(body, 'Horizontal Chunk Load Distance', 'chunkHorizAddDist',
            () => this.game?.applyRenderDistance())
        this._slider(body, 'Vertical Chunk load distance', 'chunkVertAddDist',
            () => this.game?.applyRenderDistance())
        this._checkbox(body, 'Show Coordinates', 'showCoordinates', () => this.renderStatus())
        this._checkbox(body, 'Show FPS', 'showFPS', (v) => $('fpsBox').classList.toggle('hidden', !v))
        this._checkbox(body, 'Use Old Movement', 'useOldMovement', () => this.game?.applyMovementOptions())
        this._checkbox(body, 'Disable Bunny Hopping', 'disableBunnyHopping')

        const playStyle = el('div', 'SettingsSliderDiv')
        playStyle.appendChild(el('div', 'SliderText', 'Play Style'))
        const styleRow = el('div', 'ViewModeRow')
        for (const style of ['creative', 'survival']) {
            const label = style === 'creative' ? 'Creative' : 'Survival'
            const chip = el('div', 'ViewModeChip' + (this.opts.playStyle === style ? ' active' : ''), label)
            chip.addEventListener('click', () => {
                this.opts.playStyle = style
                setOption('playStyle', style)
                this.game?.player.setPlayStyle(style)
                this.renderStatus()
                this._renderSettings()
            })
            styleRow.appendChild(chip)
        }
        playStyle.appendChild(styleRow)
        body.appendChild(playStyle)
        body.appendChild(el('div', 'SettingsNote',
            'Survival shows health and deals damage from hard falls. Flight is only available in Creative Classic, not Survival or minigames.'))

        // Perspective
        const vwrap = el('div', 'SettingsSliderDiv')
        vwrap.appendChild(el('div', 'SliderText', 'Camera Perspective'))
        const vrow = el('div', 'ViewModeRow')
        for (const m of VIEW_MODES) {
            const b = el('div', 'ViewModeChip' + (this.opts.viewMode === m ? ' active' : ''), VIEW_LABELS[m])
            b.addEventListener('click', () => {
                this.opts.viewMode = m
                setOption('viewMode', m)
                this.game?.view.set(m)
                this._renderSettings()
            })
            vrow.appendChild(b)
        }
        vwrap.appendChild(vrow)
        body.appendChild(vwrap)

        // Touch controls
        const twrap = el('div', 'SettingsSliderDiv')
        twrap.appendChild(el('div', 'SliderText', 'Touch Controls'))
        const trow = el('div', 'ViewModeRow')
        for (const v of ['auto', 'on', 'off']) {
            const b = el('div', 'ViewModeChip' + (this.opts.touchControls === v ? ' active' : ''),
                v === 'auto' ? 'Auto' : v === 'on' ? 'On' : 'Off')
            b.addEventListener('click', () => {
                this.opts.touchControls = v
                setOption('touchControls', v)
                this.game?.touch.refresh()
                this._renderSettings()
            })
            trow.appendChild(b)
        }
        twrap.appendChild(trow)
        body.appendChild(twrap)

        this._checkbox(body, 'Show player nametags', 'showNametags', (v) => {
            document.getElementById('nametags')?.classList.toggle('hidden', !v)
        })

        const row = el('div', 'SettingsResetRow')
        row.appendChild(newButton('Games', 'GoldButton', () => this.openGames()))
        row.appendChild(newButton('Reset to Defaults', 'BlueButton', () => {
            resetOptions()
            this.opts = loadOptions()
            this.game?.applyAllOptions()
            this._renderSettings()
            this.refreshPackLine()
            this.flashMessage('Options reset to defaults')
        }))
        body.appendChild(row)
        body.appendChild(el('div', 'SettingsNote',
            'Defaults match the original 2022 client. The texture pack defaults to Default.'))
    }

    _settingsControls(body) {
        this._slider(body, 'Mouse sensitivity', 'mouseSensitivity', (v) => {
            if (!this.game) return
            this.game.noa.camera.sensitivityX = v
            this.game.noa.camera.sensitivityY = v
        })
        this._slider(body, 'Touchscreen sensitivity', 'touchscreenSensitivity')
        this._checkbox(body, 'Invert mouse Y', 'invertY', (v) => {
            if (this.game) this.game.noa.camera.inverseY = v
        })

        body.appendChild(el('div', 'SettingsSectionTitle', '\u00a0Key Bindings'))
        for (const b of BINDINGS) {
            const row = el('div', 'ControlsRow')
            row.appendChild(el('div', 'ControlName', b.action))
            row.appendChild(el('div', 'ControlCommand', b.display.join(' / ')))
            body.appendChild(row)
        }
        for (const extra of EXTRA_BINDINGS) {
            const row = el('div', 'ControlsRow')
            row.appendChild(el('div', 'ControlName', extra.action))
            row.appendChild(el('div', 'ControlCommand', extra.display.join(' / ')))
            body.appendChild(row)
        }
    }

    _settingsVideo(body) {
        this._slider(body, 'Field of View', 'fov', (v) => this.game?.scene.setFov(v))
        this._checkbox(body, 'Show Clouds', 'renderClouds', (v) => this.game?.scene.setClouds(v))
        body.appendChild(el('div', 'SettingsNote',
            'Chunk load distance is on the General tab, as in the original client. ' +
            'The world generates endlessly in every direction.'))
    }

    _settingsSound(body) {
        this._checkbox(body, 'Sound', 'soundOn', (v) => {
            this.game?.sound.setEnabled(v)
            const span = $('soundToggle').querySelector('.SoundIcon')
            span.classList.toggle('off', !v)
        })
        this._slider(body, 'Volume', 'volume', (v) => this.game?.sound.setVolume(v))
    }

    _settingsPacks(body) {
        body.appendChild(el('div', 'SettingsNote',
            'Packs from github.com/bloxdy/texture-packs. Default is the default. ' +
            'Selecting a pack re-skins the world immediately.'))
        const list = el('div', 'PackList')
        const meta = new Map((this.manifest?.packs || []).map(p => [p.id, p]))

        for (const pack of PACKS) {
            const m = meta.get(pack.id)
            const row = el('div', 'PackRow' + (this.opts.texturePack === pack.id ? ' selected' : ''))
            const img = el('img', 'PackPreview')
            img.alt = pack.name
            img.src = `packs/${pack.id}/${m?.preview || 'preview.jpg'}`
            img.onerror = () => { img.style.visibility = 'hidden' }
            row.appendChild(img)

            const metaBox = el('div', 'PackMeta')
            metaBox.appendChild(el('div', 'PackName', pack.name))
            metaBox.appendChild(el('div', 'PackAuthor', pack.author ? `by ${pack.author}` : '\u00a0'))
            row.appendChild(metaBox)

            const badge = el('div', 'PackBadge',
                this.opts.texturePack === pack.id ? 'Selected'
                    : pack.id === DEFAULT_PACK ? 'Default' : '')
            row.appendChild(badge)

            row.addEventListener('click', () => this._choosePack(pack.id))
            list.appendChild(row)
        }
        body.appendChild(list)
    }

    async _choosePack(packId) {
        if (packId === this.opts.texturePack) return
        this.opts.texturePack = packId
        setOption('texturePack', packId)
        this.refreshPackLine()

        if (this.game) {
            this.setLoading('Applying texture pack...', 0.1)
            try {
                await this.game.applyTexturePack(packId, (f) => this.setLoading('Applying texture pack...', f))
            } catch (err) {
                console.error(err)
                this.flashMessage('Could not load that pack')
            }
            this.hideLoading()
            clearIconCache()
            this.renderHotbar()
            if (this.menu === 'inventory') this._renderInventory()
        }
        this._renderSettings()
        // On the home screen the pack is pre-loaded so Play stays instant.
        if (!this.game) this.onStartPackChange?.(packId)
        const name = PACKS.find(p => p.id === packId)?.name || packId
        this.flashMessage(`Texture pack: ${name}`)
    }

    /* ----------------------------- skin ----------------------------- */

    _settingsSkin(body) {
        const cos = normaliseCosmetic(this.opts.cosmetic)
        const top = el('div', 'SkinTop')
        const big = el('img', 'SkinBigPreview')
        big.id = 'skinBigPreview'
        big.alt = 'Your character'
        big.src = characterPreview(cos, this.skinOverrides, 128)
        top.appendChild(big)
        const info = el('div', 'SkinTopInfo')
        info.appendChild(el('div', 'PackName', this.opts.playerName || 'Your character'))
        info.appendChild(el('div', 'PackAuthor',
            'Head / body / legs slots, as the 2022 client used.'))
        top.appendChild(info)
        body.appendChild(top)

        for (const slot of SLOTS) {
            body.appendChild(el('div', 'SettingsSectionTitle',
                '\u00a0' + slot.charAt(0).toUpperCase() + slot.slice(1)))
            const grid = el('div', 'SkinGrid')
            for (const name of Object.keys(COSMETICS[slot])) {
                const cell = el('div', 'SkinCell' + (cos[slot] === name ? ' selected' : ''))
                cell.title = name
                const img = el('img')
                img.src = partPreview(slot, name, COSMETICS.head[cos.head]?.skinColour,
                    this.skinOverrides, 44)
                img.alt = name
                cell.appendChild(img)
                cell.appendChild(el('div', 'SkinCellName', name))
                cell.addEventListener('click', () => this._chooseSkin(slot, name))
                grid.appendChild(cell)
            }
            body.appendChild(grid)
        }
        body.appendChild(el('div', 'SettingsNote',
            'Skin names and colours come from the archived client. Artwork is drawn in code; ' +
            'drop a real public/skins/<texture>.png to override any part.'))
    }

    _chooseSkin(slot, name) {
        const cos = normaliseCosmetic(this.opts.cosmetic)
        cos[slot] = name
        this.opts.cosmetic = cos
        setOption('cosmetic', cos)
        this.game?.avatar.setCosmetic(cos)
        this.game?.net.sendCosmetic(cos)
        this.game?.sound.click()
        this._renderSettings()
    }

    refreshSkinPreview() {
        const img = document.getElementById('skinBigPreview')
        if (img) img.src = characterPreview(normaliseCosmetic(this.opts.cosmetic), this.skinOverrides, 128)
    }

    /* -------------------------- multiplayer -------------------------- */

    _settingsNet(body) {
        body.appendChild(el('div', 'SettingsNote',
            'Client only. Speaks the protocol recovered from the 2022 client. ' +
            'It does not connect to official Bloxd.io servers.'))
        const row = el('div', 'SettingsResetRow')
        row.appendChild(newButton('Open Multiplayer', 'GoldButton', () => this.openNet()))
        body.appendChild(row)
        this._checkbox(body, 'Connect on start', 'autoConnect')
        this._checkbox(body, 'Show player nametags', 'showNametags', (v) => {
            document.getElementById('nametags')?.classList.toggle('hidden', !v)
        })
        const status = el('div', 'SettingsNote',
            `Status: ${this.game?.net.status || 'offline'} · ` +
            `${this.game?.remote.count || 0} other player(s)`)
        body.appendChild(status)
    }

    _renderNet() {
        const url = $('netUrl'), lobby = $('netLobby'), tr = $('netTransport')
        url.value = this.opts.serverUrl || ''
        lobby.value = this.opts.lobbyName || 'classic'
        tr.value = this.opts.netTransport || 'colyseus'
        url.onchange = () => setOption('serverUrl', url.value.trim())
        lobby.onchange = () => setOption('lobbyName', lobby.value.trim() || 'classic')
        tr.onchange = () => setOption('netTransport', tr.value)

        $('netConnect').onclick = async () => {
            setOption('serverUrl', url.value.trim())
            setOption('lobbyName', lobby.value.trim() || 'classic')
            setOption('netTransport', tr.value)
            this.opts.serverUrl = url.value.trim()
            this.opts.lobbyName = lobby.value.trim() || 'classic'
            this.opts.netTransport = tr.value
            if (!this.game) {
                this.onNetStatus('error', 'Start the game first (Play), then connect.')
                return
            }
            try { await this.game.connectMultiplayer() } catch { /* status already set */ }
        }
        $('netDisconnect').onclick = () => this.game?.disconnectMultiplayer()
        this.onNetStatus(this.game?.net.status || 'offline', this.game?.net.lastError || '')
    }

    onNetStatus(status, detail) {
        const badge = $('netBadge')
        const label = { offline: 'Offline', connecting: 'Connecting…', joined: 'Online', error: 'Error' }[status] || status
        if (badge) {
            badge.classList.toggle('hidden', status === 'offline')
            badge.textContent = label + (status === 'joined' ? ` · ${this.game?.remote.count || 0}` : '')
            badge.className = 'SmallTextLight NetBadge ' + status
        }
        const st = $('netStatus')
        if (st) {
            st.textContent = label + (detail ? ` — ${detail}` : '')
            st.className = 'NetStatus ' + status
        }
        const pc = $('netPlayerCount')
        if (pc) {
            pc.textContent = status === 'joined'
                ? `Connected. ${this.game?.remote.count || 0} other player(s) visible.`
                : 'Not connected.'
        }
    }

    renderPlayerList() {
        const body = $('playerListBody')
        if (!body) return
        body.textContent = ''
        const me = el('div', 'PlayerRow me')
        me.appendChild(el('span', 'PlayerName', (this.opts.playerName || 'You') + ' (you)'))
        body.appendChild(me)
        for (const p of this.game?.net.players.values() || []) {
            const row = el('div', 'PlayerRow')
            row.appendChild(el('span', 'PlayerName', p.name))
            body.appendChild(row)
        }
        if (!this.game?.net.connected) {
            body.appendChild(el('div', 'SettingsNote', 'Offline — press P after connecting.'))
        }
        this.onNetStatus(this.game?.net.status || 'offline', this.game?.net.lastError || '')
    }

    togglePlayerList() {
        const box = $('playerListBox')
        if (!box) return
        const show = box.classList.contains('hidden')
        box.classList.toggle('hidden', !show)
        if (show) this.renderPlayerList()
    }

    /* ----------------------------- chat ------------------------------ */

    openChat() {
        if (!this.inGame) return
        const box = $('chatBox')
        box.classList.remove('hidden')
        this._chatOpen = true
        const input = $('chatInput')
        input.value = ''
        // Release the mouse so the field can be typed into.
        this.game.noa.container.setPointerLock(false)
        this.game.noa.inputs.disabled = true
        this.game.noa.inputs.preventDefaults = false
        setTimeout(() => input.focus(), 0)
        input.onkeydown = (ev) => {
            ev.stopPropagation()
            if (ev.key === 'Enter') {
                const text = input.value.trim()
                if (text) {
                    if (this.game.net.connected) this.game.net.sendChat(text)
                    else this.addChat(this.opts.playerName || 'You', text)
                }
                this.closeChat()
            } else if (ev.key === 'Escape') {
                this.closeChat()
            }
        }
    }

    closeChat() {
        this._chatOpen = false
        $('chatInput').blur()
        $('chatBox').classList.add('hidden')
        if (this.inGame && !this.isMenuOpen()) {
            this.game.noa.inputs.disabled = false
            this.game.noa.inputs.preventDefaults = true
            if (!this.game.touch.enabled) this.game.noa.container.setPointerLock(true)
        }
    }

    addChat(name, message) {
        const log = $('chatLog')
        if (!log) return
        const line = el('div', 'ChatLine')
        line.appendChild(el('span', 'ChatName', name + ': '))
        line.appendChild(el('span', 'ChatText', message))
        log.appendChild(line)
        while (log.children.length > 40) log.firstChild.remove()
        log.scrollTop = log.scrollHeight
        $('chatBox').classList.remove('hidden')
        clearTimeout(this._chatFade)
        this._chatFade = setTimeout(() => {
            if (!this._chatOpen) $('chatBox').classList.add('hidden')
        }, 9000)
    }

    /* --------------------------- minigames ---------------------------- */

    /** Archived `.AvailableGame` tiles: picture, short title, hover blurb. */
    _buildGamePicker() {
        const wrap = $('chooseGameWrapper')
        if (!wrap) return
        wrap.textContent = ''
        for (const m of HOME_MODES) {
            const selected = this.opts.gamemode === m.id
            const tile = el('div', 'AvailableGame' + (selected ? ' SelectedAvailableGame' : ''))
            tile.title = m.shortTitle
            const img = el('img', 'AvailableGameImg')
            img.src = `textures/landing_page/${m.dir}/gamemode_selector.jpg`
            img.alt = m.shortTitle
            img.draggable = false
            tile.appendChild(img)

            const textWrap = el('div', 'AvailableGameTextWrapper SmallTextBold')
            const text = el('div', 'AvailableGameText', m.shortTitle)
            if (m.subText) text.appendChild(el('div', 'SubTextAvailableGameWrapper', m.subText))
            textWrap.appendChild(text)
            tile.appendChild(textWrap)
            tile.appendChild(el('div', 'GameTileTooltip SmallTextLight', m.popupDesc))

            tile.addEventListener('click', () => {
                this.opts.gamemode = m.id
                setOption('gamemode', m.id)
                this._buildGamePicker()
                if (this.game) this._applyGamemode(m.id)
            })
            wrap.appendChild(tile)
        }
    }

    _applyGamemode(id) {
        if (!this.game) return
        if (id) this.game.minigames.start(id)
        else this.game.minigames.stop()
        this._buildGamePicker()
    }

    _renderGames() {
        const body = $('gamesBody')
        body.textContent = ''
        body.appendChild(el('div', 'SettingsNote',
            'Original arenas built in code, inspired by Bloxd\u2019s community minigames. ' +
            'No files from Bloxdy/schematics are used \u2014 its licence forbids use outside Bloxd.io.'))
        const list = el('div', 'GamesList')
        const entries = [{ id: '', label: 'Classic World', blurb: 'The endless generated terrain world.' }, ...GAME_LIST]
        for (const g of entries) {
            const row = el('div', 'GameRow' + (this.opts.gamemode === g.id ? ' selected' : ''))
            const meta = el('div', 'PackMeta')
            meta.appendChild(el('div', 'PackName', g.label))
            const blurb = g.blurb || (g.id ? (this._mapBlurb(g.id) || '') : 'The endless generated terrain world.')
            meta.appendChild(el('div', 'PackAuthor', blurb))
            row.appendChild(meta)
            row.appendChild(newButton(this.opts.gamemode === g.id ? 'Selected' : 'Play', 'GoldButton', () => {
                this.opts.gamemode = g.id
                setOption('gamemode', g.id)
                this.closeMenu()
                if (this.game) this._applyGamemode(g.id)
                else this.onPlay?.()
            }))
            list.appendChild(row)
        }
        body.appendChild(list)
    }

    _mapBlurb(id) {
        return buildMap(id)?.blurb || ''
    }

    showObjective(text, title) {
        $('objectiveBox').classList.remove('hidden')
        $('objectiveTitle').textContent = title || ''
        $('objectiveText').textContent = text || ''
    }

    updateObjective(stats) { $('objectiveStats').textContent = stats || '' }

    hideObjective() { $('objectiveBox').classList.add('hidden') }

    /* -------------------------- inventory --------------------------- */

    _renderInventory() {
        const tabs = $('inventoryTabs')
        tabs.textContent = ''
        for (const c of ['All', ...CATEGORIES]) {
            const t = el('div', 'InventoryTab' + (this.invCategory === c ? ' active' : ''), c)
            t.addEventListener('click', () => { this.invCategory = c; this._renderInventory() })
            tabs.appendChild(t)
        }
        $('inventorySlot').textContent = String((this.game?.player.selected ?? 0) + 1)
        this._renderInventoryGrid()
        this._renderInventoryHotbar()
    }

    _renderInventoryGrid() {
        const grid = $('inventoryGrid')
        grid.textContent = ''
        if (!this.images) return
        const matches = BLOCKS.filter((b, i) => {
            if (this.invCategory !== 'All' && b.cat !== this.invCategory) return false
            if (this.invSearch && !b.name.toLowerCase().includes(this.invSearch)) return false
            return true
        })
        if (!matches.length) {
            grid.appendChild(el('div', 'InventoryEmpty', 'No blocks match that search.'))
            return
        }
        for (const b of matches) {
            const id = BLOCKS.indexOf(b) + 1
            const cell = el('div', 'InventoryCell')
            cell.title = b.name
            const img = el('img')
            img.src = blockIcon(id, this.images, 48)
            img.alt = b.name
            cell.appendChild(img)
            cell.addEventListener('click', () => {
                this.game.player.setSlot(this.game.player.selected, id)
                this._renderInventoryHotbar()
                this.flashMessage(b.name)
                this.game.sound.click()
            })
            grid.appendChild(cell)
        }
    }

    _renderInventoryHotbar() {
        const bar = $('inventoryHotbar')
        bar.textContent = ''
        if (!this.game) return
        this.game.player.hotbar.forEach((id, i) => {
            const slot = this._slotElement(id, i, () => {
                this.game.player.select(i)
                $('inventorySlot').textContent = String(i + 1)
                this._renderInventoryHotbar()
            })
            bar.appendChild(slot)
        })
    }

    /* ----------------------------- HUD ------------------------------ */

    _slotElement(id, i, onClick) {
        const slot = el('div', 'HotbarSlot' + (this.game?.player.selected === i ? ' selected' : ''))
        slot.appendChild(el('div', 'HotbarSlotNum', String(i + 1)))
        if (id && this.images) {
            const img = el('img')
            img.src = blockIcon(id, this.images, 48)
            img.alt = BY_ID[id]?.name || ''
            slot.appendChild(img)
            slot.title = BY_ID[id]?.name || ''
        }
        slot.addEventListener('click', onClick)
        return slot
    }

    _buildHotbar() {
        const bar = $('hotbar')
        bar.textContent = ''
        for (let i = 0; i < 9; i++) {
            bar.appendChild(el('div', 'HotbarSlot'))
        }
    }

    renderHotbar() {
        if (!this.game) return
        const bar = $('hotbar')
        bar.textContent = ''
        this.game.player.hotbar.forEach((id, i) => {
            bar.appendChild(this._slotElement(id, i, () => this.game.player.select(i)))
        })
        const held = BY_ID[this.game.player.heldId]
        $('heldName').textContent = held ? held.name : ''
    }

    renderStatus() {
        $('coords').classList.toggle('hidden', !this.opts.showCoordinates)
        $('fpsBox').classList.toggle('hidden', !this.opts.showFPS)
        const vb = $('viewBadge')
        if (vb) vb.textContent = VIEW_LABELS[this.opts.viewMode] || ''
        const canFly = !!this.game?.player?.flightAllowed
        $('flyHint')?.classList.toggle('hidden', !canFly)
        $('touchFly')?.classList.toggle('hidden', !canFly)
        this.renderHealth()
    }

    renderHealth(health = this.game?.player?.health ?? 100, maxHealth = this.game?.player?.maxHealth ?? 100) {
        const hud = $('healthHud')
        if (!hud) return
        const visible = this.inGame && this.opts.playStyle === 'survival' && !this.game?.minigames?.running
        hud.classList.toggle('hidden', !visible)
        const current = Math.max(0, Math.min(maxHealth, health))
        const fill = $('healthBarFill')
        fill.style.width = `${maxHealth > 0 ? current / maxHealth * 100 : 0}%`
        hud.classList.toggle('low', current <= maxHealth * 0.25)
        hud.setAttribute('aria-valuemax', String(maxHealth))
        hud.setAttribute('aria-valuenow', String(Math.round(current)))
        $('healthText').textContent = `${Math.ceil(current)} / ${maxHealth}`
    }

    updateCoords(pos, biomeName) {
        if (!this.opts.showCoordinates) return
        $('coords').textContent =
            `XYZ: ${pos[0].toFixed(1)} / ${pos[1].toFixed(1)} / ${pos[2].toFixed(1)}` +
            (biomeName ? `  (${biomeName})` : '')
    }

    updateDebug(text) {
        const box = $('debugInfo')
        box.classList.toggle('hidden', !this.debug)
        if (this.debug) box.textContent = text
    }

    toggleDebug() {
        this.debug = !this.debug
        this.updateDebug('')
    }

    tickFps(dt, fps) {
        if (!this.opts.showFPS) return
        this._fpsTime += dt
        if (this._fpsTime > 400) {
            this._fpsTime = 0
            $('fpsBox').textContent = `${Math.round(fps)} fps`
        }
    }

    setUnderwater(on) { $('underwater').classList.toggle('on', on) }

    /** Hint shown when pointer lock isn't available and we're using drag-look. */
    setDragLook(on) {
        const hint = $('dragLookHint')
        if (hint) hint.classList.toggle('hidden', !on)
    }

    flashMessage(text) {
        const area = $('messageArea')
        const m = el('div', 'HudMessage', text)
        area.appendChild(m)
        setTimeout(() => m.remove(), 2500)
        while (area.children.length > 3) area.firstChild.remove()
    }

    onWorldChanged() { /* hook for future stats */ }

    /* ---------------------------- worlds ---------------------------- */

    _renderLobby() {
        const body = $('lobbyBody')
        body.textContent = ''
        const active = activeWorldId()
        for (const slot of WORLD_SLOTS) {
            const sum = WorldStore.summary(slot.id)
            const row = el('div', 'WorldRow' + (slot.id === active ? ' active' : ''))
            const meta = el('div', 'WorldMeta')
            meta.appendChild(el('div', 'WorldName', slot.name))
            meta.appendChild(el('div', 'WorldInfo', sum
                ? `${sum.blocks} block${sum.blocks === 1 ? '' : 's'} changed`
                : 'Not started yet'))
            row.appendChild(meta)

            const buttons = el('div', 'WorldButtons')
            buttons.appendChild(newButton(slot.id === active ? 'Selected' : 'Select', 'GoldButton', () => {
                if (slot.id === active) return
                this.game?.store.save()
                setActiveWorld(slot.id)
                location.reload()
            }))
            if (sum) {
                buttons.appendChild(newButton('Delete', 'BlueButton', () => {
                    WorldStore.reset(slot.id)
                    if (slot.id === active) { this.game?.store.save(); location.reload() }
                    else this._renderLobby()
                }))
            }
            row.appendChild(buttons)
            body.appendChild(row)
        }
        body.appendChild(el('div', 'SettingsNote',
            'Each world has its own terrain seed and saves your block changes in this browser.'))
    }
}
