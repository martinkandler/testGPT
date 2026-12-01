import { defineConfig } from 'vite'
import packageInfo from './package.json'
import release from './release.json'

if (!/^\d+\.\d+\.\d+$/.test(release.version) || packageInfo.version !== release.version) {
  throw new Error('Versionsnummern in package.json und release.json müssen übereinstimmen.')
}
export default defineConfig({
  base: './',
  plugins: [{
    name: 'release-file',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'release.json', source: JSON.stringify(release, null, 2) + '\n' })
    },
  }],
  build: {
    target: 'safari16.4',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/dexie/') || id.includes('/zod/')) return 'local-data'
          if (id.includes('/pdfjs-dist/')) return 'pdf-viewer'
          if (id.includes('/pdf-lib/') || id.includes('/@pdf-lib/') || id.includes('/pako/')) return 'pdf-export'
        },
      },
    },
  },
})
