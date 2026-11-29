import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client } from 'colyseus.js'

async function freePort() {
    const server = createServer()
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
    const { port } = server.address()
    await new Promise(resolve => server.close(resolve))
    return port
}

async function until(predicate, message, timeoutMs = 8_000) {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
        const result = predicate()
        if (result) return result
        await new Promise(resolve => setTimeout(resolve, 40))
    }
    throw new Error(`Timed out waiting for ${message}`)
}

function message(room, type, timeoutMs = 8_000) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            off()
            reject(new Error(`Timed out waiting for ${type}`))
        }, timeoutMs)
        const off = room.onMessage(type, data => {
            clearTimeout(timer)
            off()
            resolve(data)
        })
    })
}

test('real Colyseus lobby syncs peers, chat, guarded movement and persisted block edits', async (t) => {
    const port = await freePort()
    const dataDir = await mkdtemp(join(tmpdir(), 'bloxdhop-server-test-'))
    const server = spawn(process.execPath, ['src/index.js'], {
        cwd: new URL('..', import.meta.url),
        env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir },
        stdio: ['ignore', 'pipe', 'pipe'],
    })
    let output = ''
    server.stdout.on('data', chunk => { output += chunk.toString() })
    server.stderr.on('data', chunk => { output += chunk.toString() })
    const client = new Client(`http://127.0.0.1:${port}`)
    const rooms = []

    t.after(async () => {
        for (const room of rooms) {
            try { await room.leave() } catch { /* already left */ }
        }
        if (server.exitCode === null) {
            server.kill('SIGTERM')
            await Promise.race([
                new Promise(resolve => server.once('exit', resolve)),
                new Promise(resolve => setTimeout(resolve, 4_000)),
            ])
        }
        if (server.exitCode === null) server.kill('SIGKILL')
        await rm(dataDir, { recursive: true, force: true })
    })

    await until(() => output.includes('Colyseus listening'), 'server startup')
    const roomA = await client.joinOrCreate('classic', {
        lobby: 'classic', name: 'Alice', cosmetic: { head: 'Emma', body: 'Light Blue Polo', legs: 'Navy Blue Jeans' },
    })
    rooms.push(roomA)
    await until(() => roomA.state?.players?.size === 1, 'first player state')
    assert.equal(roomA.state.lobby, 'classic')
    assert.equal(roomA.state.players.get(roomA.sessionId).name, 'Alice')

    const roomB = await client.joinOrCreate('classic', {
        lobby: 'classic', name: 'Bob', cosmetic: { head: 'Sanjay', body: 'Khakis', legs: 'Tan Shorts' },
    })
    rooms.push(roomB)
    await until(() => roomA.state.players.size === 2 && roomB.state.players.size === 2, 'two synchronized players')
    assert.equal(roomB.state.players.get(roomA.sessionId).head, 'Emma')

    const receivedChat = message(roomB, 'chat')
    roomA.send('chat', { message: 'hello from Alice' })
    assert.deepEqual(await receivedChat, { id: roomA.sessionId, name: 'Alice', message: 'hello from Alice' })

    roomA.send('move', { pos: [0.5, 100, 1], heading: 0.4, pitch: 0.1 })
    await until(() => Math.abs(roomB.state.players.get(roomA.sessionId).z - 1) < 0.001, 'accepted movement')
    const corrected = message(roomA, 'positionCorrected')
    roomA.send('move', { pos: [10_000, 24, 10_000], heading: 0, pitch: 0 })
    const correction = await corrected
    assert.deepEqual(correction.pos, [0.5, 100, 1])

    const blockEvent = message(roomB, 'blockChanged')
    roomA.send('changeBlock', { pos: [0, 99, 1], toBlock: 5 })
    assert.deepEqual(await blockEvent, { pos: [0, 99, 1], toBlock: 5 })

    // Dispose the empty room so its durable edits are loaded into the next room.
    await roomA.leave()
    await roomB.leave()
    rooms.length = 0
    await new Promise(resolve => setTimeout(resolve, 250))
    const roomC = await client.joinOrCreate('classic', { lobby: 'classic', name: 'Cara', gamemode: 'survival' })
    rooms.push(roomC)
    await until(() => roomC.state?.players?.has(roomC.sessionId), 'survival player state')
    assert.equal(roomC.state.players.get(roomC.sessionId).gamemode, 'survival')
    assert.equal(roomC.state.players.get(roomC.sessionId).flying, false)
    const infoPromise = message(roomC, 'initialInfo')
    const storedEdits = message(roomC, 'compressedBlocksChanged')
    roomC.send('playerLogIn', { name: 'Cara' })
    const info = await infoPromise
    assert.equal(info.worldSeed, roomC.state.worldSeed)
    const storedBatch = await storedEdits
    assert.ok(storedBatch.changes.some(block => block.pos.join(',') === '0,99,1' && block.toBlock === 5))
})
