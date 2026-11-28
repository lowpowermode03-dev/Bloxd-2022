/**
 * Shared headless-Chromium setup for the browser tests.
 *
 * `@sparticuz/chromium` ships a Chromium binary built for Amazon Linux, plus a
 * brotli-compressed tarball of the shared libraries it needs (NSS/NSPR et al).
 * On a generic Linux box those libs aren't installed, so unpack them next to the
 * binary and point LD_LIBRARY_PATH at them.
 */

import { brotliDecompressSync } from 'node:zlib'
import { execFileSync } from 'node:child_process'
import { mkdirSync, existsSync, readdirSync, writeFileSync, rmSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import chromium from '@sparticuz/chromium'

const require = createRequire(import.meta.url)

const LIB_DIR = join(tmpdir(), 'bloxd-chromium-libs')

function unpackLibs() {
    if (existsSync(LIB_DIR) && readdirSync(LIB_DIR).length) return LIB_DIR
    // package.json isn't in the package's exports map, so resolve the entry
    // point and walk up to the package root instead.
    const candidates = [join(process.cwd(), 'node_modules', '@sparticuz', 'chromium', 'bin')]
    try {
        let dir = dirname(require.resolve('@sparticuz/chromium'))
        for (let i = 0; i < 6; i++) {
            candidates.push(join(dir, 'bin'))
            dir = dirname(dir)
        }
    } catch { /* fall back to the cwd guess */ }
    const binDir = candidates.find(existsSync)
    if (!binDir) return null

    // Prefer the newer runtime bundle; fall back to the older one.
    const archives = ['al2023.tar.br', 'al2.tar.br', 'aws.tar.br']
        .map(f => join(binDir, f)).filter(existsSync)
    if (!archives.length) return null

    mkdirSync(LIB_DIR, { recursive: true })
    for (const archive of archives) {
        const tarPath = join(LIB_DIR, 'payload.tar')
        try {
            writeFileSync(tarPath, brotliDecompressSync(require('node:fs').readFileSync(archive)))
            execFileSync('tar', ['-xf', tarPath, '-C', LIB_DIR], { stdio: 'ignore' })
            rmSync(tarPath, { force: true })
        } catch { /* best effort -- launch will report what's missing */ }
    }
    return LIB_DIR
}

/** Prepare env + args and return a Playwright launch config. */
export async function launchOptions(extraArgs = []) {
    const root = unpackLibs()
    // executablePath() unpacks the binary and may itself set LD_LIBRARY_PATH,
    // so resolve it first and prepend our lib dirs afterwards.
    const executablePath = await chromium.executablePath()
    const dirs = []
    if (root) {
        for (const d of [join(root, 'lib'), root]) if (existsSync(d)) dirs.push(d)
    }
    if (dirs.length) {
        process.env.LD_LIBRARY_PATH = [...dirs, process.env.LD_LIBRARY_PATH].filter(Boolean).join(':')
    }
    return {
        executablePath,
        headless: true,
        args: [
            ...chromium.args,
            '--use-gl=angle',
            '--use-angle=swiftshader',
            '--enable-unsafe-swiftshader',
            '--no-sandbox',
            '--disable-dev-shm-usage',
            ...extraArgs,
        ],
    }
}
