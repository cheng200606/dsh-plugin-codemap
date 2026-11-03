/**
 * Guard the facts the documentation and the UI claim.
 *
 * The plugin drifted for several releases because every fact was written by
 * hand: the docs kept the pre-rename command (`/wiki`), the route count stayed
 * at 11 while the code registered 12, the test counters stayed at 35 while the
 * suite ran 36, and the README advertised an install path the host does not
 * use. This script turns those facts into a gate:
 *
 *   1. forbidden identifiers — the names the v0.12 rename removed;
 *   2. live facts — counters and versions computed from the source tree and
 *      compared against what the documents claim;
 *   3. version strings — every version mentioned in a current document must be
 *      the current version or a version the changelog knows.
 *
 * Usage:
 *   node scripts/check-docs.mjs            # fail when a fact drifted
 *   node scripts/check-docs.mjs --verbose  # also list the checked files
 *
 * Exit code 0 = every fact holds, 1 = at least one fact drifted.
 */
import { readdir, readFile } from 'node:fs/promises'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const verbose = process.argv.includes('--verbose')

/** Directories that never contain documentation. */
const SKIP_DIRS = new Set(['.git', 'node_modules', '.dsh', '.qoder', '.workbuddy', 'artifacts'])

/** Generated files and the guard itself: their sources are scanned instead. */
const SKIP_FILES = new Set(['client.js', 'check-docs.mjs'])

/** The file extensions the guard reads. */
const SCAN_EXT = new Set(['.md', '.js', '.mjs', '.json', '.yml'])

/**
 * The documents that describe the product as it is today.
 *
 * Everything here must state the current names, counters and versions. The
 * historical documents below are exempt: they record what earlier releases
 * said, and rewriting that history would be a lie.
 */
const CURRENT_DOCS = new Set([
  'README.md',
  'AGENTS.md',
  '迭代方案.md',
  'docs/technical-reference.md',
  'docs/project-overview.md',
  'docs/panel-and-competitive-analysis.md',
  'docs/publishing.md',
  'docs/release-checklist.md',
  'docs/quality-scorecard.md',
])

/** The documents that intentionally keep the old names and the old counters. */
const HISTORY_DOCS = new Set([
  'CHANGELOG.md',
  'docs/delivery-report.md',
  'docs/review-v0.10.md',
  'docs/v0.11-closeout.md',
  'docs/research-qoder-repo-wiki.md',
])

/**
 * The forbidden identifiers.
 *
 * `allow` lists the places where an occurrence is legitimate. Each entry is
 * `{ file, mustMatch }`: the line has to contain `mustMatch` (a word such as
 * 「兼容」 or 「历史」) to be excused, so an exception survives line shifts.
 */
const FORBIDDEN = [
  {
    id: 'old-slash-command',
    description: '斜杠命令在 v0.12 已从 /wiki 改名为 /codemap',
    pattern: /(?<![\w-])\/wiki(?![\w-])/g,
    allow: [
      { file: 'AGENTS.md', mustMatch: /Rename map|历史|旧|曾|legacy|v0\.\d/i },
      { file: 'docs/delivery-report.md', mustMatch: /历史|旧|曾|legacy|v0\.\d/i },
      { file: 'docs/review-v0.10.md', mustMatch: /历史|旧|曾|legacy|v0\.\d/i },
      { file: 'docs/v0.11-closeout.md', mustMatch: /历史|旧|曾|legacy|v0\.\d/i },
      // The e2e suite writes a deliberately drifted README to prove the guard
      // fires; that fixture is the one place the old name must survive.
      { file: 'test/local-e2e.mjs', mustMatch: /Run \/wiki to build the map/ },
    ],
  },
  {
    id: 'old-tool-names',
    description: '模型工具在 v0.12 已从 wiki_* 改名为 codemap_*',
    pattern: /\bwiki_(?:search|read|generate|status)\b/g,
    allow: [
      { file: 'docs/delivery-report.md', mustMatch: /历史|旧|曾|legacy|v0\.\d/i },
      { file: 'docs/review-v0.10.md', mustMatch: /历史|旧|曾|legacy|v0\.\d/i },
      { file: 'docs/v0.11-closeout.md', mustMatch: /历史|旧|曾|legacy|v0\.\d/i },
    ],
  },
  {
    id: 'old-plan-file',
    description: '规划文件在 v0.12 已从 wiki_plan.yaml 改名为 codemap_plan.yaml',
    pattern: /\bwiki_plan\.yaml\b/g,
    allow: [
      { file: 'AGENTS.md', mustMatch: /Rename map|兼容|旧名|legacy/i },
      { file: 'src/store.js', mustMatch: /兼容|旧名|legacy|rename|before/i },
      { file: 'docs/technical-reference.md', mustMatch: /兼容|旧名|legacy/i },
      { file: 'docs/delivery-report.md', mustMatch: /历史|旧|曾|legacy|v0\.\d/i },
      { file: 'docs/review-v0.10.md', mustMatch: /历史|旧|曾|legacy|v0\.\d/i },
      { file: 'docs/v0.11-closeout.md', mustMatch: /历史|旧|曾|legacy|v0\.\d/i },
    ],
  },
  {
    id: 'old-output-dir',
    description: '导出目录在 v0.12 已从 .qoder/repowiki 改名为 .qoder/codemap',
    pattern: /\.qoder\/repowiki\b/g,
    allow: [],
  },
  {
    id: 'wrong-install-command',
    description: 'DSH 插件的安装命令是 dsh plugin add，不是 npm install -g',
    pattern: /npm install -g dsh-plugin-codemap/g,
    allow: [],
  },
  {
    id: 'no-engines-claim',
    description: 'package.json 已声明 engines.dsh，文档不得再说「不声明」',
    pattern: /不声明\s*`?engines\.dsh`?/g,
    allow: [],
  },
]

/**
 * The contexts where a version number means "a version of this plugin".
 *
 * A bare `4.0.5` may name Cordis, and `127.0.0.1` is an address, so the guard
 * only reads a version out of the places that talk about this package.
 */
const VERSION_CONTEXTS = [
  { id: 'repo-version', pattern: /(?:当前版本|仓库版本|version)\D{0,16}(\d+\.\d+\.\d+)/g, kind: 'repo' },
  { id: 'published-version', pattern: /(?:已发布|最新发布|npm\s*latest|published)\D{0,20}(\d+\.\d+\.\d+)/g, kind: 'published' },
  { id: 'tag-version', pattern: /\bv(\d+\.\d+\.\d+)\b/g, kind: 'tag' },
  { id: 'package-version', pattern: /dsh-plugin-codemap@(\d+\.\d+\.\d+)/g, kind: 'tag' },
]

/**
 * Lines that talk about a past release.
 *
 * A document that records what v0.11 looked like is allowed to say "5 条路由"
 * — that was true then. The guard only holds current documents to the current
 * facts, so a line that names an earlier release is skipped.
 */
const HISTORICAL_LINE = /v0\.(?:[0-9]|1[0-2])\b|历史|当时|旧版|旧命令|旧名/

/**
 * Compare two semantic versions.
 *
 * @param {string} left - The first version.
 * @param {string} right - The second version.
 * @returns {number} -1, 0 or 1.
 */
function compareVersions(left, right) {
  const a = left.split('.').map((part) => Number.parseInt(part, 10) || 0)
  const b = right.split('.').map((part) => Number.parseInt(part, 10) || 0)
  for (let index = 0; index < 3; index += 1) {
    if ((a[index] ?? 0) !== (b[index] ?? 0)) return (a[index] ?? 0) < (b[index] ?? 0) ? -1 : 1
  }
  return 0
}

/**
 * The recorded release state.
 *
 * The repository version and the published npm version are different things:
 * a release only reaches npm when somebody with credentials publishes it.
 * `docs/release-state.json` is the single place that records both, so the
 * documents cannot quietly claim a publish that never happened.
 */
async function releaseState() {
  try {
    return JSON.parse(await readFile(join(root, 'docs/release-state.json'), 'utf8'))
  } catch {
    return { repositoryVersion: null, npmPublishedVersion: null, npmPublishPending: false }
  }
}

/**
 * The live facts.
 *
 * `live` computes the truth from the source tree, `pattern` finds the number
 * the documents claim. A document that states the number in a different way
 * simply is not matched — the guard never guesses, it only compares what a
 * document says with what the code does.
 */
const FACTS = [
  {
    id: 'local-e2e.checks',
    description: 'test/local-e2e.mjs 的断言条数',
    live: async () => countChecks(join(root, 'test/local-e2e.mjs')),
    pattern: /local-e2e[^\n]{0,80}?(\d+)\s*项/g,
  },
  {
    id: 'ui-e2e.checks',
    description: 'test/ui-e2e.mjs 的断言条数',
    live: async () => countChecks(join(root, 'test/ui-e2e.mjs')),
    pattern: /ui-e2e[^\n]{0,80}?(\d+)\s*项/g,
  },
  {
    id: 'client-graph.checks',
    description: 'test/client-graph.mjs 的断言条数',
    live: async () => countChecks(join(root, 'test/client-graph.mjs')),
    pattern: /client-graph[^\n]{0,80}?(\d+)\s*项/g,
  },
  {
    id: 'unit-config.checks',
    description: 'test/unit-config.mjs 的断言条数',
    live: async () => countChecks(join(root, 'test/unit-config.mjs')),
    pattern: /unit-config[^\n]{0,80}?(\d+)\s*项/g,
  },
  {
    id: 'routes.total',
    description: '注册的面板路由总条数（含降级页）',
    live: async () => countMatches(join(root, 'src/routes.js'), /\badd\(\{/g),
    pattern: /(\d+)\s*条(?:注册)?路由/g,
  },
  {
    id: 'routes.data',
    description: '注册的数据路由条数（不含降级页）',
    live: async () => {
      const total = await countMatches(join(root, 'src/routes.js'), /\badd\(\{/g)
      // The standalone fallback page is the last route in the file; the other
      // ones carry the panel data contract.
      return total === null ? null : total - 1
    },
    pattern: /(\d+)\s*条数据(?:\s*Fetch)?\s*路由/g,
  },
  {
    id: 'tools.count',
    description: '模型工具数量',
    live: async () => {
      const source = await readOptional(join(root, 'src/tools.js'))
      if (source === null) return null
      const match = source.match(/TOOL_NAMES\s*=\s*\[([^\]]*)\]/)
      if (!match) return 0
      return match[1].split(',').filter((part) => part.trim() !== '').length
    },
    pattern: /(\d+)\s*个模型工具/g,
  },
  {
    id: 'client.parts',
    description: 'client/ 的源码分段数',
    live: async () => {
      try {
        return (await readdir(join(root, 'client'))).filter((name) => name.endsWith('.js')).length
      } catch {
        return null
      }
    },
    pattern: /(\d+)\s*个分段/g,
  },
  {
    id: 'config.keys',
    description: '可配置项数量',
    live: async () => countMatches(join(root, 'src/config.js'), /^\s{4}[a-zA-Z][a-zA-Z0-9]*:\s*(?:string|number|boolean|union)\(/gm),
    pattern: /(\d+)\s*个配置项/g,
  },
  {
    id: 'commands.subcommands',
    description: '/codemap 的子命令数量',
    live: async () => {
      const source = await readOptional(join(root, 'src/command.js'))
      if (source === null) return null
      const match = source.match(/SUBCOMMANDS\s*=\s*\[([^\]]*)\]/)
      if (!match) return 0
      return match[1].split(',').filter((part) => part.trim() !== '').length
    },
    pattern: /(\d+)\s*个子命令/g,
  },
  {
    id: 'modules.count',
    description: 'src/ 的模块数量',
    live: async () => {
      try {
        return (await readdir(join(root, 'src'))).filter((name) => name.endsWith('.js')).length
      } catch {
        return null
      }
    },
    pattern: /src\/[^\n]{0,16}?(\d+)\s*个模块/g,
  },
]

/** Count the top-level `check(` call sites of a suite. */
async function countChecks(path) {
  const source = await readOptional(path)
  if (source === null) return null
  return (source.match(/^\s*check\(/gm) ?? []).length
}

/** Count every match of a pattern in a file. */
async function countMatches(path, pattern) {
  const source = await readOptional(path)
  if (source === null) return null
  return (source.match(pattern) ?? []).length
}

/**
 * Read a file that may not exist.
 *
 * A fact that is computed from a file the tree does not have cannot be
 * compared, so it is skipped instead of crashing the gate.
 *
 * @param {string} path
 * @returns {Promise<string|null>}
 */
async function readOptional(path) {
  try {
    return await readFile(path, 'utf8')
  } catch {
    return null
  }
}

/** Walk the repository and collect the files the guard reads. */
async function collectFiles(dir, files = []) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') && entry.name !== '.github') continue
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue
      await collectFiles(join(dir, entry.name), files)
      continue
    }
    const ext = entry.name.slice(entry.name.lastIndexOf('.'))
    if (!SCAN_EXT.has(ext)) continue
    if (SKIP_FILES.has(entry.name)) continue
    files.push(join(dir, entry.name))
  }
  return files
}

/** The repository-relative POSIX path of a file. */
function repoPath(file) {
  return relative(root, file).split(sep).join('/')
}

/**
 * Every version a current document may mention.
 *
 * A version is legitimate when it is the version under development, a release
 * the changelog records, or a DeepSeek Harness release — the compatibility
 * matrix has to be able to name the host versions it supports.
 */
async function knownVersions(manifest) {
  const changelog = (await readOptional(join(root, 'CHANGELOG.md'))) ?? ''
  const versions = new Set()
  for (const match of changelog.matchAll(/\[(\d+\.\d+\.\d+)\]/g)) versions.add(match[1])
  for (const match of changelog.matchAll(/^##\s*\[?v?(\d+\.\d+\.\d+)\]?/gm)) versions.add(match[1])

  const host = new Set()
  for (const release of Object.keys(manifest.dsh?.compatibility?.dshReleases ?? {})) {
    host.add(release)
    const base = release.split('-')[0]
    if (base !== release) host.add(base)
  }
  for (const match of String(manifest.engines?.dsh ?? '').matchAll(/\d+\.\d+\.\d+/g)) {
    host.add(match[0])
  }
  for (const version of host) versions.add(version)
  return versions
}

async function main() {
  const manifestSource = await readOptional(join(root, 'package.json'))
  if (manifestSource === null) {
    console.error('docs facts drifted: package.json is missing')
    return 1
  }
  let manifest
  try {
    manifest = JSON.parse(manifestSource)
  } catch (error) {
    console.error(`docs facts drifted: package.json is not valid JSON (${error?.message ?? error})`)
    return 1
  }
  const files = await collectFiles(root)
  const problems = []
  let scanned = 0

  // The recorded release state has to match the repository it describes.
  const state = await releaseState()
  if (state.repositoryVersion && state.repositoryVersion !== manifest.version) {
    problems.push({
      kind: 'release-state',
      id: 'release-state.repository',
      file: 'docs/release-state.json',
      line: 1,
      text: `repositoryVersion: ${state.repositoryVersion}`,
      detail: `docs/release-state.json 写 ${state.repositoryVersion}，package.json 是 ${manifest.version}`,
    })
  }
  const marketSource = await readOptional(join(root, 'market/index.json'))
  if (marketSource) {
    try {
      const market = JSON.parse(marketSource)
      const marketEntry = (market.plugins ?? []).find((entry) => entry.name === 'dsh-plugin-codemap')
      const marketVersion = marketEntry?.versions?.at(-1)?.version
      if (marketVersion && state.npmPublishedVersion && marketVersion !== state.npmPublishedVersion) {
        problems.push({
          kind: 'release-state',
          id: 'release-state.market',
          file: 'market/index.json',
          line: 1,
          text: `market versions[${marketEntry.versions.length - 1}]: ${marketVersion}`,
          detail: `市场索引写 ${marketVersion}，已发布的 npm 版本是 ${state.npmPublishedVersion}（待发布期间必须与已发布版本一致）`,
        })
      }
    } catch (error) {
      problems.push({
        kind: 'release-state',
        id: 'release-state.market',
        file: 'market/index.json',
        line: 1,
        text: 'market/index.json',
        detail: `市场索引不是合法 JSON（${error?.message ?? error}）`,
      })
    }
  }

  for (const file of files) {
    const rel = repoPath(file)
    const isCurrent = CURRENT_DOCS.has(rel)
    const isHistory = HISTORY_DOCS.has(rel)
    if (isHistory) continue
    const source = await readFile(file, 'utf8')
    const lines = source.split('\n')
    scanned += 1
    if (verbose) console.log(`  scan ${rel}`)

    // 1. forbidden identifiers
    for (const rule of FORBIDDEN) {
      for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index]
        rule.pattern.lastIndex = 0
        if (!rule.pattern.test(line)) continue
        const excuse = rule.allow.find((entry) => entry.file === rel && entry.mustMatch.test(line))
        if (excuse) continue
        problems.push({
          kind: 'forbidden',
          id: rule.id,
          file: rel,
          line: index + 1,
          text: line.trim(),
          detail: rule.description,
        })
      }
    }

    // 2. live facts — only the documents that describe the product today
    if (isCurrent) {
      for (const fact of FACTS) {
        const expected = await fact.live()
        if (expected === null) continue
        for (let index = 0; index < lines.length; index += 1) {
          const line = lines[index]
          if (HISTORICAL_LINE.test(line)) continue
          fact.pattern.lastIndex = 0
          let match
          while ((match = fact.pattern.exec(line)) !== null) {
            const claimed = Number(match[1])
            if (claimed !== expected) {
              problems.push({
                kind: 'fact',
                id: fact.id,
                file: rel,
                line: index + 1,
                text: line.trim(),
                detail: `${fact.description}：文档写 ${claimed}，代码是 ${expected}`,
              })
            }
          }
        }
      }

      // 3. plugin versions — the repository version, the published version and
      //    the tags may only name versions that really exist
      const versions = await knownVersions(manifest)
      versions.add(manifest.version)
      const state = await releaseState()
      for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index]
        if (HISTORICAL_LINE.test(line)) continue
        for (const context of VERSION_CONTEXTS) {
          for (const match of line.matchAll(context.pattern)) {
            const claimed = match[1]
            let detail = null
            if (context.kind === 'repo') {
              if (claimed !== manifest.version) {
                detail = `文档声称当前版本是 ${claimed}，package.json 是 ${manifest.version}`
              }
            } else if (context.kind === 'published') {
              if (state.npmPublishedVersion && claimed !== state.npmPublishedVersion) {
                detail = `文档声称已发布 ${claimed}，docs/release-state.json 记录的是 ${state.npmPublishedVersion}`
              } else if (
                state.npmPublishPending
                && state.npmPublishedVersion
                && claimed === state.npmPublishedVersion
                && manifest.version !== state.npmPublishedVersion
                && line.includes(manifest.version)
                && !/待发布|未发布|尚未发布|pending/i.test(line)
              ) {
                // 同一行既说「已发布 X」又提到仓库当前版本 Y，而 Y 还没上 npm：
                // 读者会以为 Y 也能装。必须写明「待发布」。
                detail = `同一行提到仓库当前版本 ${manifest.version}（尚未发布到 npm），必须写明「待发布」`
              }
            } else if (!versions.has(claimed) && compareVersions(claimed, manifest.version) > 0) {
              detail = `版本 ${claimed} 高于当前版本 ${manifest.version}，也不在 CHANGELOG 里`
            }
            if (!detail) continue
            problems.push({
              kind: 'version',
              id: context.id,
              file: rel,
              line: index + 1,
              text: line.trim(),
              detail,
            })
          }
        }
      }
    }
  }

  if (problems.length === 0) {
    console.log(`docs facts ok (${scanned} files, ${FACTS.length} live facts)`)
    return 0
  }

  console.error(`docs facts drifted: ${problems.length} problem(s)`)
  for (const problem of problems) {
    console.error(`  ${problem.file}:${problem.line} [${problem.id}] ${problem.detail}`)
    console.error(`    ${problem.text}`)
  }
  return 1
}

process.exit(await main())
