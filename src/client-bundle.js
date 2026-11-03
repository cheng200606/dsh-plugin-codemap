/**
 * 浏览器半边的拼接规则（唯一事实源）。
 *
 * `client.js` 是生成物：它由 `client/` 目录下的若干片段按名称顺序拼接而成。
 * 这条规则以前只写在 `scripts/build-client.mjs` 里，于是「`client.js` 是否
 * 陈旧」这种判断只能靠跑脚本——而 `/codemap doctor` 必须**不执行任何脚本**
 * 就给出结论。把规则抽到这个模块之后：
 *
 *   - `scripts/build-client.mjs` 负责写文件，规则来自这里；
 *   - `src/doctor.js` 在内存里重建一份，和磁盘上的 `client.js` 比对。
 *
 * 两条路径共用同一份实现，因此「doctor 说不陈旧」与「脚本重建后没有差异」
 * 必然是同一个结论。
 *
 * 约束：
 *   - 零第三方依赖，只用 `node:*` 内建与相对导入；
 *   - 版本号只从 `src/version.js` 取，不在这里再抄一份常量；
 *   - 本模块只读，不写任何文件。
 */
import { readdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PLUGIN_VERSION } from './version.js'

/** 存放浏览器半边片段的目录名（相对插件根目录）。 */
export const CLIENT_PARTS_DIRNAME = 'client'

/** 宿主对外提供的浏览器半边文件名（相对插件根目录）。 */
export const CLIENT_BUNDLE_FILENAME = 'client.js'

/** 片段里代表版本号的占位符，拼接时被替换成真实版本号。 */
export const VERSION_PLACEHOLDER = '__CODEMAP_VERSION__'

/**
 * 插件自身的安装目录（含有 `package.json` 的那一层）。
 *
 * 由本模块的文件位置推导：`<root>/src/client-bundle.js` → `<root>`。
 * 这样无论插件是从仓库直接加载、还是从 npm 安装目录加载，读到的都是
 * 「这一份正在运行的插件」的产物，而不是别的副本。
 */
export const PLUGIN_ROOT = dirname(dirname(fileURLToPath(import.meta.url)))

/**
 * 列出参与拼接的片段名。
 *
 * 规则（与历史实现一致，不要随意更改）：`client/` 目录下的 `.js` 文件，
 * 按名称升序排列。目录里的其它文件（例如 `README.md`）不参与拼接。
 *
 * @param {string} [dir] - 片段目录，默认为插件自带的那一份。
 * @returns {Promise<string[]>} 片段文件名，升序。
 */
export async function clientPartNames(dir = join(PLUGIN_ROOT, CLIENT_PARTS_DIRNAME)) {
  const entries = await readdir(dir)
  return entries.filter((name) => name.endsWith('.js')).sort()
}

/**
 * 生成拼接结果的头部注释。
 *
 * 头部里写死了片段数量和版本号：它既是「这是生成物」的提示，也是读者
 * 判断手上这份 `client.js` 属于哪个版本的唯一线索。
 *
 * @param {number} partCount - 片段数量。
 * @param {string} [version] - 版本号，默认取 `src/version.js`。
 * @returns {string}
 */
export function clientBundleBanner(partCount, version = PLUGIN_VERSION) {
  return [
    '/**',
    ' * GENERATED FILE — edit `client/*.js` and run `node scripts/build-client.mjs`.',
    ` * Bundle: ${partCount} parts, version ${version}.`,
    ' */',
    '',
  ].join('\n')
}

/**
 * 读取片段并拼成完整的 `client.js` 源码。
 *
 * 顺序固定为：头部注释 → 各片段源码（用换行连接）→ 把片段里的
 * `__CODEMAP_VERSION__` 换成版本号。头部不参与占位符替换，因为它已经
 * 直接写入了版本号。
 *
 * @param {string[]} [parts] - 片段名；缺省时取目录下的全部 `.js` 文件。
 * @param {{ dir?: string, version?: string }} [options] - 片段目录与版本号覆盖项。
 * @returns {Promise<string>} 拼接后的源码。
 */
export async function buildClientSource(parts, options = {}) {
  const dir = options.dir ?? join(PLUGIN_ROOT, CLIENT_PARTS_DIRNAME)
  const version = options.version ?? PLUGIN_VERSION
  const names = parts ?? (await clientPartNames(dir))
  const chunks = []
  for (const name of names) {
    chunks.push(await readFile(join(dir, name), 'utf8'))
  }
  const banner = clientBundleBanner(names.length, version)
  return `${banner}${chunks.join('\n').replaceAll(VERSION_PLACEHOLDER, version)}`
}

/**
 * 校验拼接结果是否是一段合法脚本。
 *
 * 只编译不执行：语法错误必须在生成阶段失败，而不是等到浏览器打开面板时
 * 才炸掉。
 *
 * @param {string} source - 拼接结果。
 * @returns {Error|null} 出错时返回错误对象，否则返回 `null`。
 */
export function clientBundleSyntaxError(source) {
  try {
    // eslint-disable-next-line no-new-func
    new Function(source)
    return null
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error))
  }
}

/**
 * 比较两段文本是否等价。
 *
 * Git 在 Windows 上可能把文件检出成 CRLF，所以只比较内容，不比较换行符。
 *
 * @param {string} left
 * @param {string} right
 * @returns {boolean}
 */
export function sameClientSource(left, right) {
  const normalize = (text) => String(text ?? '').replace(/\r\n/g, '\n')
  return normalize(left) === normalize(right)
}
