/**
 * `/codemap doctor` 的自检实现。
 *
 * 一条命令回答「这个插件现在装好了吗、能不能用、哪里不对劲」：
 *
 *   1. 版本三源一致    —— `package.json` ↔ `src/version.js` ↔ `client.js`
 *   2. client.js 未陈旧 —— 用 `src/client-bundle.js` 的规则在内存里重建一份
 *   3. 输出目录状态     —— 页面数、生成器版本、引用有效率
 *   4. 工作区信任       —— 当前根目录是否在 `trustedRoots()` 里
 *   5. 注册项计数       —— `<outputDir>/meta/runtime.json` 里的服务/工具/命令/提示词/路由
 *   6. 配置面告警       —— 明显异常或无意义的配置项
 *
 * 硬约束：
 *   - **只读**：不生成、不写文件、不 spawn 进程、不访问网络；
 *   - 仓库侧的文件一律通过 `service.fs` 读（宿主沙箱之内）；
 *   - 插件自己的安装目录（`client.js`、`client/` 片段、`package.json`、
 *     `src/version.js`）在宿主沙箱之外，因此直接用 `node:fs` 读——读的是
 *     「正在运行的这一份插件」，不是别的副本；
 *   - 每一项检查都自己兜住异常：自检报告永远出得来，坏掉的那一项以
 *     `error`/`warn` 呈现，而不是让整条命令抛栈。
 */
import { readFile } from 'node:fs/promises'
import { isAbsolute, join, relative } from 'node:path'

import { PLUGIN_VERSION } from './version.js'
import {
  buildClientSource,
  clientBundleSyntaxError,
  clientPartNames,
  sameClientSource,
  PLUGIN_ROOT,
  CLIENT_BUNDLE_FILENAME,
} from './client-bundle.js'
import { loadMetadata, resolveOutputDir } from './store.js'
import { verifyCitations } from './verify.js'

/**
 * 期望的注册项数量：服务 / 工具 / 命令 / 提示词 / 路由。
 *
 * 路由的 12 条里包含 `/api/codemap/app` 这张降级页；配置关掉
 * `panelFallbackPage` 时应当是 11 条，检查时会按配置调整期望值。
 */
export const EXPECTED_REGISTRATION = Object.freeze({
  service: 1,
  tools: 4,
  command: 1,
  prompt: 1,
  routes: 12,
})

/** 自检最多重新校验多少个页面的引用（超出部分只统计不校验）。 */
const MAX_VERIFIED_PAGES = 200

/**
 * 跑一遍完整自检。
 *
 * @param {object} service - `CodeMapService` 实例。
 * @param {string} [root] - 仓库根目录；缺省时由服务自己解析。
 * @returns {Promise<object>} 结构化报告。
 */
export async function doctorReport(service, root) {
  const repository = root || safeRoot(service)
  const checks = []
  checks.push(await checkVersions())
  checks.push(await checkClientBundle())
  checks.push(await checkOutputState(service, repository))
  checks.push(checkWorkspaceTrust(service, repository))
  checks.push(await checkRegistration(service, repository))
  checks.push(checkConfig(service, repository))

  const errors = checks.filter((check) => check.status === 'error').length
  const warnings = checks.filter((check) => check.status === 'warn').length
  return {
    root: repository,
    generatedAt: new Date().toISOString(),
    pluginVersion: PLUGIN_VERSION,
    // 与其它命令保持同一套语义：有 error 才是 error，其余都是 success。
    kind: errors > 0 ? 'error' : 'success',
    errors,
    warnings,
    checks,
  }
}

/**
 * 把报告渲染成一份可读的中文纯文本。
 *
 * @param {object} report - `doctorReport()` 的结果。
 * @returns {string}
 */
export function doctorReportText(report) {
  const checks = Array.isArray(report?.checks) ? report.checks : []
  const lines = [
    '代码地图 自检报告',
    `仓库根目录：${report?.root ?? '(未知)'}`,
    `插件版本：${report?.pluginVersion ?? PLUGIN_VERSION}`,
    `结论：${report?.kind === 'error' ? '失败' : '通过'}（错误 ${report?.errors ?? 0} · 警告 ${report?.warnings ?? 0}）`,
    '',
  ]
  checks.forEach((check, index) => {
    lines.push(`${index + 1}. [${statusLabel(check.status)}] ${check.title}`)
    for (const detail of detailLines(check.detail)) {
      lines.push(`   ${detail}`)
    }
  })
  if (report?.kind === 'error') {
    lines.push('', '请按上面标为「错误」的条目处理；生成物陈旧时运行 `node scripts/build-client.mjs` 重新生成。')
  } else if (report?.warnings > 0) {
    lines.push('', '没有致命问题；标为「警告」的条目按需处理即可。')
  } else {
    lines.push('', '全部检查通过。')
  }
  return lines.join('\n')
}

/* ------------------------------------------------------------------ *
 * 1. 版本三源一致                                                    *
 * ------------------------------------------------------------------ */

/**
 * 三个地方写着同一个版本号：发布清单、宿主常量、浏览器常量。
 *
 * @returns {Promise<object>}
 */
async function checkVersions() {
  const id = 'version'
  const title = '版本三源一致'
  try {
    const manifestText = await readFile(join(PLUGIN_ROOT, 'package.json'), 'utf8')
    const versionText = await readFile(join(PLUGIN_ROOT, 'src', 'version.js'), 'utf8')
    const clientText = await readFile(join(PLUGIN_ROOT, CLIENT_BUNDLE_FILENAME), 'utf8')
    const manifest = JSON.parse(manifestText)
    const sources = {
      'package.json': typeof manifest?.version === 'string' ? manifest.version : null,
      'src/version.js': /export const PLUGIN_VERSION = '([^']+)'/.exec(versionText)?.[1] ?? null,
      'client.js': /const CLIENT_VERSION = '([^']+)'/.exec(clientText)?.[1] ?? null,
    }
    const missing = Object.entries(sources).filter(([, value]) => !value).map(([key]) => key)
    if (missing.length > 0) {
      return { id, title, status: 'error', detail: `读不到版本号：${missing.join('、')}。请重新安装插件。`, data: sources }
    }
    const distinct = new Set(Object.values(sources))
    if (distinct.size !== 1) {
      const detail = Object.entries(sources).map(([key, value]) => `${key}=${value}`).join('，')
      return { id, title, status: 'error', detail: `版本号不一致：${detail}。请改齐后运行 \`node scripts/check-version.mjs\`。`, data: sources }
    }
    return { id, title, status: 'ok', detail: `三处版本号一致：${sources['package.json']}`, data: sources }
  } catch (error) {
    return { id, title, status: 'error', detail: `读取版本信息失败：${messageOf(error)}` }
  }
}

/* ------------------------------------------------------------------ *
 * 2. client.js 未陈旧                                                *
 * ------------------------------------------------------------------ */

/**
 * 用拼接规则在内存里重建一份，和磁盘上的 `client.js` 比对。
 *
 * @returns {Promise<object>}
 */
async function checkClientBundle() {
  const id = 'client-bundle'
  const title = 'client.js 未陈旧'
  try {
    const parts = await clientPartNames()
    const source = await buildClientSource(parts)
    const syntaxError = clientBundleSyntaxError(source)
    if (syntaxError) {
      return { id, title, status: 'error', detail: `拼接结果有语法错误：${syntaxError.message}` }
    }
    let current = null
    try {
      current = await readFile(join(PLUGIN_ROOT, CLIENT_BUNDLE_FILENAME), 'utf8')
    } catch (error) {
      return {
        id,
        title,
        status: 'error',
        detail: `读不到 ${CLIENT_BUNDLE_FILENAME}：${messageOf(error)}。请重新安装插件或运行 \`node scripts/build-client.mjs\`。`,
      }
    }
    if (!sameClientSource(current, source)) {
      return {
        id,
        title,
        status: 'error',
        detail: `client.js 与 client/ 下的 ${parts.length} 个片段不一致（已陈旧）。请运行 \`node scripts/build-client.mjs\` 重新生成。`,
        data: { parts: parts.length, bytes: source.length },
      }
    }
    return {
      id,
      title,
      status: 'ok',
      detail: `client.js 与 ${parts.length} 个片段一致（${source.length} 字节）。`,
      data: { parts: parts.length, bytes: source.length },
    }
  } catch (error) {
    return { id, title, status: 'warn', detail: `无法比对 client.js：${messageOf(error)}` }
  }
}

/* ------------------------------------------------------------------ *
 * 3. 输出目录状态                                                    *
 * ------------------------------------------------------------------ */

/**
 * 当前工作区里有没有生成好的代码地图，以及它有多新鲜。
 *
 * @param {object} service
 * @param {string} root
 * @returns {Promise<object>}
 */
async function checkOutputState(service, root) {
  const id = 'output'
  const title = '输出目录状态'
  const outputDir = service?.config?.outputDir ?? '.dsh/codemap'
  const base = resolveOutputDir(root, outputDir)
  try {
    const meta = await loadMetadata(service.fs, root, outputDir, service.config.defaultLanguage)
    if (!meta) {
      return {
        id,
        title,
        status: 'warn',
        detail: `${base} 下还没有生成过代码地图（缺少 meta/codemap.json）。运行 \`/codemap generate\` 生成。`,
      }
    }
    const pages = Array.isArray(meta.pages) ? meta.pages : []
    const cards = Array.isArray(meta.cards) ? meta.cards : []
    const counts = countPageStatus(pages)
    const citations = await verifyPageCitations(service, root, pages)
    const generator = meta?.generator?.version ?? '(未记录)'
    const ratio = citations.total > 0 ? (citations.valid / citations.total) : null
    const threshold = Number(service?.config?.citationThreshold ?? 0.95)
    const parts = [
      `输出目录：${base}`,
      `页面 ${pages.length}（新鲜 ${counts.fresh} / 过期 ${counts.stale} / 待复核 ${counts.needsReview} / 草稿 ${counts.draft}）`,
      `知识卡 ${cards.length}`,
      `生成器版本：${generator}`,
      `最近生成：${meta.generatedAt ?? '(未记录)'}`,
      ratio === null
        ? '引用有效率：（页面里没有引用）'
        : `引用有效率：${(ratio * 100).toFixed(1)}%（${citations.valid}/${citations.total}）`,
    ]
    if (citations.unreadable > 0) {
      parts.push(`注意：有 ${citations.unreadable} 个页面读不出来，未参与引用校验。`)
    }
    if (citations.truncated > 0) {
      parts.push(`注意：页面数超过 ${MAX_VERIFIED_PAGES}，只校验了前 ${MAX_VERIFIED_PAGES} 个。`)
    }
    // Two different problems need two different remedies: a stale page lost its
    // ground because the source moved (re-generating fixes it), a page that
    // needs review simply does not carry enough verifiable evidence (only a
    // human can fix that, re-generating would just repeat the same verdict).
    const advice = []
    if (counts.stale > 0) {
      advice.push(`有 ${counts.stale} 个页面因源码变更而过期，运行 \`/codemap update\` 重新生成。`)
    }
    if (ratio !== null && ratio < threshold) {
      advice.push(`引用有效率低于阈值 ${threshold}，建议运行 \`/codemap update\` 重新校验并修复引用。`)
    }
    if (counts.needsReview > 0) {
      advice.push(`有 ${counts.needsReview} 个页面待复核（可验证的结论不足或引用有效率未达标），这类页面只能靠人工核对引用，重新生成不会自动修复。`)
    }
    if (advice.length > 0) {
      return {
        id,
        title,
        status: 'warn',
        detail: `${parts.join('；')}。${advice.join('')}`,
        data: { pages: pages.length, ratio },
      }
    }
    return { id, title, status: 'ok', detail: parts.join('；'), data: { pages: pages.length, ratio } }
  } catch (error) {
    return { id, title, status: 'warn', detail: `读取输出目录失败：${messageOf(error)}` }
  }
}

/**
 * 重新校验页面的引用，得到真实的有效率。
 *
 * 走的是生成流水线里的同一套校验逻辑（`verifyCitations`），所以这里报出来
 * 的比例与当初判定页面新鲜与否的依据一致。
 *
 * @param {object} service
 * @param {string} root
 * @param {Array<object>} pages
 * @returns {Promise<{ total: number, valid: number, unreadable: number, truncated: number }>}
 */
async function verifyPageCitations(service, root, pages) {
  const result = { total: 0, valid: 0, unreadable: 0, truncated: 0 }
  const usable = pages.filter((page) => typeof page?.path === 'string' && page.path.trim())
  const targets = usable.slice(0, MAX_VERIFIED_PAGES)
  result.truncated = usable.length - targets.length
  for (const page of targets) {
    let markdown = null
    try {
      markdown = await service.fs.readFile(join(root, ...page.path.split('/')))
    } catch {
      markdown = null
    }
    if (typeof markdown !== 'string' || !markdown) {
      result.unreadable += 1
      continue
    }
    try {
      const verified = await verifyCitations(service.fs, root, markdown)
      result.total += verified.total
      result.valid += verified.valid
    } catch {
      result.unreadable += 1
    }
  }
  return result
}

/**
 * 按状态统计页面数量。
 *
 * @param {Array<object>} pages
 * @returns {{ fresh: number, stale: number, needsReview: number, draft: number }}
 */
function countPageStatus(pages) {
  const counts = { fresh: 0, stale: 0, needsReview: 0, draft: 0 }
  for (const page of pages) {
    const status = page?.status ?? 'draft'
    if (status === 'fresh') counts.fresh += 1
    else if (status === 'stale') counts.stale += 1
    else if (status === 'needs-review') counts.needsReview += 1
    else counts.draft += 1
  }
  return counts
}

/* ------------------------------------------------------------------ *
 * 4. 工作区信任                                                      *
 * ------------------------------------------------------------------ */

/**
 * 当前根目录是不是宿主承认的工作区。
 *
 * 不在信任边界内的根目录，Web 路由会以 403 拒绝，命令却照样能跑——这种
 * 「命令能用、面板打不开」的错配必须在这里说出来。
 *
 * @param {object} service
 * @param {string} root
 * @returns {object}
 */
function checkWorkspaceTrust(service, root) {
  const id = 'trust'
  const title = '工作区信任'
  const roots = readTrustedRoots(service)
  if (typeof service?.isTrustedRoot === 'function') {
    let trusted = false
    try {
      trusted = Boolean(service.isTrustedRoot(root))
    } catch {
      trusted = false
    }
    if (!trusted) {
      return {
        id,
        title,
        status: 'error',
        detail: `当前根目录不在可信工作区内：${root}。面板与数据路由会以 403 拒绝访问。可信根目录：${roots.join('、') || '(空)'}。`,
        data: { trusted: false, roots },
      }
    }
    return {
      id,
      title,
      status: 'ok',
      detail: `当前根目录在可信工作区内：${root}`,
      data: { trusted: true, roots },
    }
  }
  return {
    id,
    title,
    status: 'warn',
    detail: `服务没有提供信任边界查询，无法判断 ${root} 是否可被面板访问。`,
    data: { trusted: null, roots },
  }
}

/**
 * 读出可信根目录列表，读不到就返回空数组。
 *
 * @param {object} service
 * @returns {string[]}
 */
function readTrustedRoots(service) {
  if (typeof service?.trustedRoots !== 'function') return []
  try {
    const roots = service.trustedRoots()
    return Array.isArray(roots) ? roots.filter((entry) => typeof entry === 'string') : []
  } catch {
    return []
  }
}

/* ------------------------------------------------------------------ *
 * 5. 注册项计数                                                      *
 * ------------------------------------------------------------------ */

/**
 * 核对运行时回执里记录的注册项。
 *
 * `meta/runtime.json` 是插件自己写下的「我注册了什么」的证据：服务、四个
 * 模型工具、一个斜杠命令、一个提示词段，以及面板的十二条路由。
 *
 * @param {object} service
 * @param {string} root
 * @returns {Promise<object>}
 */
async function checkRegistration(service, root) {
  const id = 'registration'
  const title = '注册项计数'
  const outputDir = service?.config?.outputDir ?? '.dsh/codemap'
  const base = resolveOutputDir(root, outputDir)
  const path = join(base, 'meta', 'runtime.json')
  let text = null
  try {
    text = await service.fs.readFile(path)
  } catch (error) {
    return { id, title, status: 'warn', detail: `读不到 ${path}：${messageOf(error)}。运行一次 \`/codemap generate\` 后就有了。` }
  }
  if (typeof text !== 'string' || !text.trim()) {
    return { id, title, status: 'warn', detail: `读不到 ${path}：文件为空或不存在。运行一次 \`/codemap generate\` 后就有了。` }
  }
  let receipt = null
  try {
    receipt = JSON.parse(text)
  } catch (error) {
    return { id, title, status: 'warn', detail: `${path} 不是合法 JSON：${messageOf(error)}` }
  }
  const registered = receipt?.registered ?? {}
  const actual = {
    service: registered.service ? 1 : 0,
    tools: Array.isArray(registered.tools) ? registered.tools.length : 0,
    command: registered.command ? 1 : 0,
    prompt: registered.promptSection ? 1 : 0,
    routes: Array.isArray(registered.routes) ? registered.routes.length : 0,
  }
  const expected = { ...EXPECTED_REGISTRATION }
  // 关掉降级页时少一条路由，这是配置决定的，不是缺陷。
  if (service?.config?.panelFallbackPage === false) expected.routes = EXPECTED_REGISTRATION.routes - 1
  const labels = { service: '服务', tools: '工具', command: '命令', prompt: '提示词', routes: '路由' }
  const problems = []
  for (const key of Object.keys(expected)) {
    if (actual[key] !== expected[key]) {
      problems.push(`${labels[key]} ${actual[key]}（期望 ${expected[key]}）`)
    }
  }
  const summary = Object.keys(expected).map((key) => `${labels[key]} ${actual[key]}`).join(' / ')
  if (problems.length > 0) {
    return {
      id,
      title,
      status: 'error',
      detail: `注册项数量不对：${problems.join('，')}。当前：${summary}。`,
      data: { actual, expected },
    }
  }
  return {
    id,
    title,
    status: 'ok',
    detail: `注册项齐备：${summary}。`,
    data: { actual, expected },
  }
}

/* ------------------------------------------------------------------ *
 * 6. 配置面告警                                                      *
 * ------------------------------------------------------------------ */

/**
 * 配置里有没有明显异常或没有意义的取值。
 *
 * @param {object} service
 * @param {string} root
 * @returns {object}
 */
function checkConfig(service, root) {
  const id = 'config'
  const title = '配置面告警'
  const config = service?.config ?? {}
  const warnings = []
  const outputDir = typeof config.outputDir === 'string' ? config.outputDir : ''
  if (!outputDir && Object.hasOwn(config, 'outputDir')) {
    warnings.push('outputDir 为空：输出目录会退化成仓库根目录。')
  } else if (isAbsolute(outputDir)) {
    warnings.push(`outputDir=${outputDir} 是绝对路径：写入会落到仓库之外。`)
  } else if (outputDir.split('/').includes('..')) {
    warnings.push(`outputDir=${outputDir} 含 ".." 段：写入可能落到仓库之外。`)
  } else {
    const base = resolveOutputDir(root, outputDir)
    const rel = relative(root, base)
    if (rel.startsWith('..')) {
      warnings.push(`outputDir=${outputDir} 解析后落在仓库之外（${base}）。`)
    }
  }
  // 只看配置里真实存在的键：某个选项可能已经从 schema 里去掉，
  // 对不存在的键报警只会制造噪声。
  for (const key of ['maxFiles', 'maxPages', 'maxSearchPages', 'maxFileBytes', 'maxConcurrentReads']) {
    if (!Object.hasOwn(config, key)) continue
    const value = Number(config[key])
    if (!Number.isFinite(value) || value <= 0) {
      warnings.push(`${key}=${JSON.stringify(config[key])} 不是正数：扫描或生成会被截断（该项最小值为 1）。`)
    }
  }
  if (Object.hasOwn(config, 'citationThreshold')) {
    const threshold = Number(config.citationThreshold)
    if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
      warnings.push(`citationThreshold=${JSON.stringify(config.citationThreshold)} 超出 [0,1]。`)
    }
  }
  if (Object.hasOwn(config, 'defaultLanguage')) {
    const language = config.defaultLanguage
    if (language !== 'zh' && language !== 'en') {
      warnings.push(`defaultLanguage=${JSON.stringify(language)} 不是 zh/en。`)
    }
  }
  if (config.clientBundleCheck === false) {
    warnings.push('clientBundleCheck=false：运行时回执里的客户端探测段会是空的。')
  }
  if (config.panelFallbackPage === false) {
    warnings.push('panelFallbackPage=false：面板不可用时没有降级页可看。')
  }
  if (warnings.length > 0) {
    return { id, title, status: 'warn', detail: warnings.join('；'), data: { warnings } }
  }
  return { id, title, status: 'ok', detail: '配置没有明显异常。', data: { warnings } }
}

/* ------------------------------------------------------------------ *
 * Helpers                                                            *
 * ------------------------------------------------------------------ */

/**
 * 解析仓库根目录，解析不了就用当前进程目录。
 *
 * @param {object} service
 * @returns {string}
 */
function safeRoot(service) {
  try {
    const root = service?.resolveRoot?.()
    if (typeof root === 'string' && root.trim()) return root
  } catch {
    // 解析失败时退回进程目录。
  }
  return process.cwd()
}

/**
 * 把一段细节拆成多行，避免长文本挤成一行。
 *
 * @param {string} detail
 * @returns {string[]}
 */
function detailLines(detail) {
  const text = typeof detail === 'string' ? detail.trim() : ''
  if (!text) return []
  return text.split('\n')
}

/**
 * 状态的中文标签。
 *
 * @param {string} status
 * @returns {string}
 */
function statusLabel(status) {
  if (status === 'error') return '错误'
  if (status === 'warn') return '警告'
  return '正常'
}

/**
 * 错误信息。
 *
 * @param {unknown} error
 * @returns {string}
 */
function messageOf(error) {
  if (error instanceof Error) return error.message
  return String(error ?? '未知错误')
}
