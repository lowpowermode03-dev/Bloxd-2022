import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BloxdNet } from '../src/game/net.js'

async function freePort() {
    const server = createServer()
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
    const { port } = server.address()
    await new Promise(resolve => server.close(resolve))
    return port
}

async function until(predicate, label, timeout = 8_000) {
    const deadline = Date.now() + timeout
    while (Date.now() < deadline) {
        const value = predicate()
        if (value) return value
        await new Promise(resolve => setTimeout(resolve, 30))
    }
    throw new Error(`Timed out waiting for ${label}`)
}

function nextEvent(net, name) {
    return new Promise(resolve => {
        const off = net.on(name, value => { off(); resolve(value) })
    })
}

test('the application BloxdNet adapter connects two real clients to the server', async (t) => {
    const port = await freePort()
    const dataDir = await mkdtemp(join(tmpdir(), 'bloxdhop-app-test-'))
    const child = spawn(process.execPath, ['src/index.js'], {
        cwd: new URL('../server/', import.meta.url),
        env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir },
        stdio: ['ignore', 'pipe', 'pipe'],
    })
    const nets = []
    const logs = []
    child.stdout.on('data', chunk => logs.push(chunk.toString()))
    child.stderr.on('data', chunk => logs.push(chunk.toString()))
    const startup = until(() => logs.join('').includes('Colyseus listening') || child.exitCode !== null, 'server startup')
    t.after(async () => {
        for (const net of nets) net.disconnect()
        if (child.exitCode === null) {
            child.kill('SIGTERM')
            await Promise.race([
                new Promise(resolve => child.once('exit', resolve)),
                new Promise(resolve => setTimeout(resolve, 4_000)),
            ])
        }
        if (child.exitCode === null) child.kill('SIGKILL')
        await rm(dataDir, { recursive: true, force: true })
    })

    await startup
    const config = { endpoint: `ws://127.0.0.1:${port}`, lobby: 'classic', transport: 'colyseus' }
    const alice = new BloxdNet()
    const bob = new BloxdNet()
    nets.push(alice, bob)
    const aliceInfo = nextEvent(alice, 'initialInfo')
    await alice.connect({ ...config, name: 'Alice', cosmetic: { head: 'Emma' }, gamemode: 'survival' })
    const initialInfo = await aliceInfo
    assert.match(initialInfo.worldSeed, /^future-/)
    assert.deepEqual(initialInfo.spawn, [0.5, 100, 0.5])

    await bob.connect({ ...config, name: 'Bob', cosmetic: { head: 'Sanjay' } })
    await until(() => alice.players.has(bob.sessionId) && bob.players.has(alice.sessionId), 'replicated app player records')
    assert.equal(alice.players.get(bob.sessionId).name, 'Bob')
    assert.equal(alice.players.get(bob.sessionId).cosmetic.head, 'Sanjay')
    assert.equal(bob.players.get(alice.sessionId).cosmetic.head, 'Emma')
    assert.equal(bob.players.get(alice.sessionId).gamemode, 'survival')

    bob.send('move', { pos: [0.5, 103.4, 0.5], heading: 0, pitch: 0, flying: true })
    await until(() => alice.players.get(bob.sessionId)?.flying === true, 'Creative flight replication')
    assert.ok(alice.players.get(bob.sessionId).pos[1] > 103.3)

    const survivalCorrection = nextEvent(alice, 'teleport')
    alice.send('move', { pos: [0.5, 103.4, 0.5], heading: 0, pitch: 0, flying: true })
    assert.deepEqual((await survivalCorrection).pos, [0.5, 100, 0.5])
    assert.equal(bob.players.get(alice.sessionId).flying, false)

    const chat = nextEvent(bob, 'chat')
    alice.sendChat('hello from the actual app adapter')
    assert.deepEqual(await chat, { id: alice.sessionId, name: 'Alice', message: 'hello from the actual app adapter' })

    alice.send('move', { pos: [0.5, 100, 1], heading: 0.3, pitch: 0.1 })
    await until(() => Math.abs(bob.players.get(alice.sessionId)?.pos?.[2] - 1) < 0.001, 'movement state update')

    const blockUpdate = nextEvent(bob, 'blocks')
    alice.sendBlockChange([0, 99, 1], 5)
    const blockData = await blockUpdate
    assert.equal(blockData.toBlock, 5)
})
