import fs from 'node:fs'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

const base = process.env.VITE_BASE_PATH || '/'

const WORKBOX_RUNTIME_PACKAGES = [
  'workbox-core',
  'workbox-precaching',
  'workbox-routing',
  'workbox-strategies',
]

/**
 * Automatically collects full LICENSE texts for all bundled runtime packages
 * (direct + transitive production dependencies and Workbox SW runtime) and
 * emits dist/THIRD_PARTY_LICENSES.txt with a standard banner comment in JS chunks.
 */
function thirdPartyLicensesPlugin(): Plugin {
  const rootDir = process.cwd()

  function collectRuntimePackages(): string[] {
    const rootPkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>
    }
    const visited = new Set<string>()
    const queue = [...Object.keys(rootPkg.dependencies ?? {}), ...WORKBOX_RUNTIME_PACKAGES]

    while (queue.length > 0) {
      const name = queue.shift()!
      if (visited.has(name)) continue
      const pkgPath = path.join(rootDir, 'node_modules', name, 'package.json')
      if (!fs.existsSync(pkgPath)) continue
      visited.add(name)

      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
        dependencies?: Record<string, string>
      }
      for (const dep of Object.keys(pkg.dependencies ?? {})) {
        if (!visited.has(dep)) queue.push(dep)
      }
    }

    return Array.from(visited).sort()
  }

  function buildLicenseDocument(): string {
    const sections: string[] = [
      'WatchMeter — Third-Party Software Licenses',
      '==========================================',
      'This file contains the license notices for third-party open-source packages',
      'bundled in the WatchMeter web application.',
      '',
    ]

    for (const name of collectRuntimePackages()) {
      const pkgDir = path.join(rootDir, 'node_modules', name)
      const pkg = JSON.parse(fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8')) as {
        version?: string
        license?: string
        homepage?: string
      }
      const licenseFile = fs
        .readdirSync(pkgDir)
        .find((f) => /^licen[cs]e(\.(md|txt))?$/i.test(f))
      const licenseText = licenseFile
        ? fs.readFileSync(path.join(pkgDir, licenseFile), 'utf8').trim()
        : `License: ${pkg.license ?? 'Unknown'}`

      sections.push('------------------------------------------------------------------------')
      sections.push(`${name}@${pkg.version ?? 'unknown'} (${pkg.license ?? 'Unknown'})`)
      if (pkg.homepage) sections.push(pkg.homepage)
      sections.push('')
      sections.push(licenseText)
      sections.push('')
    }

    sections.push('------------------------------------------------------------------------')
    sections.push('Web Fonts (loaded via Google Fonts)')
    sections.push('Inter — SIL Open Font License 1.1 (https://fonts.google.com/specimen/Inter)')
    sections.push(
      'JetBrains Mono — SIL Open Font License 1.1 (https://fonts.google.com/specimen/JetBrains+Mono)',
    )
    sections.push('')

    return sections.join('\n')
  }

  return {
    name: 'watchmeter-third-party-licenses',
    apply: 'build',
    generateBundle(_options, bundle) {
      this.emitFile({
        type: 'asset',
        fileName: 'THIRD_PARTY_LICENSES.txt',
        source: buildLicenseDocument(),
      })

      for (const item of Object.values(bundle)) {
        if (item.type === 'chunk' && item.fileName.endsWith('.js')) {
          item.code = `/*! For license information please see ${base}THIRD_PARTY_LICENSES.txt */\n${item.code}`
        }
      }
    },
  }
}

export default defineConfig({
  base,
  plugins: [
    react(),
    thirdPartyLicensesPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'favicon.svg',
        'icons/icon-192.png',
        'icons/icon-512.png',
        'icons/icon-maskable-512.png',
      ],
      manifest: {
        name: 'WatchMeter — Watch Accuracy Tracker',
        short_name: 'WatchMeter',
        description:
          'Measure and track wristwatch accuracy against NTP reference time with tap-at-12 logging, run baselines, and rate charts.',
        theme_color: '#0e1116',
        background_color: '#0e1116',
        display: 'standalone',
        orientation: 'portrait',
        start_url: base,
        scope: base,
        icons: [
          {
            src: 'icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: 'icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2,txt}'],
        // Never cache live time sync endpoints
        runtimeCaching: [],
      },
    }),
  ],
})
