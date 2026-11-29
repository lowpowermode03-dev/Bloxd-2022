import { Server } from '@colyseus/core'
import { WebSocketTransport } from '@colyseus/ws-transport'
import { WorldRoom } from './rooms/WorldRoom.js'

const host = process.env.HOST || '0.0.0.0'
const port = Number(process.env.PORT || 2567)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be a valid TCP port')

const gameServer = new Server({
    greet: false,
    transport: new WebSocketTransport({
        pingInterval: 10_000,
        pingMaxRetries: 3,
        maxPayload: 64 * 1024,
    }),
})

// The independent reconstruction currently offers a persistent Classic sandbox.
// Add a lobby only when its own mode rules are implemented and tested.
gameServer.define('classic', WorldRoom, { lobby: 'classic' })

await gameServer.listen(port, host)
console.log(`[game-server] Colyseus listening on ${host}:${port}; lobby=classic`)

const shutdown = async (signal) => {
    console.log(`[game-server] received ${signal}; saving worlds and shutting down`)
    await gameServer.gracefullyShutdown(false)
    process.exit(0)
}
process.once('SIGINT', () => shutdown('SIGINT'))
process.once('SIGTERM', () => shutdown('SIGTERM'))
