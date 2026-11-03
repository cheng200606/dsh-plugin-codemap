/* ---- 60-request.js ----
 * JSON request, error normalisation and abort helpers.
 * This file is concatenated into ../../client.js by scripts/build-client.mjs.
 */
    /**
     * 面板 UI 自身使用的语言（'zh' 或 'en'）。
     *
     * 宿主按界面语言绑定字典，每个字典用 `uiLocale` 键写明自己是什么语言，
     * 因此 `t('uiLocale')` 就能回答「宿主现在用哪种语言」这个问题；宿主本身
     * 不提供查询接口，所以浏览器语言只作为兜底。
     */
    let uiLocale = 'zh'

    /** 记住 UI 语言，错误文案据此挑选中英文版本。 */
    function setUiLocale(value) {
      if (value === 'zh' || value === 'en') uiLocale = value
    }

    /** 当前使用的 UI 语言。 */
    function currentUiLocale() {
      return uiLocale
    }

    /**
     * 判定面板 UI 的语言：先问字典，再问浏览器。
     *
     * @param {(key: string) => string} t 字典翻译函数
     * @returns {'zh' | 'en'}
     */
    function resolveUiLocale(t) {
      try {
        const declared = t('uiLocale')
        if (declared === 'zh' || declared === 'en') return declared
      } catch {
        // 翻译函数缺失或抛错时不能让面板崩掉，退回浏览器语言。
      }
      try {
        const nav = typeof navigator === 'undefined' ? null : navigator
        const raw = String((nav && (nav.language || nav.userLanguage)) || '')
        return raw.trim().toLowerCase().startsWith('zh') ? 'zh' : 'en'
      } catch {
        return 'en'
      }
    }

    /**
     * 从服务端错误里挑出当前 UI 语言对应的文案。
     *
     * 服务端回答 `{ error: { code, message, hint, i18n: { zh: {…}, en: {…} } } }`：
     * `message` / `hint` 仍中文默认值（向后兼容），`i18n` 里带各语言版本。
     * 缺翻译时回退到默认值。
     *
     * @param {object | null} i18n 错误体里的 i18n 包
     * @param {'message' | 'hint'} field 要取的字段
     * @param {string} fallback 默认文案
     */
    function pickLocalizedText(i18n, field, fallback) {
      const bundle = i18n && typeof i18n === 'object' ? i18n[uiLocale] : null
      const value = bundle && typeof bundle === 'object' ? bundle[field] : null
      const text = value == null ? '' : String(value)
      return text.trim() === '' ? fallback : text
    }

    /**
     * 取一条已归一化错误的当前语言文案。
     *
     * 归一化时已经挑过一次语言，这里只是给别处构造出来的错误状态兜底。
     *
     * @param {object | null} state 错误状态
     * @param {'message' | 'hint'} field 要取的字段
     */
    function errorText(state, field) {
      if (!state || typeof state !== 'object') return ''
      const bundle = state.i18n && typeof state.i18n === 'object' ? state.i18n[uiLocale] : null
      const value = bundle && typeof bundle === 'object' ? bundle[field] : null
      const text = value == null ? '' : String(value)
      if (text.trim() !== '') return text
      return String(state[field] == null ? '' : state[field])
    }

    function normalizeError(payload, status) {
      const fallbackCode = `HTTP_${status || 0}`
      const raw = payload && typeof payload === 'object' ? payload.error ?? payload : null
      if (raw && typeof raw === 'object') {
        const i18n = raw.i18n && typeof raw.i18n === 'object' ? raw.i18n : null
        // No translation for the current language: fall back to the default
        // wording of the error body, then to the default wording of the
        // response itself.
        const defaultMessage = String(raw.message ?? raw.error ?? (payload && payload.message) ?? '')
        const defaultHint = String(raw.hint ?? (payload && payload.hint) ?? '')
        return {
          code: String(raw.code ?? fallbackCode),
          message: pickLocalizedText(i18n, 'message', defaultMessage),
          hint: pickLocalizedText(i18n, 'hint', defaultHint),
          i18n,
        }
      }
      if (typeof raw === 'string' && raw.trim() !== '') {
        return { code: fallbackCode, message: raw, hint: '', i18n: null }
      }
      if (payload && typeof payload === 'object' && typeof payload.message === 'string') {
        return {
          code: String(payload.code ?? fallbackCode),
          message: payload.message,
          hint: String(payload.hint ?? ''),
          i18n: null,
        }
      }
      return { code: fallbackCode, message: `HTTP ${status || 0}`, hint: '', i18n: null }
    }

    /** True when a failure is the abort of a superseded request. */
    function isAbortError(cause) {
      if (!cause) return false
      if (cause.name === 'AbortError') return true
      return String(cause.message ?? '').includes('aborted')
    }

    /**
     * Perform one JSON request against the shared `/api` channel.
     *
     * @param {string} url the request URL
     * @param {{ signal?: AbortSignal, method?: string, body?: object }} [options]
     */
    async function requestJson(url, options = {}) {
      const init = { method: options.method || 'GET', signal: options.signal }
      if (options.body !== undefined) {
        init.headers = { 'content-type': 'application/json' }
        init.body = JSON.stringify(options.body)
      }
      let response
      try {
        response = await fetch(url, init)
      } catch (cause) {
        if (isAbortError(cause)) throw cause
        const failure = new Error(String((cause && cause.message) || cause))
        failure.state = {
          code: 'NETWORK',
          message: String((cause && cause.message) || cause),
          hint: 'The host did not answer; check that the DSH host is running.',
          i18n: null,
        }
        throw failure
      }
      if (!response.ok) {
        let payload = null
        try {
          payload = await response.json()
        } catch {
          payload = null
        }
        const failure = new Error(`HTTP ${response.status}`)
        failure.state = normalizeError(payload, response.status)
        throw failure
      }
      try {
        return await response.json()
      } catch (cause) {
        const failure = new Error(String((cause && cause.message) || cause))
        failure.state = {
          code: 'BAD_RESPONSE',
          message: String((cause && cause.message) || cause),
          hint: 'The host answered with a payload the panel cannot read.',
          i18n: null,
        }
        throw failure
      }
    }

    /** Turn any failure into the `{code, message, hint}` triple. */
    function toErrorState(cause) {
      if (cause && cause.state && typeof cause.state === 'object') return cause.state
      return normalizeError(null, 0)
    }
