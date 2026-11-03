/**
 * Concatenate `client/*.js` into the single `client.js` the host serves.
 *
 * The plugin keeps its "no build step to install" promise: the generated
 * bundle is committed, and this script is only needed while developing the
 * browser half. Splitting the source keeps the panel maintainable without
 * introducing a bundler, a module loader or a dependency.
 *
 * The concatenation rule itself lives in `src/client-bundle.js`, so the
 * `/codemap doctor` self-check can rebuild the bundle in memory and tell
 * whether the committed `client.js` is stale without running this script.
 *
 * Usage:
 *   node scripts/build-client.mjs          # regenerate client.js
 *   node scripts/build-client.mjs --check  # fail when client.js is stale
 */
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import {
  buildClientSource,
  clientBundleSyntaxError,
  clientPartNames,
  sameClientSource,
  PLUGIN_ROOT,
  CLIENT_BUNDLE_FILENAME,
} from '../src/client-bundle.js'

const outputPath = join(PLUGIN_ROOT, CLIENT_BUNDLE_FILENAME)
const checkOnly = process.argv.includes('--check')

const parts = await clientPartNames()
const source = await buildClientSource(parts)

// Compile without executing: a syntax error must fail the build, not the panel.
const syntaxError = clientBundleSyntaxError(source)
if (syntaxError) {
  console.error(`client bundle has a syntax error: ${syntaxError.message}`)
  process.exit(1)
}

if (checkOnly) {
  const current = await readFile(outputPath, 'utf8')
  if (!sameClientSource(current, source)) {
    console.error('client.js is stale; run `node scripts/build-client.mjs`')
    process.exit(1)
  }
  console.log(`client.js is up to date (${parts.length} parts)`)
  process.exit(0)
}

await writeFile(outputPath, source)
console.log(`client.js rebuilt from ${parts.length} parts (${source.length} bytes)`)
