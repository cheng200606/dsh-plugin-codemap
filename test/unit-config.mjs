/**
 * Unit test for the plugin configuration.
 *
 * The configuration is the only surface a user can touch, so its contract is
 * worth asserting directly instead of only through the end-to-end suite:
 *
 *   1. every option has a default and a description — a configuration the
 *      harness cannot explain is a configuration nobody changes;
 *   2. `normalizeConfig` keeps valid values, clamps out-of-range numbers and
 *      falls back to the default when the value is unusable;
 *   3. unknown keys are ignored, so a patch row written for an older release
 *      still loads.
 *
 * The options that no code reads were removed in v0.13 (`concurrency` and
 * `autoUpdate`): a knob that does nothing is a lie, and the test keeps them
 * gone.
 *
 * Run with:  node test/unit-config.mjs
 */
import assert from 'node:assert/strict'

import { Config, DEFAULT_CONFIG, normalizeConfig } from '../src/config.js'

/** The options the plugin exposes, with their default value. */
const EXPECTED_DEFAULTS = {
  outputDir: '.dsh/codemap',
  maxFiles: 8000,
  maxPages: 24,
  maxFileBytes: 524288,
  defaultLanguage: 'zh',
  defaultTemplate: 'architecture',
  citationThreshold: 0.95,
  maxSearchPages: 40,
  cacheTtlMs: 5000,
  maxConcurrentReads: 3,
  clientBundleCheck: true,
  panelFallbackPage: true,
}

/* ------------------------------------------------------------------ *
 * Checks                                                              *
 * ------------------------------------------------------------------ */

const checks = []

/**
 * Register one check.
 *
 * @param {string} name - What the check proves.
 * @param {() => Promise<void> | void} fn - The check body.
 */
function check(name, fn) {
  checks.push({ name, fn })
}

check('the configuration exposes exactly the documented options', async () => {
  assert.deepEqual(Object.keys(DEFAULT_CONFIG).sort(), Object.keys(EXPECTED_DEFAULTS).sort(), 'the option set is the documented one')
  for (const [key, value] of Object.entries(EXPECTED_DEFAULTS)) {
    assert.equal(DEFAULT_CONFIG[key], value, `the default of ${key} is the documented one`)
  }
})

check('every option carries a description the harness can show', async () => {
  for (const [key, child] of Object.entries(Config.dict)) {
    const description = child.meta?.description
    assert.equal(typeof description, 'string', `${key} must carry a description`)
    assert.ok(description.trim().length > 0, `${key} must carry a non-empty description`)
  }
})

check('the removed options are gone', async () => {
  assert.ok(!Object.hasOwn(Config.dict, 'concurrency'), 'the reserved concurrency option is gone')
  assert.ok(!Object.hasOwn(Config.dict, 'autoUpdate'), 'the unread autoUpdate option is gone')
  assert.ok(!Object.hasOwn(DEFAULT_CONFIG, 'concurrency'))
  assert.ok(!Object.hasOwn(DEFAULT_CONFIG, 'autoUpdate'))
})

check('the fallback page option describes the route it registers', async () => {
  assert.ok(
    Config.dict.panelFallbackPage.meta.description.includes('/api/codemap/app'),
    'the description names the route the option really controls',
  )
})

check('a valid configuration survives normalisation', async () => {
  const config = normalizeConfig({
    outputDir: '.wiki/map',
    maxFiles: 120,
    maxPages: 8,
    defaultLanguage: 'en',
    defaultTemplate: 'overview',
    citationThreshold: 0.8,
    maxSearchPages: 10,
    cacheTtlMs: 1000,
    maxConcurrentReads: 2,
    clientBundleCheck: false,
    panelFallbackPage: false,
  })
  assert.equal(config.outputDir, '.wiki/map')
  assert.equal(config.maxFiles, 120)
  assert.equal(config.maxPages, 8)
  assert.equal(config.defaultLanguage, 'en')
  assert.equal(config.defaultTemplate, 'overview')
  assert.equal(config.citationThreshold, 0.8)
  assert.equal(config.maxSearchPages, 10)
  assert.equal(config.cacheTtlMs, 1000)
  assert.equal(config.maxConcurrentReads, 2)
  assert.equal(config.clientBundleCheck, false)
  assert.equal(config.panelFallbackPage, false)
})

check('an empty configuration becomes the defaults', async () => {
  assert.deepEqual(normalizeConfig({}), DEFAULT_CONFIG)
  assert.deepEqual(normalizeConfig(null), DEFAULT_CONFIG)
  assert.deepEqual(normalizeConfig('not an object'), DEFAULT_CONFIG)
})

check('an out-of-range number is clamped instead of rejected', async () => {
  const config = normalizeConfig({ maxFiles: 0, maxPages: 100000, cacheTtlMs: 10 ** 9, maxConcurrentReads: 99 })
  assert.equal(config.maxFiles, 1, 'the lower bound is enforced')
  assert.equal(config.maxPages, 200, 'the upper bound is enforced')
  assert.equal(config.cacheTtlMs, 600000, 'the upper bound is enforced')
  assert.equal(config.maxConcurrentReads, 8, 'the upper bound is enforced')
})

check('an unusable value falls back to the default', async () => {
  const config = normalizeConfig({ maxFiles: 'many', defaultLanguage: 'fr', clientBundleCheck: 'yes' })
  assert.equal(config.maxFiles, DEFAULT_CONFIG.maxFiles)
  assert.equal(config.defaultLanguage, DEFAULT_CONFIG.defaultLanguage)
  assert.equal(config.clientBundleCheck, DEFAULT_CONFIG.clientBundleCheck)
})

check('an unknown key is ignored instead of breaking the load', async () => {
  const config = normalizeConfig({ concurrency: 8, autoUpdate: true, somethingElse: 1 })
  assert.equal(Object.hasOwn(config, 'concurrency'), false, 'the removed key is not resurrected')
  assert.equal(Object.hasOwn(config, 'autoUpdate'), false)
  assert.equal(Object.hasOwn(config, 'somethingElse'), false)
  assert.equal(config.outputDir, DEFAULT_CONFIG.outputDir)
})

check('the output directory is normalised to a POSIX path', async () => {
  const config = normalizeConfig({ outputDir: '.dsh\\codemap' })
  assert.equal(config.outputDir, '.dsh/codemap')
})

/* ------------------------------------------------------------------ *
 * Runner                                                              *
 * ------------------------------------------------------------------ */

async function main() {
  let failures = 0
  for (const { name, fn } of checks) {
    try {
      await fn()
      console.log(`  PASS  ${name}`)
    } catch (error) {
      failures += 1
      console.log(`  FAIL  ${name}`)
      console.log(`        ${error?.stack ?? error}`)
    }
  }
  if (failures === 0) console.log('\nAll config checks passed.')
  else console.log(`\n${failures} check(s) failed.`)
  process.exit(failures === 0 ? 0 : 1)
}

await main()
