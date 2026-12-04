/**
 * Persistence layer for the CodeMap plugin.
 *
 * Everything the plugin produces lives under `<repo>/<outputDir>`:
 *
 *   codemap_plan.yaml       the human-editable page plan
 *   meta/codemap.json      the full metadata document (per design §5.9.2)
 *   meta/index.json         the lightweight index used by `codemap_search`
 *   meta/version.json       generator/runtime bookkeeping
 *   content/<lang>/**       the generated pages
 *   knowledge/<lang>/*.md   the generated knowledge cards
 */
import { isAbsolute, join, relative } from 'node:path'
import { hashEntries, nowIso, toPosix, uniq } from './util.js'
import { parseYaml } from './yaml.js'
import { PLUGIN_VERSION } from './version.js'

export const SCHEMA_VERSION = 1
export const GENERATOR_NAME = 'dsh-plugin-codemap'
export const GENERATOR_VERSION = PLUGIN_VERSION

/** Resolve the output directory of a repository (absolute native path). */
export function resolveOutputDir(root, outputDir = '.dsh/codemap') {
  if (!outputDir) return root
  if (isAbsolute(outputDir)) return outputDir
  const parts = toPosix(outputDir).split('/').filter((part) => part && part !== '.')
  return join(root, ...parts)
}

/** Every path the plugin writes to, for one repository and one language. */
export function layoutFor(root, outputDir = '.dsh/codemap', language = 'zh') {
  const base = resolveOutputDir(root, outputDir)
  if (!['zh', 'en'].includes(language)) throw new Error('不支持的语言')
  const metaDir = language === 'zh' ? join(base, 'meta') : join(base, 'meta', language)
  return {
    base,
    metaDir,
    contentDir: join(base, 'content', language),
    knowledgeDir: join(base, 'knowledge', language),
    planPath: join(base, 'codemap_plan.yaml'),
    // The pre-0.12 file name, still read when the new one is absent.
    legacyPlanPath: join(base, 'wiki_plan.yaml'),
    metaPath: join(metaDir, 'codemap.json'),
    indexPath: join(metaDir, 'index.json'),
    versionPath: join(metaDir, 'version.json'),
  }
}

/** Express an absolute path relative to the repository root, POSIX style. */
export function repoRelative(root, absPath) {
  const rel = relative(root, absPath)
  if (!rel) return '.'
  return toPosix(rel)
}

/** Read a JSON file, returning `null` when it is missing or unparsable. */
export async function readJsonFile(fs, absPath) {
  const text = await fs.readFile(absPath)
  if (text == null) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/** Write a JSON file with stable formatting. */
export async function writeJsonFile(fs, absPath, value, options = {}) {
  await fs.writeFile(absPath, `${JSON.stringify(value, null, 2)}\n`, options)
}

/** Normalise one page entry of `meta/codemap.json`. */
export function normalizePageMeta(page) {
  return {
    id: page.id,
    title: page.title,
    path: page.path,
    parent: page.parent ?? null,
    goal: page.goal ?? '',
    status: page.status ?? 'draft',
    sources: {
      globs: page.sources?.globs ?? [],
      files: page.sources?.files ?? [],
      symbols: page.sources?.symbols ?? [],
      routes: page.sources?.routes ?? [],
      configKeys: page.sources?.configKeys ?? [],
    },
    hashes: {
      inputs: page.hashes?.inputs ?? null,
      output: page.hashes?.output ?? null,
    },
    citations: page.citations ?? [],
    confidence: page.confidence ?? 'medium',
    generatedAt: page.generatedAt ?? nowIso(),
  }
}

/** Build the `meta/codemap.json` document (design §5.9.2). */
export function buildMetadata({ generatedAt, repo = {}, plan = {}, pages = [], cards = [], stats = {} } = {}) {
  return {
    schemaVersion: SCHEMA_VERSION,
    generator: { name: GENERATOR_NAME, version: GENERATOR_VERSION },
    repo: {
      head: repo.head ?? null,
      branch: repo.branch ?? null,
      dirty: Boolean(repo.dirty),
      fileCount: repo.fileCount ?? 0,
      loc: repo.loc ?? 0,
      languages: repo.languages ?? {},
    },
    plan: {
      template: plan.template ?? 'architecture',
      audience: plan.audience ?? 'engineering',
      pageCount: pages.length,
    },
    pages: pages.map(normalizePageMeta),
    cards: cards.map((card) => ({
      id: card.id,
      title: card.title,
      path: card.path ?? null,
      tags: card.tags ?? [],
      tag: card.tag ?? (card.tags ?? [])[0] ?? '',
      summary: card.summary ?? '',
      parent: card.parent ?? null,
      scope: card.scope ?? null,
      confidence: card.confidence ?? 'medium',
      sources: card.sources ?? [],
    })),
    stats: {
      modelCalls: stats.modelCalls ?? 0,
      tokensIn: stats.tokensIn ?? 0,
      tokensOut: stats.tokensOut ?? 0,
      durationMs: stats.durationMs ?? 0,
    },
    generatedAt: generatedAt ?? nowIso(),
  }
}

/** Build the lightweight `meta/index.json` used by the retrieval tools. */
export function buildIndexMeta(meta) {
  return {
    schemaVersion: SCHEMA_VERSION,
    generator: meta.generator,
    generatedAt: meta.generatedAt,
    pages: meta.pages.map((page) => ({
      id: page.id,
      title: page.title,
      path: page.path,
      parent: page.parent,
      goal: page.goal,
      status: page.status,
      keywords: uniq([...page.sources.symbols, ...page.sources.configKeys]),
      sources: page.sources.files,
      symbols: page.sources.symbols,
      confidence: page.confidence,
      generatedAt: page.generatedAt,
    })),
  }
}

/** Hash of the inputs a page was generated from. */
export function hashInputs(entries) {
  return hashEntries(entries ?? [])
}

/** Parse the YAML frontmatter of a generated page. */
export function parseFrontmatter(markdown) {
  if (typeof markdown !== 'string') return { data: {}, body: '' }
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(markdown)
  if (!match) return { data: {}, body: markdown }
  let data = {}
  try {
    data = parseYaml(match[1]) ?? {}
  } catch {
    data = {}
  }
  return { data, body: markdown.slice(match[0].length) }
}

/* ------------------------------------------------------------------ *
 * Read / write helpers                                               *
 * ------------------------------------------------------------------ */

export async function loadMetadata(fs, root, outputDir, language = 'zh') {
  const layout = layoutFor(root, outputDir, language)
  const candidates = [layout.metaPath, layout.metaPath + '.previous']
  if (language === 'en') {
    const legacy = layoutFor(root, outputDir).metaPath
    candidates.push(legacy, legacy + '.previous')
  }
  for (const path of candidates) {
    const meta = await readManifest(fs, path)
    const storedLanguage = meta?.language ?? meta?.pages[0]?.path?.match(/\/content\/(zh|en)\//)?.[1] ?? 'zh'
    if (meta && language === storedLanguage) return meta
  }
  return null
}

async function readManifest(fs, path) {
  const meta = await readJsonFile(fs, path)
  return meta?.schemaVersion === SCHEMA_VERSION && Array.isArray(meta.pages) && Array.isArray(meta.cards) ? meta : null
}

export async function saveMetadata(fs, root, outputDir, meta, language = 'zh', signal) {
  const layout = layoutFor(root, outputDir, language)
  // A provider may truncate before reporting a failed write. Readers can
  // still select the previous complete manifest, including after a restart.
  const previous = await readManifest(fs, layout.metaPath)
  if (previous) await writeJsonFile(fs, layout.metaPath + '.previous', previous, { workspaceRoot: root })
  if (signal?.aborted) throw new Error('生成已被用户取消。')
  await writeJsonFile(fs, layout.metaPath, meta, { workspaceRoot: root })
}

export async function publishMetadata(fs, root, outputDir, meta, language, signal) {
  if (signal?.aborted) throw new Error('生成已被用户取消。')
  if (language === 'zh') {
    const english = await loadMetadata(fs, root, outputDir, 'en')
    if (english && !english.language) {
      await saveMetadata(fs, root, outputDir, { ...english, language: 'en' }, 'en', signal)
    }
  }
  await saveMetadata(fs, root, outputDir, meta, language, signal)
}

export async function loadIndex(fs, root, outputDir, language = 'zh') {
  const meta = await loadMetadata(fs, root, outputDir, language)
  return readJsonFile(fs, layoutFor(root, meta?.snapshotDir ?? outputDir).indexPath)
}

export async function saveIndex(fs, root, outputDir, index) {
  const layout = layoutFor(root, outputDir)
  await writeJsonFile(fs, layout.indexPath, index, { workspaceRoot: root })
}

export async function loadVersion(fs, root, outputDir, language = 'zh') {
  const meta = await loadMetadata(fs, root, outputDir, language)
  return readJsonFile(fs, layoutFor(root, meta?.snapshotDir ?? outputDir).versionPath)
}

export async function saveVersion(fs, root, outputDir, value) {
  const layout = layoutFor(root, outputDir)
  await writeJsonFile(fs, layout.versionPath, value, { workspaceRoot: root })
}

export async function loadPlanText(fs, root, outputDir) {
  const layout = layoutFor(root, outputDir)
  const current = await fs.readFile(layout.planPath)
  if (typeof current === 'string' && current.trim()) return current
  // Plans written before the 0.12 rename live in `wiki_plan.yaml`.
  return fs.readFile(layout.legacyPlanPath)
}

export async function savePlanText(fs, root, outputDir, text) {
  const layout = layoutFor(root, outputDir)
  await fs.writeFile(layout.planPath, text, { workspaceRoot: root })
}

export function safeArtifactPath(base, path) {
  if (typeof path !== 'string' || /[\\:\x00-\x1f]/.test(path)
    || path.split('/').some(part => !part || part === '.' || part === '..' || /[. ]$/.test(part))) {
    throw new Error('无效的产物相对路径')
  }
  return join(base, ...path.split('/'))
}

/** Write one generated page below `content/<language>/`. */
export async function savePageFile(fs, { root, outputDir, language, relativePath, markdown }) {
  const layout = layoutFor(root, outputDir, language)
  const abs = safeArtifactPath(layout.contentDir, relativePath)
  await fs.writeFile(abs, markdown, { workspaceRoot: root })
  return { path: repoRelative(root, abs), abs }
}

/** Read one generated page below `content/<language>/`. */
export async function readPageFile(fs, { root, outputDir, language, relativePath }) {
  const layout = layoutFor(root, outputDir, language)
  const abs = safeArtifactPath(layout.contentDir, relativePath)
  const markdown = await fs.readFile(abs)
  if (markdown == null) return null
  return { path: repoRelative(root, abs), abs, markdown }
}

/** Write one knowledge card below `knowledge/<language>/`. */
export async function saveCardFile(fs, { root, outputDir, language, relativePath, markdown }) {
  const layout = layoutFor(root, outputDir, language)
  const abs = safeArtifactPath(layout.knowledgeDir, relativePath)
  await fs.writeFile(abs, markdown, { workspaceRoot: root })
  return { path: repoRelative(root, abs), abs }
}

/** List every page recorded in `meta/codemap.json` for one language. */
export function pagesOfLanguage(meta, language) {
  if (!meta || !Array.isArray(meta.pages)) return []
  const prefix = `.dsh/codemap/content/${language}/`
  return meta.pages.filter((page) => {
    const path = page.path ?? ''
    return path.includes(`/content/${language}/`) || path.startsWith(`content/${language}/`)
  })
}
