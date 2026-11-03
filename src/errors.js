/**
 * The unified error payload.
 *
 * Every route, tool and command of this plugin reports failures with the same
 * fields, so the Web client can render `error.code`, `error.message` and
 * `error.hint` without knowing where the failure came from.
 *
 * The payload also carries an `i18n` block. The panel speaks the language the
 * user picked, but the top level `message` and `hint` stay the Chinese
 * defaults the model and the older clients already know, so adding a language
 * never changes the meaning of an existing response. `i18n.zh` always holds a
 * Chinese rendering, `i18n.en` always an English one.
 */

/** The error codes the plugin reports. */
export const ERROR_CODES = {
  NOT_FOUND: 'not_found',
  INVALID_ARGUMENT: 'invalid_argument',
  FORBIDDEN: 'forbidden',
  CONFLICT: 'conflict',
  FAILED: 'failed',
  UNSUPPORTED: 'unsupported',
  INTERNAL: 'internal',
}

/** The Chinese hint used when the error carries none of its own. */
export const ERROR_HINTS = {
  [ERROR_CODES.NOT_FOUND]: '请确认页面 id 是否存在（可用 /codemap status 查看页面清单）',
  [ERROR_CODES.INVALID_ARGUMENT]: '请检查请求参数是否合法，例如语言、模板或页面 id。',
  [ERROR_CODES.FORBIDDEN]: '该路径不在当前工作区信任范围内；请先把它添加为工作区。',
  [ERROR_CODES.CONFLICT]: '请等待当前任务结束后重试',
  [ERROR_CODES.FAILED]: '本次生成未完成，可查看日志后重试。',
  [ERROR_CODES.UNSUPPORTED]: '当前环境暂不支持该操作。',
  [ERROR_CODES.INTERNAL]: '插件内部异常，请查看宿主日志获取更多细节。',
}

/** The English hint used when the error carries none of its own. */
export const ERROR_HINTS_EN = {
  [ERROR_CODES.NOT_FOUND]: 'Check the page id — the `/codemap status` command lists every page.',
  [ERROR_CODES.INVALID_ARGUMENT]: 'Check the request arguments: language, template and page id all matter.',
  [ERROR_CODES.FORBIDDEN]: 'The path is outside the trusted workspace roots; add the directory as a workspace first.',
  [ERROR_CODES.CONFLICT]: 'Wait for the running task to finish, then try again.',
  [ERROR_CODES.FAILED]: 'The run did not finish; check the log and try again.',
  [ERROR_CODES.UNSUPPORTED]: 'The current environment does not support this operation.',
  [ERROR_CODES.INTERNAL]: 'The plugin hit an internal error; check the host log for details.',
}

/** The English message used when the error carries none of its own. */
export const ERROR_MESSAGES_EN = {
  [ERROR_CODES.NOT_FOUND]: 'Not found',
  [ERROR_CODES.INVALID_ARGUMENT]: 'Invalid argument',
  [ERROR_CODES.FORBIDDEN]: 'Forbidden',
  [ERROR_CODES.CONFLICT]: 'Conflict',
  [ERROR_CODES.FAILED]: 'Failed',
  [ERROR_CODES.UNSUPPORTED]: 'Unsupported',
  [ERROR_CODES.INTERNAL]: 'Internal error',
}

/**
 * Build an error that carries both languages.
 *
 * The top level message stays the one the model reads; `zh` and `en` hold the
 * renderings the panel shows.
 *
 * @param {string} message - the default message.
 * @param {{ code?: string, hint?: string, zh?: {message?: string, hint?: string}, en?: {message?: string, hint?: string} }} [options]
 * @returns {Error}
 */
export function bilingualError(message, options = {}) {
  const error = new Error(message)
  if (options.code) error.code = options.code
  if (options.hint) error.hint = options.hint
  if (options.zh || options.en) {
    error.i18n = { zh: options.zh ?? {}, en: options.en ?? {} }
  }
  return error
}

/**
 * Turn any thrown value into the unified error payload.
 *
 * The conversion never throws: a string becomes the message, a missing
 * message becomes 「未知错误」, and a hint is only used when the error brings
 * its own one.
 *
 * @param {*} error - The thrown value.
 * @param {string} [fallbackCode] - The code used when the error carries none.
 * @returns {{ code: string, message: string, hint: string, i18n: { zh: { message: string, hint: string }, en: { message: string, hint: string } } }} The payload.
 */
export function toErrorPayload(error, fallbackCode = ERROR_CODES.INTERNAL) {
  let code = typeof fallbackCode === 'string' && fallbackCode ? fallbackCode : ERROR_CODES.INTERNAL
  let message = '未知错误'
  let hint = ''
  let zh = null
  let en = null

  try {
    if (typeof error === 'string') {
      if (error) message = error
    } else if (error && typeof error === 'object') {
      const rawCode = error.code
      if (typeof rawCode === 'string' && rawCode) code = rawCode
      const rawMessage = error.message
      if (typeof rawMessage === 'string' && rawMessage) message = rawMessage
      else if (rawMessage !== undefined && rawMessage !== null) message = String(rawMessage)
      const rawHint = error.hint
      if (typeof rawHint === 'string' && rawHint) hint = rawHint
      else if (rawHint !== undefined && rawHint !== null) hint = String(rawHint)

      const i18n = error.i18n
      if (i18n && typeof i18n === 'object') {
        if (i18n.zh && typeof i18n.zh === 'object') zh = i18n.zh
        if (i18n.en && typeof i18n.en === 'object') en = i18n.en
      }
      if (typeof error.enMessage === 'string') en = { ...(en ?? {}), message: error.enMessage }
      if (typeof error.enHint === 'string') en = { ...(en ?? {}), hint: error.enHint }
    }
  } catch {
    // A broken error object must not break the response: keep the defaults.
  }

  if (!hint) hint = ERROR_HINTS[code] ?? ERROR_HINTS[ERROR_CODES.INTERNAL]
  return {
    code,
    message,
    hint,
    i18n: {
      zh: {
        message: zh?.message ?? message,
        hint: zh?.hint ?? hint,
      },
      en: {
        message: en?.message ?? ERROR_MESSAGES_EN[code] ?? 'Unexpected error',
        hint: en?.hint ?? ERROR_HINTS_EN[code] ?? '',
      },
    },
  }
}
