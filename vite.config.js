import { defineConfig } from 'vite'

export default defineConfig({
    base: './',
    server: {
        host: '0.0.0.0',
        port: 8080,
        strictPort: true,
        // the sandbox preview proxies through an *.e2b.app host
        allowedHosts: true,
        hmr: false,
        watch: { ignored: ['**/inspiration/**', '**/screenshots/**'] },
    },
    preview: {
        host: '0.0.0.0',
        port: 8080,
        allowedHosts: true,
    },
    // Only the real entry point -- otherwise Vite also scans the unzipped
    // archive's HTML and trips over its bundled scripts.
    optimizeDeps: { entries: ['index.html'] },
    build: {
        target: 'es2020',
        outDir: 'dist',
        chunkSizeWarningLimit: 1600,
        rollupOptions: {
            output: {
                manualChunks: (id) => (id.includes('@babylonjs') ? 'babylon' : undefined),
            },
        },
    },
})
