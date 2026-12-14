/**
 * Browser half of the usage cost meter.
 *
 * Replaces the shipped "Token usage" composer pill (`conversation.composer.dock`
 * cell `usage`, shadowed at priority -1) and renders the same whole-session
 * token rows plus a new "used quota" section: the estimated session cost split
 * by model, and the current model's manually configured per-million-token
 * prices, editable (single model or JSON import) straight inside the popover.
 *
 * Prices and per-model usage come from this bundle's Host half over two
 * same-origin routes. Cost is an estimate: it prices provider-reported tokens
 * with the manually entered US$ rate per 1M tokens and excludes discounts and
 * tiered rates.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-usage-cost',
  factory(require) {
    const React = require('react')
    const { createPortal } = require('react-dom')
    const h = React.createElement

    /** Own locale namespace; also the dictionary key. */
    const NS = 'usage-cost'
    /** The Chat target owns `performanceUsage`, the shipped pill's detail mode. */
    const CHAT_NS = 'ui-chat'
    const MILLION = 1_000_000
    /** Price fields in display order; `unset` = every field null. */
    const FIELDS = ['input', 'output', 'cacheRead', 'cacheWrite']

    const DICT_EN = {
      'number.groupSeparator': ',',
      'usage.title': 'Token usage',
      'usage.cacheHit': 'Cache hit {percent}%',
      'usage.cacheHitLabel': 'Cache hit',
      'usage.input': 'Uncached input',
      'usage.cacheRead': 'Cached input',
      'usage.cacheWrite': 'Cache write',
      'usage.output': 'Output',
      'usage.count': '{count} tok',
      'quota.title': 'Used quota',
      'quota.totalCost': 'Total cost',
      'quota.currentPrice': 'Current price',
      'quota.priceInput': 'Input/1M',
      'quota.priceOutput': 'Output/1M',
      'quota.priceCacheRead': 'Cache Read/1M',
      'quota.priceCacheWrite': 'Cache Write/1M',
      'quota.unknownModel': 'Unknown model',
      'quota.routeFallback': 'Per-model usage could not be read; the total is priced with the latest request model.',
      'settings.nav': 'Usage prices',
      'settings.description': 'US$ per 1M tokens. Each price keeps up to 10 decimals and must be non-negative; an invalid or negative value becomes 0.',
      'dash.pageSub': 'Spend overview and model price management.',
      'dash.timeDimension': 'Range',
      'dash.today': 'Today',
      'dash.yesterday': 'Yesterday',
      'dash.last7': 'Last 7 days',
      'dash.last30': 'Last 30 days',
      'dash.thisMonth': 'This month',
      'dash.lastMonth': 'Last month',
      'dash.custom': 'Custom',
      'dash.clear': 'Clear filters',
      'dash.totalSpent': 'Total spent',
      'dash.spend': 'Spend',
      'dash.requests': 'API requests',
      'dash.times': 'requests',
      'dash.tokens': 'Tokens',
      'dash.usageDetail': 'Usage details',
      'dash.byModel': 'Usage by model',
      'dash.byModelSub': 'Per-model detail for the selected range.',
      'dash.model': 'Model',
      'dash.requestsShort': 'Requests',
      'dash.input': 'Input',
      'dash.cacheRead': 'Cache read',
      'dash.cacheWrite': 'Cache write',
      'dash.output': 'Output',
      'dash.cost': 'Cost',
      'dash.cumulative': 'Total',
      'dash.back': 'Back',
      'dash.actual': 'Actual',
      'dash.forecast': 'Forecast',
      'dash.loading': 'Loading usage…',
      'dash.empty': 'No usage in the selected range.',
      'dash.error': 'Could not load usage.',
      'dash.retry': 'Retry',
      'dash.priceTitle': 'Model prices',
      'dash.fromDate': 'Start date',
      'dash.toDate': 'End date',
      'settings.model': 'Model',
      'settings.actions': 'Actions',
      'settings.saveAll': 'Save all',
      'settings.saved': 'Saved.',
      'settings.delete': 'Delete',
      'settings.addModel': 'Add model',
      'settings.modelPlaceholder': 'model or provider/model',
      'settings.add': 'Add',
      'settings.import': 'Import price table',
      'settings.importHint': 'Paste JSON mapping a model to its four prices. Imported rows merge into the draft; click “Save all” to store them.',
      'settings.importAction': 'Import',
      'settings.cancel': 'Cancel',
      'settings.imported': 'Imported {count} models. Click “Save all” to store them.',
      'settings.empty': 'No prices yet. Add a model or import a price table.',
      'settings.saveFailed': 'Prices were not saved. Try again.',
      'settings.loadFailed': 'The price table could not be loaded.',
      'settings.retry': 'Retry',
      'settings.invalidJson': 'That is not a valid price table: expected a JSON object of models.',
      'settings.importEmpty': 'Nothing to import.',
    }

    const DICT_ZH = {
      'number.groupSeparator': ',',
      'usage.title': 'Token 用量',
      'usage.cacheHit': '缓存命中 {percent}%',
      'usage.cacheHitLabel': '缓存命中',
      'usage.input': '未缓存输入',
      'usage.cacheRead': '缓存读取',
      'usage.cacheWrite': '缓存写入',
      'usage.output': '输出',
      'usage.count': '{count} tok',
      'quota.title': '已用额度',
      'quota.totalCost': '总成本',
      'quota.currentPrice': '当前价格',
      'quota.priceInput': 'Input/1M',
      'quota.priceOutput': 'Output/1M',
      'quota.priceCacheRead': 'Cache Read/1M',
      'quota.priceCacheWrite': 'Cache Write/1M',
      'quota.unknownModel': '未知模型',
      'quota.routeFallback': '未能读取分模型用量，总成本按最近一次请求的模型估算。',
      'settings.nav': '用量价格',
      'settings.description': '按每 1M tokens 的美元单价填写；每项最多保留 10 位小数且必须大于等于 0，无效或负数按 0 处理。',
      'dash.pageSub': '消费总览与模型价格管理。',
      'dash.timeDimension': '时间维度',
      'dash.today': '今天',
      'dash.yesterday': '昨天',
      'dash.last7': '近 7 天',
      'dash.last30': '近 30 天',
      'dash.thisMonth': '本月',
      'dash.lastMonth': '上月',
      'dash.custom': '自定义',
      'dash.clear': '清除筛选条件',
      'dash.totalSpent': '累计消费金额',
      'dash.spend': '消费金额',
      'dash.requests': 'API 请求次数',
      'dash.times': '次',
      'dash.tokens': 'Tokens',
      'dash.usageDetail': '用量详情',
      'dash.byModel': '按模型统计用量',
      'dash.byModelSub': '所选时间范围内按模型的明细。',
      'dash.model': '模型',
      'dash.requestsShort': '请求',
      'dash.input': '输入',
      'dash.cacheRead': '缓存读取',
      'dash.cacheWrite': '缓存写入',
      'dash.output': '输出',
      'dash.cost': '费用',
      'dash.cumulative': '累计',
      'dash.back': '返回',
      'dash.actual': '实际',
      'dash.forecast': '预测',
      'dash.loading': '正在统计…',
      'dash.empty': '所选时间范围内没有用量。',
      'dash.error': '统计加载失败。',
      'dash.retry': '重试',
      'dash.priceTitle': '模型价格',
      'dash.fromDate': '开始日期',
      'dash.toDate': '结束日期',
      'settings.model': '模型',
      'settings.actions': '操作',
      'settings.saveAll': '保存全部',
      'settings.saved': '已保存。',
      'settings.delete': '删除',
      'settings.addModel': '新增模型',
      'settings.modelPlaceholder': 'model 或 provider/model',
      'settings.add': '添加',
      'settings.import': '导入价格表',
      'settings.importHint': '粘贴 JSON：模型映射到四项价格。导入会合并到当前草稿，点「保存全部」后写入。',
      'settings.importAction': '导入',
      'settings.cancel': '取消',
      'settings.imported': '已导入 {count} 个模型，点「保存全部」后写入。',
      'settings.empty': '还没有价格。新增模型或导入价格表。',
      'settings.saveFailed': '价格没有保存成功，请重试。',
      'settings.loadFailed': '价格表加载失败。',
      'settings.retry': '重试',
      'settings.invalidJson': '不是有效的价格表：需要模型到价格的 JSON 对象。',
      'settings.importEmpty': '没有可导入的内容。',
    }

    /** Empty price state used before the Host table resolves. */
    const EMPTY_PRICE_STATE = { status: 'loading', prices: {} }
    /** Same-origin Host route serving the price table. */
    const PRICE_ROUTE = 'plugins/usage-cost/prices'
    /** Same-origin Host route serving one session's per-model token usage. */
    const USAGE_ROUTE = 'plugins/usage-cost/session-usage'
    /** Same-origin Host route serving the cross-session spend dashboard. */
    const SUMMARY_ROUTE = 'plugins/usage-cost/summary'

    /** Default sidebar icon, inlined as SVG data URIs (light, dark, hover). */
    const iconUri = (color) => {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" '
        + 'stroke="' + color + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'
        + '<circle cx="12" cy="12" r="8.5"/>'
        + '<path d="M12 7v10"/>'
        + '<path d="M15.4 9.3C15.4 8 13.9 7 12 7C10.1 7 8.6 8 8.6 9.3C8.6 10.5 9.9 11 12 11.4C14.1 11.8 15.4 12.3 15.4 13.6C15.4 15 13.9 16 12 16C10.1 16 8.6 15 8.6 13.6"/>'
        + '</svg>'
      return `data:image/svg+xml,${encodeURIComponent(svg)}`
    }
    const ICON_MONO_LIGHT = iconUri('#202124')
    const ICON_MONO_DARK = iconUri('#ffffff')
    const ICON_COLOR = iconUri('#3b82f6')

    /**
     * Fetch JSON with a bounded wait.
     * @param {string} url - route.
     * @param {RequestInit} init - fetch options.
     * @param {number} timeoutMs - abort deadline.
     * @returns {Promise<any>} the parsed body.
     */
    async function requestJson(url, init, timeoutMs = 8000) {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeoutMs)
      try {
        const response = await fetch(url, { ...init, signal: controller.signal })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return await response.json()
      } finally {
        clearTimeout(timer)
      }
    }

    // ── tiny observable store ───────────────────────────────────────────────

    /**
     * Minimal external store: stable getSnapshot plus a subscribe pair, the
     * shape the slot renderer turns into a `useXxx` standard hook.
     * @param {unknown} initial - first snapshot.
     * @returns {{ getSnapshot: () => unknown, subscribe: (fn: () => void) => () => void, set: (next: unknown) => void }}
     */
    function createStore(initial) {
      let value = initial
      const listeners = new Set()
      return {
        getSnapshot: () => value,
        subscribe: (listener) => {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        set: (next) => {
          if (Object.is(next, value)) return
          value = next
          for (const listener of [...listeners]) listener()
        },
      }
    }

    // ── formatting ──────────────────────────────────────────────────────────

    function billedInputTokens(usage) {
      return usage.uncachedInputTokens + usage.cacheReadTokens + usage.cacheWriteTokens
    }

    /**
     * Compact token count, matching the shipped chat pill: 517 / 12.2K / 1.2M.
     * @param {number} value - token count.
     * @param {(key: string, params?: object) => string} t - translate seat.
     */
    function formatTokens(value, t) {
      const scaled = (candidate) => candidate >= 100
        ? String(Math.round(candidate))
        : String(Math.round(candidate * 10) / 10)
      if (value < 1_000) return String(value)
      if (value < 1_000_000) return t('number.thousand', { value: scaled(value / 1_000) })
      return t('number.million', { value: scaled(value / 1_000_000) })
    }

    /**
     * Exact integer tokens with locale grouping.
     * @param {number} value - token count.
     * @param {(key: string, params?: object) => string} t - translate seat.
     */
    function formatExactTokens(value, t) {
      const digits = String(value)
      const groups = []
      for (let end = digits.length; end > 0; end -= 3) {
        groups.unshift(digits.slice(Math.max(0, end - 3), end))
      }
      return groups.join(t('number.groupSeparator'))
    }

    /** One cache-read ratio rounded to percent units, ties up. */
    function roundedPercentUnits(cacheReadTokens, denominator, decimalPlaces) {
      const unitsPerPercent = decimalPlaces === 0 ? 1 : 10
      const scale = unitsPerPercent * 100
      const doubledScale = scale * 2
      const denominatorQuotient = Math.floor(denominator / doubledScale)
      const denominatorRemainder = denominator % doubledScale
      let lower = 0
      let upper = scale
      while (lower < upper) {
        const candidate = Math.floor((lower + upper + 1) / 2)
        const factor = candidate * 2 - 1
        const threshold = factor * denominatorQuotient
          + Math.ceil(factor * denominatorRemainder / doubledScale)
        if (cacheReadTokens >= threshold) lower = candidate
        else upper = candidate - 1
      }
      return lower
    }

    function displayPercentUnits(units, decimalPlaces) {
      if (decimalPlaces === 0) return String(units)
      const whole = Math.floor(units / 10)
      const tenths = units % 10
      return tenths === 0 ? String(whole) : `${whole}.${tenths}`
    }

    /**
     * Display-ready cache-hit share of prompt-side input, rounding a partial
     * hit below 100 (the shipped algorithm).
     * @param {{ cacheReadTokens: number, uncachedInputTokens: number, cacheWriteTokens: number }} usage
     * @returns {string | null} percentage text, or null without billed input.
     */
    function cacheHitPercent(usage) {
      const denominator = billedInputTokens(usage)
      if (denominator === 0) return null
      const missedInputTokens = denominator - usage.cacheReadTokens
      if (missedInputTokens === 0) return '100'
      const roundedUnits = roundedPercentUnits(usage.cacheReadTokens, denominator, 0)
      if (roundedUnits < 100) return displayPercentUnits(roundedUnits, 0)
      let distinguishingPlaces = 1
      let scaledDoubleGap = missedInputTokens * 200
      const denominatorTens = Math.floor(denominator / 10)
      while (scaledDoubleGap <= denominatorTens) {
        scaledDoubleGap *= 10
        distinguishingPlaces += 1
      }
      const denominatorOnes = denominator % 10
      let roundedLoss = 5
      for (let loss = 1; loss < 5; loss += 1) {
        const factor = loss * 2 + 1
        const threshold = factor * denominatorTens + Math.floor(factor * denominatorOnes / 10)
        if (scaledDoubleGap <= threshold) {
          roundedLoss = loss
          break
        }
      }
      return `99.${'9'.repeat(distinguishingPlaces - 1)}${10 - roundedLoss}`
    }

    /**
     * Absolute US$ amount: two decimals, with four below one cent so a small
     * session stays readable.
     * @param {number} value - amount in US$.
     */
    function formatUsd(value) {
      const amount = Number.isFinite(value) ? Math.abs(value) : 0
      const sign = value < 0 ? '-' : ''
      if (amount === 0) return `${sign}US$0.00`
      const cents = amount.toFixed(2)
      if (Number(cents) > 0) return `${sign}US$${cents}`
      const exact = amount.toFixed(4)
      return `${sign}US$${Number(exact) > 0 ? exact : '0.00'}`
    }

    /**
     * One per-1M price at the stored precision: up to ten decimals, no
     * forced trailing zeros.
     * @param {number} value - price in US$ per 1M tokens.
     */
    function formatUnitPrice(value) {
      const price = roundPrice(value)
      if (price === 0) return 'US$0.00'
      return `US$${price.toFixed(10).replace(/0+$/, '').replace(/\.$/, '')}`
    }

    /**
     * Estimated cost of one session usage snapshot under one price.
     * @param {object} usage - tokenUsage projection buckets.
     * @param {{ input: number, output: number, cacheRead: number, cacheWrite: number }} price
     */
    function computeCost(usage, price) {
      return (
        usage.uncachedInputTokens * price.input
        + usage.cacheReadTokens * price.cacheRead
        + usage.cacheWriteTokens * price.cacheWrite
        + usage.outputTokens * price.output
      ) / MILLION
    }

    // ── price table ─────────────────────────────────────────────────────────

    /**
     * Read one price from user input or saved data: a finite, non-negative
     * number, or a numeric string. Booleans, null, arrays, and objects are not
     * prices.
     * @param {unknown} value - candidate.
     * @returns {number | null} the price, or null when invalid.
     */
    function toPrice(value) {
      if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : null
      if (typeof value === 'string') {
        const trimmed = value.trim()
        if (trimmed === '') return null
        const parsed = Number(trimmed)
        return Number.isFinite(parsed) && parsed >= 0 ? parsed : null
      }
      return null
    }

    /**
     * Normalize one price to the stored precision: at most ten decimals,
     * never negative. An invalid or negative value becomes 0.
     * @param {unknown} value - candidate.
     * @returns {number} the stored price.
     */
    function roundPrice(value) {
      const parsed = toPrice(value)
      if (parsed === null) return 0
      const rounded = Number(parsed.toFixed(10))
      return Number.isFinite(rounded) ? rounded : 0
    }

    /**
     * Plain decimal text for an input value: no exponent, no trailing zeros.
     * @param {number} value - stored price.
     * @returns {string} editable text.
     */
    function decimalText(value) {
      const amount = Number.isFinite(value) ? value : 0
      if (amount === 0) return '0'
      return amount.toFixed(10).replace(/0+$/, '').replace(/\.$/, '')
    }

    /**
     * Detach one saved price spec, filling absent fields with 0.
     * @param {unknown} raw - saved value.
     */
    function normalizePrice(raw) {
      if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
      const price = {}
      for (const field of FIELDS) {
        price[field] = roundPrice(raw[field])
      }
      return price
    }

    /**
     * Detach the whole saved table.
     * @param {unknown} raw - saved `prices` section.
     * @returns {Record<string, object>} normalized table.
     */
    function normalizeTable(raw) {
      if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {}
      const table = {}
      for (const [key, value] of Object.entries(raw)) {
        const price = normalizePrice(value)
        const name = String(key).trim()
        if (price !== null && name !== '') table[name] = price
      }
      return table
    }

    /** The canonical provider/model spelling for one projection selection. */
    function routeLabel(selection) {
      if (selection === null || typeof selection !== 'object') return null
      const model = typeof selection.model === 'string' ? selection.model : ''
      if (model === '') return null
      const provider = typeof selection.provider === 'string' ? selection.provider : ''
      return provider === '' ? model : `${provider}/${model}`
    }

    /**
     * Detach the Host's per-route usage payload.
     * @param {unknown} raw - `routes` array from the Host route.
     * @returns {object[]} route rows with numeric buckets.
     */
    function normalizeRoutes(raw) {
      if (!Array.isArray(raw)) return []
      const routes = []
      for (const item of raw) {
        if (item === null || typeof item !== 'object') continue
        const provider = typeof item.provider === 'string' ? item.provider : ''
        const model = typeof item.model === 'string' ? item.model : ''
        if (model === '') continue
        const bucket = (field) => {
          const value = Number(item[field])
          return Number.isFinite(value) && value > 0 ? value : 0
        }
        const route = {
          provider,
          model,
          uncachedInputTokens: bucket('uncachedInputTokens'),
          outputTokens: bucket('outputTokens'),
          cacheReadTokens: bucket('cacheReadTokens'),
          cacheWriteTokens: bucket('cacheWriteTokens'),
        }
        if (route.uncachedInputTokens + route.outputTokens + route.cacheReadTokens + route.cacheWriteTokens === 0) continue
        routes.push(route)
      }
      return routes
    }

    /**
     * Find a route in the table: `provider/model` first, then the bare model,
     * each exact then case-insensitive.
     * @param {Record<string, object>} prices - normalized table.
     * @param {{ provider?: string, model?: string } | null} selection - route.
     * @returns {{ key: string, price: object } | null} the saved row, or null when unset.
     */
    function findPriceEntry(prices, selection) {
      if (selection === null || typeof selection !== 'object') return null
      const model = typeof selection.model === 'string' ? selection.model.trim() : ''
      if (model === '') return null
      const provider = typeof selection.provider === 'string' ? selection.provider.trim() : ''
      const candidates = provider === '' ? [model] : [`${provider}/${model}`, model]
      for (const candidate of candidates) {
        const price = prices[candidate]
        if (price !== undefined) return { key: candidate, price }
      }
      const lowered = new Map(Object.keys(prices).map(key => [key.toLowerCase(), key]))
      for (const candidate of candidates) {
        const key = lowered.get(candidate.toLowerCase())
        if (key !== undefined) return { key, price: prices[key] }
      }
      return null
    }

    /**
     * Look a route up in the table.
     * @param {Record<string, object>} prices - normalized table.
     * @param {{ provider?: string, model?: string } | null} selection - route.
     * @returns {object | null} the price, or null when unset.
     */
    function lookupPrice(prices, selection) {
      const entry = findPriceEntry(prices, selection)
      return entry === null ? null : entry.price
    }

    /**
     * Parse the pasted import document: a JSON object of model to price, or
     * this plugin's own `{ version, prices }` envelope. Omitted or invalid
     * price fields become 0, and every kept value is capped at ten decimals.
     * @param {string} text - pasted JSON.
     * @returns {{ table: Record<string, object> } | { error: string }} outcome.
     */
    function parsePriceTable(text) {
      const trimmed = String(text).trim()
      if (trimmed === '') return { error: 'settings.importEmpty' }
      let data
      try {
        data = JSON.parse(trimmed)
      } catch (_error) {
        return { error: 'settings.invalidJson' }
      }
      if (data === null || typeof data !== 'object' || Array.isArray(data)) return { error: 'settings.invalidJson' }
      // Accept the saved file envelope as well as a bare model map.
      const source = data.prices !== null && typeof data.prices === 'object' && !Array.isArray(data.prices)
        ? data.prices
        : data
      const table = {}
      for (const [rawKey, rawValue] of Object.entries(source)) {
        const key = String(rawKey).trim()
        if (key === '') return { error: 'settings.invalidJson' }
        if (rawValue === null || typeof rawValue !== 'object' || Array.isArray(rawValue)) {
          return { error: 'settings.invalidJson' }
        }
        const price = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
        for (const field of FIELDS) {
          const alias = field === 'cacheRead' ? 'cache_read' : field === 'cacheWrite' ? 'cache_write' : field
          const named = Object.prototype.hasOwnProperty.call(rawValue, field) ? field
            : Object.prototype.hasOwnProperty.call(rawValue, alias) ? alias
              : undefined
          if (named === undefined) continue
          price[field] = roundPrice(rawValue[named])
        }
        table[key] = price
      }
      if (Object.keys(table).length === 0) return { error: 'settings.importEmpty' }
      return { table }
    }

    // ── dialog seat ─────────────────────────────────────────────────────────

    /**
     * Trigger-anchored popover seat: open state, refs, CSS anchor identity,
     * outside-pointer and Escape dismissal.
     */
    function useDialogSeat() {
      const [open, setOpen] = React.useState(false)
      const rootRef = React.useRef(null)
      const panelRef = React.useRef(null)
      const reactId = React.useId()
      const anchorName = `--uc-stat-${reactId.replaceAll(':', '')}`
      React.useEffect(() => {
        if (!open) return undefined
        /** Close on a press that starts outside both the trigger and the panel. */
        const onPointerDown = (event) => {
          const target = event.target
          if (rootRef.current !== null && rootRef.current.contains(target)) return
          if (panelRef.current !== null && panelRef.current.contains(target)) return
          setOpen(false)
        }
        const onKeyDown = (event) => {
          if (event.key === 'Escape') setOpen(false)
        }
        // A keyboard-activated sibling control fires click without a
        // pointerdown; the capture phase lets this dialog close before the
        // sibling opens.
        const onClick = (event) => {
          const target = event.target
          if (rootRef.current !== null && rootRef.current.contains(target)) return
          if (panelRef.current !== null && panelRef.current.contains(target)) return
          setOpen(false)
        }
        document.addEventListener('pointerdown', onPointerDown, true)
        document.addEventListener('click', onClick, true)
        document.addEventListener('keydown', onKeyDown)
        return () => {
          document.removeEventListener('pointerdown', onPointerDown, true)
          document.removeEventListener('click', onClick, true)
          document.removeEventListener('keydown', onKeyDown)
        }
      }, [open])
      return { open, setOpen, rootRef, panelRef, anchorName }
    }

    // ── icons ───────────────────────────────────────────────────────────────

    /** Database glyph matching the shipped usage pill. */
    function IconDatabase() {
      return h('svg', {
        viewBox: '0 0 16 16', width: 14, height: 14, fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round',
        'aria-hidden': true, focusable: 'false',
      },
      h('ellipse', { cx: 8, cy: 3.9, rx: 5.1, ry: 2.1 }),
      h('path', { d: 'M2.9 3.9v8.2c0 1.16 2.28 2.1 5.1 2.1s5.1-.94 5.1-2.1V3.9' }),
      h('path', { d: 'M2.9 8c0 1.16 2.28 2.1 5.1 2.1s5.1-.94 5.1-2.1' }))
    }

    /** Coin glyph for the used-quota section heading. */
    function IconCoin() {
      return h('svg', {
        viewBox: '0 0 16 16', width: 14, height: 14, fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round',
        'aria-hidden': true, focusable: 'false',
      },
      h('circle', { cx: 8, cy: 8, r: 5.8 }),
      h('path', { d: 'M8 4.6v6.8' }),
      h('path', { d: 'M9.85 5.9c-.45-.42-1.08-.66-1.85-.66-1.08 0-1.85.52-1.85 1.32 0 .9.72 1.2 1.85 1.42 1.17.22 1.9.6 1.9 1.52 0 .82-.8 1.36-1.9 1.36-.8 0-1.45-.25-1.9-.68' }))
    }

    // ── pill shell ──────────────────────────────────────────────────────────

    /**
     * Trigger plus its portaled dialog.
     * @param {object} props - text/label/title and the panel body.
     */
    function DialogPill(props) {
      const seat = useDialogSeat()
      return h('span', {
        ref: seat.rootRef,
        style: { anchorName: seat.anchorName },
        className: 'uc-anchor',
        'data-composer-stat': 'usage',
      },
      h('button', {
        type: 'button',
        className: 'uc-pill',
        title: props.text,
        'aria-haspopup': 'dialog',
        'aria-expanded': seat.open,
        'aria-label': props.text,
        onClick: () => { seat.setOpen(!seat.open) },
      },
      props.icon,
      h('span', { className: 'uc-label' }, props.label)),
      seat.open ? createPortal(
        h('div', {
          ref: seat.panelRef,
          className: 'uc-panel',
          role: 'dialog',
          'aria-label': props.title,
          style: { positionAnchor: seat.anchorName },
        },
        h('div', { className: 'uc-title' },
          h('span', { className: 'uc-titleLabel' }, props.icon, props.title),
          props.titleValue === undefined ? null : h('span', { className: 'uc-titleValue' }, props.titleValue)),
        h('div', { className: 'uc-titleRule', 'aria-hidden': true }),
        props.children),
        document.body) : null)
    }

    // ── usage rows ──────────────────────────────────────────────────────────

    /**
     * The shipped whole-session token rows.
     * @param {object} props - usage buckets and the locale seat.
     */
    function UsageRows(props) {
      const { usage, t, cacheHit } = props
      const count = (value) => t('usage.count', { count: formatExactTokens(value, t) })
      return h('dl', { className: 'uc-details' },
        cacheHit === null ? null : h(React.Fragment, null,
          h('dt', null, t('usage.cacheHitLabel')),
          h('dd', null, `${cacheHit}%`)),
        h('dt', null, t('usage.input')),
        h('dd', null, count(usage.uncachedInputTokens)),
        h('dt', null, t('usage.cacheRead')),
        h('dd', null, count(usage.cacheReadTokens)),
        usage.cacheWriteTokens === 0 ? null : h(React.Fragment, null,
          h('dt', null, t('usage.cacheWrite')),
          h('dd', null, count(usage.cacheWriteTokens))),
        h('dt', null, t('usage.output')),
        h('dd', null, count(usage.outputTokens)))
    }

    // ── used-quota section ──────────────────────────────────────────────────

    /**
     * Keeps a crash in the added section from taking the shipped token rows
     * (and the whole pill) down with it.
     */
    class SafeSection extends React.Component {
      constructor(props) {
        super(props)
        this.state = { failed: false }
      }

      static getDerivedStateFromError() {
        return { failed: true }
      }

      componentDidCatch(error) {
        console.error('usage-cost: used-quota section crashed:', error)
      }

      render() {
        return this.state.failed ? null : this.props.children
      }
    }

    /**
     * Read-only used-quota section: the session's cost per model and the
     * current model's four unit prices.
     * @param {object} props - selection, usage, price state, route cache actions, locale.
     */
    function QuotaSection(props) {
      const { t, usage, selection, priceState, sessionId } = props
      // Seed from the prefetched cache so the first paint already carries the
      // last known figures instead of flashing a zero total.
      const [routeState, setRouteState] = React.useState(
        () => props.peekRouteUsage(sessionId) ?? { status: 'loading', routes: [] },
      )
      // The last successful route set. A failed or in-flight refresh never
      // empties the model rows: they keep their exact height and merely update
      // their digits when new data arrives.
      const lastRoutes = React.useRef((() => {
        const cached = props.peekRouteUsage(sessionId)
        return cached !== undefined && cached.status === 'ready' ? cached.routes : null
      })())
      const currentSelection = selection === undefined || selection === null
        ? null
        : selection.next ?? selection.lastUsed ?? null
      const billedSelection = selection === undefined || selection === null
        ? null
        : selection.lastUsed ?? selection.next ?? null
      const prices = priceState.prices
      const currentPrice = lookupPrice(prices, currentSelection)
      const billedPrice = lookupPrice(prices, billedSelection)
      const modelLabel = routeLabel(currentSelection) ?? t('quota.unknownModel')

      React.useEffect(() => {
        if (typeof sessionId !== 'string' || sessionId === '') {
          setRouteState({ status: 'error', routes: [] })
          return undefined
        }
        let cancelled = false
        const cached = props.peekRouteUsage(sessionId)
        if (cached !== undefined) setRouteState(cached)
        void props.loadRouteUsage(sessionId, usage).then((state) => {
          if (!cancelled) setRouteState(state)
        })
        return () => { cancelled = true }
      }, [sessionId, usage])

      if (routeState.status === 'ready' && routeState.routes.length > 0) {
        lastRoutes.current = routeState.routes
      }
      const effectiveRoutes = routeState.status === 'ready' && routeState.routes.length > 0
        ? routeState.routes
        : lastRoutes.current

      let routeRows = null
      if (effectiveRoutes !== null && effectiveRoutes.length > 0) {
        routeRows = effectiveRoutes.map((route) => {
          const price = lookupPrice(prices, route)
          const full = route.provider === '' ? route.model : `${route.provider}/${route.model}`
          return {
            key: full,
            label: route.model,
            title: full,
            cost: price === null ? null : computeCost(route, price),
          }
        })
        const repeated = new Map()
        for (const row of routeRows) repeated.set(row.label, (repeated.get(row.label) ?? 0) + 1)
        routeRows = routeRows
          .map((row) => ({ ...row, label: repeated.get(row.label) > 1 ? row.title : row.label }))
          // Stable alphabetical order: a growing cost must not make rows swap
          // places while a run updates them.
          .sort((left, right) => left.title.localeCompare(right.title))
      }
      const totalCost = routeRows !== null
        ? routeRows.reduce((sum, row) => sum + (row.cost ?? 0), 0)
        : routeState.status === 'error'
          ? (billedPrice === null ? 0 : computeCost(usage, billedPrice))
          : null
      // Keep the last known amount while a refresh is in flight: the row keeps
      // its width and only the digits change as a run produces more tokens.
      const lastTotal = React.useRef(null)
      if (totalCost !== null) lastTotal.current = totalCost
      const shownTotal = totalCost !== null ? totalCost : (lastTotal.current ?? 0)
      const priceRow = (label, value) => h(React.Fragment, null,
        h('dt', { className: 'uc-subLabel' }, label),
        h('dd', null, value === null ? '—' : formatUnitPrice(value)))
      // Until the model rows arrive, keep one row in their slot so the panel
      // opens at its final height and only fills in the data later.
      const placeholderSelection = billedSelection ?? currentSelection
      const placeholderTitle = placeholderSelection === null
        ? t('quota.unknownModel')
        : (routeLabel(placeholderSelection) ?? t('quota.unknownModel'))
      const placeholderLabel = placeholderSelection !== null && typeof placeholderSelection.model === 'string'
        ? placeholderSelection.model
        : placeholderTitle
      const placeholderCost = routeState.status === 'error' ? formatUsd(shownTotal) : '—'

      return h(React.Fragment, null,
        h('div', { className: 'uc-sectionTitle' },
          h('span', { className: 'uc-titleLabel' }, h(IconCoin), t('quota.title'))),
        h('div', { className: 'uc-titleRule', 'aria-hidden': true }),
        h('dl', { className: 'uc-details' },
          h('dt', null, t('quota.totalCost')),
          h('dd', null, formatUsd(shownTotal)),
          routeRows === null
            ? h(React.Fragment, null,
              h('dt', { className: 'uc-subLabel', title: placeholderTitle }, placeholderLabel),
              h('dd', { title: placeholderTitle }, placeholderCost))
            : routeRows.map(row => h(React.Fragment, { key: row.key },
              h('dt', { className: 'uc-subLabel', title: row.title }, row.label),
              h('dd', { title: row.title }, row.cost === null ? '—' : formatUsd(row.cost)))),
          h('dt', null, t('quota.currentPrice')),
          h('dd', { className: 'uc-model', title: modelLabel }, modelLabel),
          priceRow(t('quota.priceInput'), currentPrice === null ? null : currentPrice.input),
          priceRow(t('quota.priceOutput'), currentPrice === null ? null : currentPrice.output),
          priceRow(t('quota.priceCacheRead'), currentPrice === null ? null : currentPrice.cacheRead),
          priceRow(t('quota.priceCacheWrite'), currentPrice === null ? null : currentPrice.cacheWrite)))
    }

    // ── price management page ───────────────────────────────────────────────

    /** One price field to its locale key, shared by the table and the editor. */
    const FIELD_LABELS = {
      input: 'quota.priceInput',
      output: 'quota.priceOutput',
      cacheRead: 'quota.priceCacheRead',
      cacheWrite: 'quota.priceCacheWrite',
    }

    /** Draft row values for one saved price, as editable decimal text. */
    function draftRow(price) {
      return {
        input: decimalText(price.input),
        output: decimalText(price.output),
        cacheRead: decimalText(price.cacheRead),
        cacheWrite: decimalText(price.cacheWrite),
      }
    }

    /**
     * Editable price table in Settings → Usage prices. The draft is local
     * until “Save all”; imported rows merge into it first.
     * @param {object} props - price state, write/read actions, locale.
     */
    function PriceSettingsPage(props) {
      const t = props.t
      const priceState = props.usePriceState(value => value)
      const [draft, setDraft] = React.useState(null)
      const [dirty, setDirty] = React.useState(false)
      const [note, setNote] = React.useState(null)
      const [error, setError] = React.useState(null)
      const [busy, setBusy] = React.useState(false)
      const [importOpen, setImportOpen] = React.useState(false)
      const [importText, setImportText] = React.useState('')
      const [newModel, setNewModel] = React.useState('')

      React.useEffect(() => { void props.reloadPrices() }, [])

      // Adopt the saved table whenever the draft is clean, including after a
      // successful save; local edits stay untouched while dirty.
      React.useEffect(() => {
        if (dirty || priceState.status !== 'ready') return
        const next = {}
        for (const [key, price] of Object.entries(priceState.prices)) next[key] = draftRow(price)
        setDraft(next)
      }, [priceState, dirty])

      const editCell = (key, field, value) => {
        setDraft(previous => ({ ...previous, [key]: { ...previous[key], [field]: value } }))
        setDirty(true)
        setNote(null)
        setError(null)
      }
      const removeRow = (key) => {
        setDraft((previous) => {
          const next = { ...previous }
          delete next[key]
          return next
        })
        setDirty(true)
        setNote(null)
        setError(null)
      }
      const addRow = () => {
        const key = newModel.trim()
        if (key === '') return
        setDraft((previous) => {
          if (previous === null || previous[key] !== undefined) return previous
          return {
            ...previous,
            [key]: { input: '0.00', output: '0.00', cacheRead: '0.00', cacheWrite: '0.00' },
          }
        })
        setNewModel('')
        setDirty(true)
        setNote(null)
        setError(null)
      }
      const saveAll = async () => {
        if (draft === null) return
        const table = {}
        for (const [key, row] of Object.entries(draft)) {
          table[key] = {
            input: roundPrice(row.input),
            output: roundPrice(row.output),
            cacheRead: roundPrice(row.cacheRead),
            cacheWrite: roundPrice(row.cacheWrite),
          }
        }
        setBusy(true)
        const saved = await props.savePrices(table)
        setBusy(false)
        if (saved) {
          setDirty(false)
          setNote(t('settings.saved'))
          setError(null)
        } else {
          setError(t('settings.saveFailed'))
        }
      }
      const runImport = () => {
        const parsed = parsePriceTable(importText)
        if (parsed.error !== undefined) {
          setError(t(parsed.error))
          return
        }
        setDraft((previous) => {
          const next = { ...(previous ?? {}) }
          for (const [key, price] of Object.entries(parsed.table)) next[key] = draftRow(price)
          return next
        })
        setImportOpen(false)
        setImportText('')
        setDirty(true)
        setNote(t('settings.imported', { count: Object.keys(parsed.table).length }))
        setError(null)
      }

      const rows = draft === null ? [] : Object.keys(draft).sort((left, right) => left.localeCompare(right))
      return h('div', { className: 'uc-page' },
        h('div', { className: 'uc-actions' },
          h('button', {
            type: 'button', className: 'uc-btn',
            'aria-expanded': importOpen,
            onClick: () => { setImportOpen(!importOpen); setError(null) },
          }, t('settings.import')),
          h('span', { className: 'uc-addGroup' },
            h('input', {
              className: 'uc-input uc-addInput',
              value: newModel,
              placeholder: t('settings.modelPlaceholder'),
              'aria-label': t('settings.addModel'),
              onChange: event => { setNewModel(event.target.value) },
              onKeyDown: (event) => {
                if (event.key !== 'Enter') return
                event.preventDefault()
                addRow()
              },
            }),
            h('button', { type: 'button', className: 'uc-btn', onClick: addRow }, t('settings.add'))),
          h('button', {
            type: 'button', className: 'uc-btn uc-btnPrimary',
            disabled: !dirty || busy,
            onClick: () => { void saveAll() },
          }, t('settings.saveAll'))),
        importOpen ? h('form', {
          className: 'uc-editor',
          onSubmit: (event) => { event.preventDefault(); runImport() },
        },
        h('textarea', {
          className: 'uc-textarea',
          rows: 5,
          spellCheck: false,
          value: importText,
          placeholder: '{"deepseek-chat":{"input":0.27,"output":1.1,"cacheRead":0.07,"cacheWrite":0.27}}',
          'aria-label': t('settings.import'),
          onChange: (event) => { setImportText(event.target.value) },
        }),
        h('p', { className: 'uc-hint' }, t('settings.importHint')),
        h('div', { className: 'uc-actions' },
          h('button', { type: 'submit', className: 'uc-btn uc-btnPrimary' }, t('settings.importAction')),
          h('button', {
            type: 'button', className: 'uc-btn',
            onClick: () => { setImportOpen(false); setImportText(''); setError(null) },
          }, t('settings.cancel')))) : null,
        priceState.status === 'error'
          ? h('div', { className: 'uc-actions' },
            h('p', { className: 'uc-hint' }, t('settings.loadFailed')),
            h('button', {
              type: 'button', className: 'uc-btn uc-btnQuiet',
              onClick: () => { void props.reloadPrices() },
            }, t('settings.retry')))
          : null,
        note === null ? null : h('p', { className: 'uc-hint', role: 'status' }, note),
        error === null ? null : h('p', { className: 'uc-error', role: 'alert' }, error),
        draft === null
          ? h('p', { className: 'uc-hint' }, '…')
          : rows.length === 0
            ? h('p', { className: 'uc-hint' }, t('settings.empty'))
            : h('div', { className: 'uc-priceTable' },
              h('div', { className: 'uc-priceHead' },
                h('span', null, t('settings.model')),
                FIELDS.map(field => h('span', { key: field }, t(FIELD_LABELS[field]))),
                h('span', null, t('settings.actions'))),
              rows.map(key => h('div', { className: 'uc-priceRow', key },
                h('span', { className: 'uc-priceKey', title: key }, key),
                FIELDS.map(field => h('input', {
                  key: field,
                  className: 'uc-input uc-cellInput',
                  type: 'text',
                  inputMode: 'decimal',
                  autoComplete: 'off',
                  spellCheck: false,
                  'aria-label': `${key} ${t(FIELD_LABELS[field])}`,
                  value: draft[key][field],
                  disabled: busy,
                  onChange: (event) => { editCell(key, field, event.target.value) },
                })),
                h('button', {
                  type: 'button',
                  className: 'uc-btn uc-btnQuiet',
                  disabled: busy,
                  'aria-label': `${t('settings.delete')} ${key}`,
                  onClick: () => { removeRow(key) },
                }, t('settings.delete'))))))
    }


    // ── spend dashboard ─────────────────────────────────────────────────────

    /** Time-range modes in menu order. */
    const RANGE_MODES = ['today', 'yesterday', '7d', '30d', 'month', 'lastMonth', 'custom']

    /**
     * Last dashboard response per range key, kept for the page lifetime so a
     * reopened panel paints immediately and refreshes in the background.
     */
    const summaryCache = new Map()

    /** Mode id to locale key. */
    const RANGE_LABELS = {
      today: 'dash.today',
      yesterday: 'dash.yesterday',
      '7d': 'dash.last7',
      '30d': 'dash.last30',
      month: 'dash.thisMonth',
      lastMonth: 'dash.lastMonth',
      custom: 'dash.custom',
    }

    function pad2(value) {
      return String(value).padStart(2, '0')
    }

    function startOfDayMs(value) {
      const date = new Date(value)
      date.setHours(0, 0, 0, 0)
      return date.getTime()
    }

    function addDaysMs(value, days) {
      const date = new Date(value)
      date.setDate(date.getDate() + days)
      return date.getTime()
    }

    function startOfMonthMs(value) {
      const date = new Date(value)
      date.setHours(0, 0, 0, 0)
      date.setDate(1)
      return date.getTime()
    }

    function addMonthsMs(value, months) {
      const date = new Date(value)
      date.setMonth(date.getMonth() + months)
      return date.getTime()
    }

    /** `YYYY-MM-DD` for a date input. */
    function dateInputValue(value) {
      const date = new Date(value)
      return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
    }

    /** Parse a date input back to local midnight, or null. */
    function parseDateValue(text) {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text))
      if (match === null) return null
      const time = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).getTime()
      return Number.isFinite(time) ? time : null
    }

    /**
     * Data range, chart domain, and bucket size for one mode.
     * @param {string} mode - RANGE_MODES id.
     * @param {number} customFrom - custom start (epoch ms).
     * @param {number} customTo - custom end (epoch ms).
     */
    function computeRange(mode, customFrom, customTo) {
      const now = Date.now()
      const today = startOfDayMs(now)
      switch (mode) {
        case 'yesterday':
          return { from: addDaysMs(today, -1), to: today, granularity: 'hour', forecast: false }
        case '7d':
          return { from: addDaysMs(today, -6), to: addDaysMs(today, 1), granularity: 'day', forecast: true }
        case '30d':
          return { from: addDaysMs(today, -29), to: addDaysMs(today, 1), granularity: 'day', forecast: true }
        case 'month': {
          const start = startOfMonthMs(now)
          return { from: start, to: addMonthsMs(start, 1), granularity: 'day', forecast: true }
        }
        case 'lastMonth': {
          const start = startOfMonthMs(addMonthsMs(now, -1))
          return { from: start, to: startOfMonthMs(now), granularity: 'day', forecast: false }
        }
        case 'custom': {
          const start = Number.isFinite(customFrom) ? startOfDayMs(customFrom) : addDaysMs(today, -6)
          const end = Number.isFinite(customTo) ? addDaysMs(startOfDayMs(customTo), 1) : addDaysMs(today, 1)
          const from = Math.min(start, end - 86_400_000)
          const to = Math.max(end, from + 86_400_000)
          return {
            from,
            to,
            granularity: to - from <= 3 * 86_400_000 ? 'hour' : 'day',
            forecast: to > now,
          }
        }
        default:
          return { from: today, to: addDaysMs(today, 1), granularity: 'hour', forecast: true }
      }
    }

    /** Grouped integer for cards and tables. */
    function formatGrouped(value) {
      const number = Math.round(Number.isFinite(value) ? value : 0)
      const lang = document.documentElement.lang || undefined
      try {
        return number.toLocaleString(lang)
      } catch (_error) {
        return String(number)
      }
    }

    /** Trim trailing zeros from fixed-point text. */
    function trimFixed(value, digits) {
      return value.toFixed(digits).replace(/0+$/, '').replace(/\.$/, '')
    }

    /** Compact token count: 万/亿 in Chinese, K/M/B elsewhere. */
    function formatTokenCount(value) {
      const number = Math.round(Number.isFinite(value) ? value : 0)
      const chinese = (document.documentElement.lang || '').toLowerCase().startsWith('zh')
      if (chinese) {
        if (number >= 100_000_000) return `${trimFixed(number / 100_000_000, 2)}亿`
        if (number >= 10_000) return `${trimFixed(number / 10_000, 1)}万`
        return String(number)
      }
      if (number >= 1_000_000_000) return `${trimFixed(number / 1_000_000_000, 2)}B`
      if (number >= 1_000_000) return `${trimFixed(number / 1_000_000, 2)}M`
      if (number >= 1_000) return `${trimFixed(number / 1_000, 1)}K`
      return String(number)
    }

    /** Axis tick amount, e.g. US$0.50 / US$1 / US$1.5. */
    function formatAxisAmount(value) {
      return `US$${trimFixed(value, 2)}`
    }

    /** Short axis date: 12月1日 (zh) or 12/1. */
    function formatDateTick(ms) {
      const date = new Date(ms)
      const chinese = (document.documentElement.lang || '').toLowerCase().startsWith('zh')
      return chinese ? `${date.getMonth() + 1}月${date.getDate()}日` : `${date.getMonth() + 1}/${date.getDate()}`
    }

    /** Day key matching the Host aggregator. */
    function dayKeyOf(ms) {
      const date = new Date(ms)
      return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
    }

    // ── chart ───────────────────────────────────────────────────────────────

    /**
     * Cumulative spend line with a dashed forecast tail.
     * @param {{ t: Function, summary: object, range: object }} props
     */
    function SpendChart(props) {
      const { t, summary, range } = props
      const [hover, setHover] = React.useState(null)
      const svgRef = React.useRef(null)
      const now = Date.now()
      const cut = Math.min(Math.max(now, range.from), range.to)
      const spendByKey = new Map()
      for (const bucket of summary.series) spendByKey.set(bucket.key, bucket.spend)

      // One entry per calendar bucket: its own spend and the cumulative total
      // through its end — the hover tooltip reports the former.
      const buckets = []
      let cumulative = 0
      if (range.granularity === 'hour') {
        let cursor = new Date(range.from)
        cursor.setMinutes(0, 0, 0)
        while (cursor.getTime() < range.to) {
          const key = `${dayKeyOf(cursor.getTime())}T${pad2(cursor.getHours())}`
          const spend = spendByKey.get(key) ?? 0
          cumulative += spend
          const start = cursor.getTime()
          const end = Math.min(start + 3_600_000, range.to)
          buckets.push({ start, end, spend, cumulative })
          cursor = new Date(end)
        }
      } else {
        let cursor = startOfDayMs(range.from)
        while (cursor < range.to) {
          const key = dayKeyOf(cursor)
          const spend = spendByKey.get(key) ?? 0
          cumulative += spend
          const end = Math.min(addDaysMs(cursor, 1), range.to)
          buckets.push({ start: cursor, end, spend, cumulative })
          cursor = addDaysMs(cursor, 1)
        }
      }
      const observed = cumulative
      const points = [[range.from, 0]]
      for (const bucket of buckets) {
        if (bucket.end <= cut) points.push([bucket.end, bucket.cumulative])
      }
      if (cut > range.from && points[points.length - 1][0] < cut) points.push([cut, observed])
      const projected = range.forecast && cut < range.to && observed > 0
        ? observed + (observed / Math.max(cut - range.from, 1)) * (range.to - cut)
        : null

      // A long leading stretch of zero spend is compressed into a narrow band
      // so the actual usage gets most of the width. The x scale is piecewise;
      // hover reads its inverse so the marker stays on the drawn line.
      const totalSpan = Math.max(range.to - range.from, 1)
      const firstActive = buckets.findIndex(bucket => bucket.spend > 0)
      const zeroEndTime = firstActive > 0 ? buckets[firstActive].start : range.from
      const zeroSpan = zeroEndTime - range.from
      const compress = firstActive > 0 && zeroSpan / totalSpan >= 0.25

      const width = 720
      const height = 240
      const padding = { left: 56, right: 18, top: 14, bottom: 26 }
      const innerWidth = width - padding.left - padding.right
      const maxY = Math.max(observed, projected ?? 0, 0.01) * 1.15
      const zeroWidth = compress ? Math.min(Math.max(innerWidth * 0.15, 44), 120) : 0
      const activeSpan = Math.max(range.to - zeroEndTime, 1)
      const x = (ms) => {
        if (!compress) return padding.left + ((ms - range.from) / totalSpan) * innerWidth
        if (ms <= zeroEndTime) {
          return padding.left + ((ms - range.from) / Math.max(zeroSpan, 1)) * zeroWidth
        }
        return padding.left + zeroWidth + ((ms - zeroEndTime) / activeSpan) * (innerWidth - zeroWidth)
      }
      const timeAt = (viewX) => {
        const inner = Math.min(Math.max(viewX - padding.left, 0), innerWidth)
        if (!compress) return range.from + (inner / innerWidth) * totalSpan
        if (inner <= zeroWidth) return range.from + (inner / Math.max(zeroWidth, 1)) * zeroSpan
        return zeroEndTime + ((inner - zeroWidth) / Math.max(innerWidth - zeroWidth, 1)) * activeSpan
      }
      const y = (value) => height - padding.bottom
        - (value / maxY) * (height - padding.top - padding.bottom)
      const path = (list) => list.map(([ms, value]) => `${x(ms).toFixed(1)},${y(value).toFixed(1)}`).join(' ')
      const areaPath = (list) => {
        const body = list.map(([ms, value]) => `L${x(ms).toFixed(1)},${y(value).toFixed(1)}`).join(' ')
        const baseline = y(0).toFixed(1)
        const first = x(list[0][0]).toFixed(1)
        const last = x(list[list.length - 1][0]).toFixed(1)
        return `M${first},${baseline} ${body} L${last},${baseline} Z`
      }

      const yTicks = [0, maxY / 3, (maxY * 2) / 3, maxY]
      const xTicks = compress
        ? [range.from, zeroEndTime, zeroEndTime + activeSpan * 0.5, range.to]
        : [0, 0.25, 0.5, 0.75, 1].map((ratio) => range.from + totalSpan * ratio)
      const forecastPoints = projected === null ? [] : [[cut, observed], [range.to, projected]]
      const showForecast = forecastPoints.length > 0

      /**
       * Follow the pointer across the drawn line: the guide and marker move
       * continuously, while the tooltip reports the nearest bucket (past spend
       * or forecast-spend for that period).
       */
      const onPointerMove = (event) => {
        const svg = svgRef.current
        if (svg === null) return
        const rect = svg.getBoundingClientRect()
        if (rect.width === 0) return
        const viewX = ((event.clientX - rect.left) / rect.width) * width
        const time = timeAt(viewX)
        const past = time <= cut
        if (!past && projected === null) {
          setHover(null)
          return
        }

        // Interpolate the same polyline the SVG draws so the marker sits on
        // the line even between two bucket boundaries.
        let value
        if (past) {
          let segment = 0
          while (segment < points.length - 1 && points[segment + 1][0] < time) segment += 1
          const [startMs, startValue] = points[segment]
          const next = points[segment + 1]
          if (next === undefined) {
            value = startValue
          } else {
            const span = next[0] - startMs
            const fraction = span <= 0 ? 0 : Math.min(Math.max((time - startMs) / span, 0), 1)
            value = startValue + (next[1] - startValue) * fraction
          }
        } else {
          value = observed + (observed / Math.max(cut - range.from, 1)) * (time - cut)
        }

        // Nearest bucket, also for the forecast tail; clamped at both ends.
        let index = 0
        if (buckets.length > 0) {
          index = buckets.length - 1
          for (let candidate = 0; candidate < buckets.length; candidate += 1) {
            if (buckets[candidate].start <= time) index = candidate
            else break
          }
        }
        const bucket = buckets[index]
        if (bucket === undefined) {
          setHover(null)
          return
        }

        let amount
        let forecast = false
        if (past) {
          amount = formatUsd(bucket.spend)
        } else {
          forecast = true
          const slope = observed / Math.max(cut - range.from, 1)
          const overlapStart = Math.max(bucket.start, cut)
          const overlapEnd = Math.min(bucket.end, range.to)
          amount = formatUsd(Math.max(0, slope * Math.max(overlapEnd - overlapStart, 0)))
        }

        const pointerX = x(time)
        const pointerY = y(value)
        const top = (pointerY / height) * rect.height
        setHover({
          x: pointerX,
          y: pointerY,
          left: Math.min(Math.max((pointerX / width) * rect.width, 84), rect.width - 84),
          top,
          below: top < 64,
          forecast,
          label: range.granularity === 'hour'
            ? `${formatDateTick(bucket.start)} ${pad2(new Date(bucket.start).getHours())}:00`
            : formatDateTick(bucket.start),
          amount,
          cumulative: formatUsd(value),
        })
      }

      return h('div', { className: 'uc-chart' },
        h('svg', {
          ref: svgRef,
          className: 'uc-chartSvg',
          viewBox: `0 0 ${width} ${height}`,
          role: 'img',
          'aria-label': t('dash.spend'),
          onPointerMove,
          onPointerLeave: () => setHover(null),
        },
        yTicks.map((tick, index) => h('g', { key: `y${index}` },
          h('line', {
            x1: padding.left, x2: width - padding.right,
            y1: y(tick), y2: y(tick),
            stroke: 'var(--dsw-alias-border-l1)',
            strokeWidth: 1,
          }),
          h('text', {
            x: padding.left - 8, y: y(tick) + 3,
            textAnchor: 'end',
            fill: 'var(--dsw-alias-label-tertiary)',
            fontSize: 10,
          }, formatAxisAmount(tick)))),
        xTicks.map((tick, index) => h('text', {
          key: `x${index}`,
          x: Math.min(Math.max(x(tick), padding.left), width - padding.right),
          y: height - 8,
          textAnchor: index === 0 ? 'start' : index === xTicks.length - 1 ? 'end' : 'middle',
          fill: 'var(--dsw-alias-label-tertiary)',
          fontSize: 10,
        }, range.granularity === 'hour'
          ? `${pad2(new Date(tick).getHours())}:00`
          : formatDateTick(tick))),
        h('path', {
          d: areaPath(points),
          fill: 'var(--dsw-alias-state-success-primary)',
          opacity: 0.08,
        }),
        h('polyline', {
          points: path(points),
          fill: 'none',
          stroke: 'var(--dsw-alias-state-success-primary)',
          strokeWidth: 2,
          strokeLinejoin: 'round',
        }),
        showForecast ? h('path', {
          d: areaPath(forecastPoints),
          fill: 'var(--dsw-alias-state-warn-primary)',
          opacity: 0.1,
        }) : null,
        showForecast ? h('polyline', {
          points: path(forecastPoints),
          fill: 'none',
          stroke: 'var(--dsw-alias-state-warn-primary)',
          strokeWidth: 2,
          strokeDasharray: '5 5',
          strokeLinejoin: 'round',
        }) : null,
        cut > range.from && cut < range.to ? h('line', {
          x1: x(cut), x2: x(cut),
          y1: padding.top, y2: height - padding.bottom,
          stroke: 'var(--dsw-alias-border-l2)',
          strokeDasharray: '3 4',
        }) : null,
        compress ? h('g', { 'aria-hidden': true },
          h('line', {
            x1: x(zeroEndTime), x2: x(zeroEndTime),
            y1: padding.top, y2: height - padding.bottom,
            stroke: 'var(--dsw-alias-border-l2)',
            strokeDasharray: '2 4',
            opacity: 0.7,
          }),
          h('path', {
            d: `M${(x(zeroEndTime) - 5).toFixed(1)},${height - padding.bottom + 4} l4,-9 M${(x(zeroEndTime) + 1).toFixed(1)},${height - padding.bottom + 4} l4,-9`,
            stroke: 'var(--dsw-alias-label-tertiary)',
            strokeWidth: 1.2,
            fill: 'none',
          })) : null,
        hover === null ? null : h('line', {
          x1: hover.x, x2: hover.x,
          y1: padding.top, y2: height - padding.bottom,
          stroke: 'var(--dsw-alias-border-l3)',
          strokeWidth: 1,
        }),
        h('circle', {
          cx: x(cut), cy: y(observed), r: 3.5,
          fill: 'var(--dsw-alias-bg-base)',
          stroke: 'var(--dsw-alias-state-success-primary)',
          strokeWidth: 2,
        }),
        showForecast ? h('circle', {
          cx: x(range.to), cy: y(projected), r: 3,
          fill: 'var(--dsw-alias-bg-base)',
          stroke: 'var(--dsw-alias-state-warn-primary)',
          strokeWidth: 2,
        }) : null,
        hover === null ? null : h('circle', {
          cx: hover.x, cy: hover.y, r: 4,
          fill: 'var(--dsw-alias-bg-base)',
          stroke: hover.forecast ? 'var(--dsw-alias-state-warn-primary)' : 'var(--dsw-alias-state-success-primary)',
          strokeWidth: 2,
        })),
        h('div', { className: 'uc-legend' },
          h('span', { className: 'uc-legendItem' },
            h('span', { className: 'uc-legendGreen' }),
            t('dash.actual')),
          showForecast ? h('span', { className: 'uc-legendItem' },
            h('span', { className: 'uc-legendYellow' }),
            t('dash.forecast')) : null),
        hover === null ? null : h('div', {
          className: hover.below ? 'uc-chartTip uc-chartTipBelow' : 'uc-chartTip',
          style: { left: `${hover.left}px`, top: `${hover.top}px` },
        },
        h('div', { className: 'uc-chartTipLabel' },
          hover.forecast ? `${t('dash.forecast')} · ${hover.label}` : hover.label),
        h('div', {
          className: hover.forecast ? 'uc-chartTipValue uc-chartTipValueForecast' : 'uc-chartTipValue',
        }, hover.amount),
        h('div', { className: 'uc-chartTipSub' }, `${t('dash.cumulative')} ${hover.cumulative}`)))
    }


    // ── model detail table ──────────────────────────────────────────────────

    /**
     * Per-model usage table with a sortable cost column.
     * @param {{ t: Function, models: object[], sortDesc: boolean, onToggleSort: Function }} props
     */
    function ModelUsageTable(props) {
      const { t, models, sortDesc, onToggleSort } = props
      const rows = [...models].sort((left, right) => (sortDesc
        ? right.spend - left.spend
        : left.spend - right.spend))
      if (rows.length === 0) {
        return h('p', { className: 'uc-hint' }, t('dash.empty'))
      }
      return h('div', { className: 'uc-table' },
        h('div', { className: 'uc-tableHead' },
          h('span', null, t('dash.model')),
          h('span', null, t('dash.requestsShort')),
          h('span', null, t('dash.input')),
          h('span', null, t('dash.cacheRead')),
          h('span', null, t('dash.cacheWrite')),
          h('span', null, t('dash.output')),
          h('button', {
            type: 'button',
            className: 'uc-sortBtn',
            onClick: onToggleSort,
            'aria-label': t('dash.cost'),
          }, t('dash.cost'), h('span', { 'aria-hidden': true }, sortDesc ? '↓' : '↑'))),
        rows.map((row) => h('div', { className: 'uc-tableRow', key: `${row.provider}/${row.model}` },
          h('span', { className: 'uc-tableModel', title: `${row.provider}/${row.model}` }, row.model),
          h('span', null, formatGrouped(row.requests)),
          h('span', null, formatTokenCount(row.uncachedInputTokens)),
          h('span', null, formatTokenCount(row.cacheReadTokens)),
          h('span', null, row.cacheWriteTokens === 0 ? '-' : formatTokenCount(row.cacheWriteTokens)),
          h('span', null, formatTokenCount(row.outputTokens)),
          h('span', { className: 'uc-tableCost' }, formatUsd(row.spend)))))
    }

    // ── time range menu ─────────────────────────────────────────────────────

    /**
     * Rounded time-range chip with its dropdown menu.
     * @param {{ t: Function, mode: string, onChange: Function }} props
     */
    function TimeRangeMenu(props) {
      const { t, mode, onChange } = props
      const [open, setOpen] = React.useState(false)
      const rootRef = React.useRef(null)
      React.useEffect(() => {
        if (!open) return undefined
        const onPointerDown = (event) => {
          if (rootRef.current !== null && !rootRef.current.contains(event.target)) setOpen(false)
        }
        const onKeyDown = (event) => {
          if (event.key === 'Escape') setOpen(false)
        }
        document.addEventListener('pointerdown', onPointerDown, true)
        document.addEventListener('keydown', onKeyDown)
        return () => {
          document.removeEventListener('pointerdown', onPointerDown, true)
          document.removeEventListener('keydown', onKeyDown)
        }
      }, [open])
      return h('div', { ref: rootRef, className: 'uc-menuWrap' },
        h('button', {
          type: 'button',
          className: 'uc-chip',
          'aria-haspopup': 'menu',
          'aria-expanded': open,
          onClick: () => setOpen(!open),
        },
        h('span', null, t('dash.timeDimension')),
        h('span', { className: 'uc-chipDivider', 'aria-hidden': true }),
        h('span', { className: 'uc-chipValue' }, t(RANGE_LABELS[mode])),
        h('svg', {
          width: 12, height: 12, viewBox: '0 0 16 16', fill: 'none',
          stroke: 'currentColor', strokeWidth: 1.5, 'aria-hidden': true,
          className: open ? 'uc-chevron uc-chevronOpen' : 'uc-chevron',
        }, h('path', { d: 'm4 6 4 4 4-4' }))),
        open ? h('div', { className: 'uc-menu', role: 'menu' },
          RANGE_MODES.map(id => h('button', {
            key: id,
            type: 'button',
            role: 'menuitemradio',
            'aria-checked': mode === id,
            className: 'uc-menuItem',
            onClick: () => { onChange(id); setOpen(false) },
          },
          h('span', null, t(RANGE_LABELS[id])),
          mode === id ? h('span', { className: 'uc-menuCheck', 'aria-hidden': true }, '✓') : null))) : null)
    }

    // ── dashboard ───────────────────────────────────────────────────────────

    /**
     * Spend summary above the price table: all-time total, range cards, the
     * cumulative chart with its forecast tail, and the per-model detail view.
     * @param {object} props - the management page's injected face and locale.
     */
    function SummaryDashboard(props) {
      const { t } = props
      const today = startOfDayMs(Date.now())
      const [mode, setMode] = React.useState('today')
      const [customFrom, setCustomFrom] = React.useState(() => addDaysMs(today, -6))
      const [customTo, setCustomTo] = React.useState(today)
      const [detailOpen, setDetailOpen] = React.useState(false)
      const [sortDesc, setSortDesc] = React.useState(true)
      const [attempt, setAttempt] = React.useState(0)
      const priceState = props.usePriceState(value => value)
      const range = computeRange(mode, customFrom, customTo)
      const rangeKey = `${range.from}|${range.to}|${range.granularity}`
      const [view, setView] = React.useState(() => {
        const cached = summaryCache.get(rangeKey)
        return cached === undefined
          ? { key: rangeKey, status: 'loading', data: null }
          : { key: rangeKey, status: 'ready', data: cached }
      })
      // A cached range paints on the very first frame; the request below only
      // refreshes it in place, so reopening the panel never blanks the data.
      const cacheHit = summaryCache.get(rangeKey)
      const data = view.key === rangeKey ? view.data : (cacheHit ?? null)
      const status = view.key === rangeKey
        ? view.status
        : (cacheHit === undefined ? 'loading' : 'ready')

      React.useEffect(() => {
        let cancelled = false
        const cached = summaryCache.get(rangeKey)
        setView({
          key: rangeKey,
          status: cached === undefined ? 'loading' : 'ready',
          data: cached ?? null,
        })
        const url = `${SUMMARY_ROUTE}?from=${range.from}&to=${range.to}&granularity=${range.granularity}`
        requestJson(url, {
          cache: 'no-store',
          headers: { accept: 'application/json' },
        }, 30_000).then((body) => {
          if (cancelled) return
          summaryCache.set(rangeKey, body)
          if (summaryCache.size > 16) summaryCache.delete(summaryCache.keys().next().value)
          setView({ key: rangeKey, status: 'ready', data: body })
        }).catch(() => {
          if (cancelled) return
          setView(previous => previous.key === rangeKey
            ? { ...previous, status: 'error' }
            : { key: rangeKey, status: 'error', data: null })
        })
        return () => { cancelled = true }
      }, [rangeKey, priceState, attempt])

      const all = data === null || data.all === undefined ? null : data.all
      const rangeData = data === null || data.range === undefined ? null : data.range
      const models = data === null || !Array.isArray(data.models) ? [] : data.models

      if (detailOpen) {
        return h('section', { className: 'uc-dash' },
          h('div', { className: 'uc-detailCard' },
            h('div', { className: 'uc-detailHead' },
              h('div', null,
                h('h3', { className: 'uc-detailTitle' }, t('dash.byModel')),
                h('p', { className: 'uc-detailSub' }, t('dash.byModelSub'))),
              h('button', {
                type: 'button', className: 'uc-btn',
                onClick: () => setDetailOpen(false),
              }, t('dash.back'))),
            data === null && status === 'error'
              ? h('div', { className: 'uc-actions' },
                h('p', { className: 'uc-hint' }, t('dash.error')),
                h('button', {
                  type: 'button', className: 'uc-btn uc-btnQuiet',
                  onClick: () => setAttempt(current => current + 1),
                }, t('dash.retry')))
              : h(ModelUsageTable, {
                t,
                models,
                sortDesc,
                onToggleSort: () => setSortDesc(current => !current),
              })))
      }

      const statCard = (label, value, unit) => h('div', { className: 'uc-statCard' },
        h('span', { className: 'uc-statLabel' }, label),
        h('span', { className: 'uc-statValue' }, value,
          unit === undefined ? null : h('span', { className: 'uc-statUnit' }, unit)))

      return h('section', { className: 'uc-dash' },
        h('div', { className: 'uc-dashTotal' },
          h('span', { className: 'uc-dashTotalLabel' }, t('dash.totalSpent')),
          h('span', { className: 'uc-dashTotalValue' }, all === null ? '—' : formatUsd(all.spend))),
        h('div', { className: 'uc-filters' },
          h(TimeRangeMenu, { t, mode, onChange: setMode }),
          h('button', {
            type: 'button',
            className: 'uc-link',
            onClick: () => {
              setMode('today')
              setCustomFrom(addDaysMs(startOfDayMs(Date.now()), -6))
              setCustomTo(startOfDayMs(Date.now()))
            },
          }, t('dash.clear'))),
        mode === 'custom' ? h('div', { className: 'uc-customRange' },
          h('label', { className: 'uc-dateLabel' }, t('dash.fromDate'),
            h('input', {
              type: 'date',
              className: 'uc-dateInput',
              value: dateInputValue(customFrom),
              max: dateInputValue(customTo),
              onChange: (event) => {
                const value = parseDateValue(event.target.value)
                if (value !== null) setCustomFrom(value)
              },
            })),
          h('span', { className: 'uc-dateSep', 'aria-hidden': true }, '–'),
          h('label', { className: 'uc-dateLabel' }, t('dash.toDate'),
            h('input', {
              type: 'date',
              className: 'uc-dateInput',
              value: dateInputValue(customTo),
              min: dateInputValue(customFrom),
              onChange: (event) => {
                const value = parseDateValue(event.target.value)
                if (value !== null) setCustomTo(value)
              },
            }))) : null,
        h('div', { className: 'uc-cardRow' },
          statCard(t('dash.spend'), rangeData === null ? '—' : formatUsd(rangeData.spend)),
          statCard(t('dash.requests'), rangeData === null ? '—' : formatGrouped(rangeData.requests), t('dash.times')),
          statCard(t('dash.tokens'), rangeData === null ? '—' : formatGrouped(rangeData.tokens))),
        h('div', { className: 'uc-chartCard' },
          h('div', { className: 'uc-chartHead' },
            h('span', { className: 'uc-chartTitle' }, rangeData === null ? '—' : formatUsd(rangeData.spend)),
            h('button', {
              type: 'button', className: 'uc-btn',
              onClick: () => setDetailOpen(true),
            }, t('dash.usageDetail'), h('span', { 'aria-hidden': true, className: 'uc-chevronNext' }, '›'))),
          data === null && status === 'error'
            ? h('div', { className: 'uc-actions' },
              h('p', { className: 'uc-hint' }, t('dash.error')),
              h('button', {
                type: 'button', className: 'uc-btn uc-btnQuiet',
                onClick: () => setAttempt(current => current + 1),
              }, t('dash.retry')))
            : null,
          status === 'loading' && data === null
            ? h('p', { className: 'uc-hint' }, t('dash.loading'))
            : null,
          data !== null && rangeData !== null && rangeData.requests > 0
            ? h(SpendChart, { t, summary: data, range })
            : data !== null
              ? h('p', { className: 'uc-hint' }, t('dash.empty'))
              : null))
    }

    // ── sidebar entry ───────────────────────────────────────────────────────

    /**
     * Sidebar rail icon: black on the light theme, white on the dark theme,
     * and the full-color artwork while the row is hovered.
     * @param {{ size?: number, active?: boolean }} props - owner presentation.
     */
    function SidebarCostIcon(props) {
      const size = typeof props.size === 'number' && props.size > 0 ? props.size : 16
      const style = { width: `${size}px`, height: `${size}px` }
      return h('span', { className: 'uc-nav', style, 'aria-hidden': true },
        h('img', { className: 'uc-nav-img uc-nav-mono-light', src: ICON_MONO_LIGHT, alt: '' }),
        h('img', { className: 'uc-nav-img uc-nav-mono-dark', src: ICON_MONO_DARK, alt: '' }),
        h('img', { className: 'uc-nav-img uc-nav-color', src: ICON_COLOR, alt: '' }))
    }

    /**
     * Page frame for the sidebar panel: title, description, and the editable
     * price table.
     * @param {object} props - the management page's injected face and locale.
     */
    function UsageCostPanel(props) {
      const t = props.t
      return h('div', { className: 'uc-mainPage' },
        h('div', { className: 'uc-mainInner' },
          h('header', null,
            h('h1', { className: 'uc-mainTitle' }, t('settings.nav')),
            h('p', { className: 'uc-mainSub' }, t('dash.pageSub'))),
          h(SummaryDashboard, props),
          h('div', { className: 'uc-rule', 'aria-hidden': true }),
          h('h2', { className: 'uc-blockTitle' }, t('dash.priceTitle')),
          h('p', { className: 'uc-blockSub' }, t('settings.description')),
          h(PriceSettingsPage, props)))
    }

    // ── the dock entry ──────────────────────────────────────────────────────

    /**
     * Replacement for the shipped `usage` pill: identical compact reading,
     * plus the used-quota section inside its dialog.
     * @param {object} props - standard slot props, injected hooks and actions.
     */
    function UsageCostPill(props) {
      const t = props.t
      const mode = props.usePerformanceUsage(value => value)
      const usage = props.useProjection('tokenUsage')
      const selection = props.useProjection('modelSelection')
      const priceState = props.usePriceState(value => value)

      // Prefetch as soon as the session's usage is known so the model rows are
      // already cached when the dialog opens (no height jump on first paint).
      React.useEffect(() => {
        if (usage === undefined) return undefined
        if (typeof props.sessionId !== 'string' || props.sessionId === '') return undefined
        void props.loadRouteUsage(props.sessionId, usage)
        return undefined
      }, [props.sessionId, usage])

      if (usage === undefined) return null
      if (billedInputTokens(usage) === 0 && usage.outputTokens === 0) return null
      const cacheHit = cacheHitPercent(usage)
      const cacheHitText = cacheHit === null ? null : t('usage.cacheHit', { percent: cacheHit })
      const icon = h(IconDatabase)
      const renderQuota = (bare) => h(SafeSection, null,
        h(QuotaSection, {
          t,
          usage,
          selection,
          priceState,
          sessionId: props.sessionId,
          bare,
          peekRouteUsage: props.peekRouteUsage,
          loadRouteUsage: props.loadRouteUsage,
        }))
      // Compact keeps a click-open entry so prices stay editable there too.
      if (mode === 'compact') {
        const compactText = cacheHitText ?? t('quota.title')
        return h(DialogPill, { icon, text: compactText, label: compactText, title: t('quota.title') }, renderQuota(true))
      }
      const total = billedInputTokens(usage) + usage.outputTokens
      const totalText = t('usage.count', { count: formatTokens(total, t) })
      const text = cacheHitText === null ? totalText : `${totalText} · ${cacheHitText}`
      const label = cacheHitText === null
        ? totalText
        : h(React.Fragment, null,
          totalText,
          h('span', { className: 'uc-sep', 'aria-hidden': true }, '·'),
          cacheHitText)
      return h(DialogPill, {
        icon,
        text,
        label,
        title: t('usage.title'),
        titleValue: t('usage.count', { count: formatExactTokens(total, t) }),
      },
      h(UsageRows, { usage, t, cacheHit }),
      renderQuota(false))
    }

    // ── styles ──────────────────────────────────────────────────────────────

    const CSS = `
.uc-anchor {
  display: inline-flex;
  min-width: 0;
  font-size: calc(var(--dsh-content-font-size-secondary, 13px) - 1px);
  line-height: calc(20px + var(--dsh-content-font-delta-secondary, 0px));
}
.uc-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  box-sizing: border-box;
  max-width: 100%;
  padding: 1px 8px;
  border: none;
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  font: inherit;
  font-variant-numeric: tabular-nums;
  line-height: inherit;
  white-space: nowrap;
}
.uc-pill svg { width: 14px; height: 14px; flex: none; }
button.uc-pill { cursor: pointer; }
button.uc-pill[aria-expanded='true'] {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-secondary);
}
@media (hover: hover) {
  button.uc-pill:hover {
    background: var(--dsw-alias-interactive-bg-hover);
    color: var(--dsw-alias-label-secondary);
  }
}
.uc-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.uc-sep { color: var(--dsw-alias-separator-primary); margin: 0 6px; }
.uc-panel {
  position: fixed;
  z-index: 1100;
  box-sizing: border-box;
  /* A fixed width keeps the dialog from resizing while a run updates the
     total and appends model rows. */
  width: min(340px, calc(100vw - 24px));
  min-width: min(300px, calc(100vw - 24px));
  max-width: min(440px, calc(100vw - 24px));
  padding: 16px;
  border: 0;
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-specific-menu);
  backdrop-filter: var(--dsw-menu-backdrop-filter);
  --dsw-elevation-stroke-color: var(--dsw-alias-border-l1);
  box-shadow: var(--dsw-elevation-prominent);
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
  cursor: default;
  max-height: calc(100dvh - 12px - max(12px, var(--dsh-frame-overlay-top, 12px)));
  overflow-x: hidden;
  overflow-y: auto;
  scrollbar-gutter: stable;
  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);
  --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);
  position-area: none;
  /* Anchor insets stay linear because scroll compensation runs after layout;
     a clamp would drift from a sticky trigger while the transcript grows. */
  top: max(12px, var(--dsh-frame-overlay-top, 12px));
  bottom: calc(anchor(top) + 8px);
  left: anchor(left);
  right: 12px;
  position-try-fallbacks: --uc-stat-window, --uc-stat-opposite, --uc-stat-wide-opposite, --uc-stat-tall, --uc-stat-viewport;
  align-self: end;
  justify-self: start;
  height: fit-content;
  min-height: 0;
  margin: 0;
}
.uc-title, .uc-sectionTitle {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 8px;
  color: var(--dsw-alias-label-primary);
  font-weight: 500;
}
.uc-sectionTitle { margin-top: 14px; }
.uc-titleRule { margin-bottom: 10px; border-top: 0.5px solid var(--dsw-alias-border-l2); }
.uc-titleValue { font-variant-numeric: tabular-nums; }
.uc-titleLabel { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
.uc-titleLabel svg { width: 14px; height: 14px; flex: none; }
.uc-details {
  display: grid;
  grid-template-columns: minmax(76px, auto) minmax(0, 1fr);
  gap: 6px 16px;
  margin: 0;
  color: var(--dsw-alias-label-tertiary);
}
.uc-details dt, .uc-details dd { min-width: 0; margin: 0; }
.uc-details dt { overflow-wrap: anywhere; }
.uc-details dd {
  color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
  text-align: right;
}
.uc-subLabel { padding-left: 12px; }
.uc-model { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.uc-hint {
  margin: 8px 0 0;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  line-height: 16px;
}
.uc-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 12px; }
.uc-btn {
  height: 26px;
  padding: 0 10px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-sm);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  cursor: pointer;
  transition: background-color 120ms ease, border-color 120ms ease;
}
.uc-btn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
.uc-btn:disabled { opacity: 0.4; cursor: default; }
.uc-btn:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }
.uc-btnPrimary {
  border-color: var(--dsw-alias-button-primary-fill);
  background: var(--dsw-alias-button-primary-fill);
  color: var(--dsw-alias-label-primary-foreground);
}
.uc-btnPrimary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); }
.uc-btnQuiet { border-color: transparent; color: var(--dsw-alias-label-tertiary); }
.uc-editor { margin-top: 12px; padding-top: 12px; border-top: 0.5px solid var(--dsw-alias-border-l2); }
.uc-editorTitle { color: var(--dsw-alias-label-secondary); margin-bottom: 8px; }
.uc-fields { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 8px 12px; }
.uc-field { display: flex; flex-direction: column; gap: 4px; color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 16px; }
.uc-input {
  height: 28px;
  padding: 0 8px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.uc-input:focus, .uc-textarea:focus {
  outline: none;
  border-color: var(--dsw-alias-border-l3);
  box-shadow: 0 0 0 1px var(--dsw-alias-state-business-primary);
}
.uc-textarea {
  display: block;
  width: 100%;
  box-sizing: border-box;
  min-height: 88px;
  padding: 8px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 11px;
  line-height: 16px;
  font-family: var(--ds-font-family-code);
  resize: vertical;
}
.uc-textarea::placeholder { color: var(--dsw-alias-label-caption); }
.uc-error { margin: 8px 0 0; color: var(--dsw-alias-state-error-primary); font-size: 11px; line-height: 16px; }
.uc-page { display: flex; flex-direction: column; gap: 12px; width: 100%; max-width: 760px; color: var(--dsw-alias-label-primary); }
.uc-mainPage {
  box-sizing: border-box;
  height: 100%;
  overflow-y: auto;
  padding: 28px clamp(18px, 4vw, 48px) 48px;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
}
.uc-mainInner { display: flex; flex-direction: column; gap: 18px; width: 100%; max-width: 900px; margin: 0 auto; }
.uc-mainTitle { margin: 0; font-size: 20px; line-height: 28px; font-weight: 500; }
.uc-mainSub { margin: 4px 0 0; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 20px; }
.uc-nav { position: relative; display: inline-block; flex: none; }
.uc-nav-img {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  opacity: 1;
  transition: opacity 120ms ease;
}
.uc-nav-mono-dark, .uc-nav-color { opacity: 0; }
body[data-ds-dark-theme] .uc-nav-mono-light { opacity: 0; }
body[data-ds-dark-theme] .uc-nav-mono-dark { opacity: 1; }
button:hover .uc-nav-color { opacity: 1; }
button:hover .uc-nav-mono-light, button:hover .uc-nav-mono-dark { opacity: 0; }
@media (prefers-reduced-motion: reduce) {
  .uc-nav-img { transition: none; }
}
.uc-pageDesc { margin: 0; color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 18px; }
.uc-addGroup { display: inline-flex; align-items: center; gap: 8px; margin-left: auto; }
.uc-addInput { width: 220px; box-sizing: border-box; }
.uc-priceTable {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-lg);
}
.uc-priceHead, .uc-priceRow {
  display: grid;
  grid-template-columns: minmax(140px, 1.6fr) repeat(4, minmax(72px, 1fr)) 64px;
  gap: 8px;
  align-items: center;
  padding: 8px 12px;
}
.uc-priceHead {
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 4%, var(--dsw-alias-bg-base));
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  line-height: 16px;
}
.uc-priceRow + .uc-priceRow { border-top: 0.5px solid var(--dsw-alias-border-l2); }
.uc-priceKey {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--ds-font-family-code);
  font-size: 12px;
}
.uc-cellInput { width: 100%; box-sizing: border-box; height: 28px; }
.uc-dash { display: flex; flex-direction: column; gap: 16px; }
.uc-dashTotal {
  display: inline-flex;
  flex-direction: column;
  gap: 6px;
  box-sizing: border-box;
  max-width: 420px;
  min-width: 260px;
  padding: 18px 22px;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-xl);
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 4%, var(--dsw-alias-bg-base));
}
.uc-dashTotalLabel { color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 20px; }
.uc-dashTotalValue { font-size: 32px; line-height: 40px; font-weight: 500; font-variant-numeric: tabular-nums; }
.uc-filters { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
.uc-chip {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  box-sizing: border-box;
  height: 38px;
  padding: 0 14px;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 5%, var(--dsw-alias-bg-base));
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}
.uc-chip:hover { background: color-mix(in srgb, var(--dsw-alias-label-primary) 9%, var(--dsw-alias-bg-base)); }
.uc-chip:focus-visible { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }
.uc-chipDivider { width: 0.5px; height: 16px; background: var(--dsw-alias-border-l3); }
.uc-chipValue { color: var(--dsw-alias-label-primary); }
.uc-chevron { color: var(--dsw-alias-label-secondary); transition: transform 120ms ease; }
.uc-chevronOpen { transform: rotate(180deg); }
.uc-menuWrap { position: relative; }
.uc-menu {
  position: absolute;
  z-index: 30;
  top: calc(100% + 8px);
  left: 0;
  min-width: 200px;
  padding: 6px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-lg);
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: var(--dsw-elevation-prominent);
}
.uc-menuItem {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  width: 100%;
  height: 40px;
  padding: 0 14px;
  border: none;
  border-radius: var(--dsw-radius-md);
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 14px;
  text-align: left;
  cursor: pointer;
}
.uc-menuItem:hover { background: var(--dsw-alias-interactive-bg-hover); }
.uc-menuCheck { color: var(--dsw-alias-label-primary); }
.uc-link {
  border: none;
  padding: 0;
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
}
.uc-link:hover { color: var(--dsw-alias-label-primary); text-decoration: underline; }
.uc-customRange { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.uc-dateLabel {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
}
.uc-dateInput {
  height: 32px;
  padding: 0 8px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: var(--dsw-radius-sm);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
}
.uc-dateSep { color: var(--dsw-alias-label-tertiary); }
.uc-cardRow { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; }
.uc-statCard {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: 16px 18px;
  border: 0.5px solid var(--dsw-alias-border-l1);
  border-radius: var(--dsw-radius-xl);
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 4%, var(--dsw-alias-bg-base));
}
.uc-statLabel { color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 20px; }
.uc-statValue {
  overflow: hidden;
  font-size: 26px;
  font-weight: 500;
  line-height: 34px;
  font-variant-numeric: tabular-nums;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.uc-statUnit { margin-left: 6px; color: var(--dsw-alias-label-tertiary); font-size: 13px; font-weight: 400; }
.uc-chartCard { display: flex; flex-direction: column; gap: 10px; }
.uc-chartHead { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.uc-chartTitle { font-size: 22px; font-weight: 500; line-height: 30px; font-variant-numeric: tabular-nums; }
.uc-chart { position: relative; display: flex; flex-direction: column; gap: 8px; }
.uc-chartSvg { display: block; width: 100%; height: auto; overflow: visible; }
.uc-chartTip {
  position: absolute;
  z-index: 5;
  transform: translate(-50%, calc(-100% - 10px));
  min-width: 108px;
  padding: 7px 10px;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1);
  box-shadow: var(--dsw-elevation-prominent);
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  line-height: 18px;
  white-space: nowrap;
  pointer-events: none;
}
.uc-chartTipBelow { transform: translate(-50%, 10px); }
.uc-chartTipLabel { color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 16px; }
.uc-chartTipValue { font-size: 14px; font-weight: 500; line-height: 20px; font-variant-numeric: tabular-nums; }
.uc-chartTipValueForecast { color: var(--dsw-alias-state-warn-primary); }
.uc-chartTipSub { color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 16px; font-variant-numeric: tabular-nums; }
.uc-legend { display: flex; gap: 16px; color: var(--dsw-alias-label-tertiary); font-size: 12px; }
.uc-legendItem { display: inline-flex; align-items: center; gap: 6px; }
.uc-legendGreen, .uc-legendYellow { display: inline-block; width: 14px; height: 2px; border-radius: 1px; }
.uc-legendGreen { background: var(--dsw-alias-state-success-primary); }
.uc-legendYellow { background: var(--dsw-alias-state-warn-primary); }
.uc-chevronNext { margin-left: 4px; }
.uc-table {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 0.5px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-lg);
}
.uc-tableHead, .uc-tableRow {
  display: grid;
  grid-template-columns: minmax(160px, 1.6fr) 64px repeat(4, minmax(76px, 0.8fr)) 94px;
  gap: 10px;
  align-items: center;
  padding: 10px 16px;
}
.uc-tableHead {
  border-bottom: 0.5px solid var(--dsw-alias-border-l2);
  background: color-mix(in srgb, var(--dsw-alias-label-primary) 4%, var(--dsw-alias-bg-base));
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  line-height: 18px;
}
.uc-tableHead > span:not(:first-child), .uc-tableRow > span:not(:first-child) {
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.uc-tableHead > :last-child { text-align: right; }
.uc-tableRow { border-top: 0.5px solid var(--dsw-alias-border-l1); font-size: 13px; line-height: 20px; }
.uc-tableModel { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.uc-tableCost { font-variant-numeric: tabular-nums; }
.uc-sortBtn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.uc-sortBtn:hover { color: var(--dsw-alias-label-primary); }
.uc-detailCard { display: flex; flex-direction: column; gap: 14px; }
.uc-detailHead { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.uc-detailTitle { margin: 0; font-size: 18px; font-weight: 500; line-height: 26px; }
.uc-detailSub { margin: 4px 0 0; color: var(--dsw-alias-label-tertiary); font-size: 13px; line-height: 20px; }
.uc-rule { border-top: 0.5px solid var(--dsw-alias-border-l2); }
.uc-blockTitle { margin: 0; font-size: 16px; font-weight: 500; line-height: 24px; }
.uc-blockSub { margin: -6px 0 0; color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 18px; }
@media (prefers-reduced-motion: reduce) {
  .uc-chevron { transition: none; }
}
@position-try --uc-stat-window {
  position-area: none;
  top: max(12px, var(--dsh-frame-overlay-top, 12px));
  bottom: calc(anchor(top) + 8px);
  left: 12px;
  right: 12px;
  margin: 0;
  align-self: safe end;
  justify-self: safe end;
}
@position-try --uc-stat-opposite {
  top: calc(anchor(bottom) + 8px);
  bottom: 12px;
  align-self: start;
}
@position-try --uc-stat-wide-opposite {
  top: calc(anchor(bottom) + 8px);
  bottom: 12px;
  left: 12px;
  right: 12px;
  align-self: start;
  justify-self: safe end;
}
@position-try --uc-stat-tall {
  position-area: none;
  top: max(12px, var(--dsh-frame-overlay-top, 12px));
  bottom: 12px;
  left: anchor(left);
  right: 12px;
  margin: 0;
  align-self: safe start;
  justify-self: start;
}
@position-try --uc-stat-viewport {
  position-area: none;
  inset: max(12px, var(--dsh-frame-overlay-top, 12px)) 12px 12px;
  margin: 0;
  align-self: safe start;
  justify-self: safe end;
}
@media (prefers-reduced-motion: reduce) {
  .uc-btn { transition: none; }
}
`

    // ── plugin body ─────────────────────────────────────────────────────────

    return {
      inject: ['slots', 'locale'],
      /**
       * Register the locale dictionaries, derive the price/detail-mode
       * observables, and shadow the shipped usage pill cell.
       * @param {object} ctx - browser plugin context.
       */
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh: DICT_ZH, en: DICT_EN }), 'usage-cost: dictionaries')

        // One document-level sheet: the sidebar icon and the management page
        // render without the composer pill, so its markup cannot carry the CSS.
        ctx.effect(() => {
          const tag = document.createElement('style')
          tag.dataset.plugin = NS
          tag.textContent = CSS
          document.head.appendChild(tag)
          return () => { tag.remove() }
        }, 'usage-cost: stylesheet')

        const forms = ctx.get('configForms')
        const priceStore = createStore(EMPTY_PRICE_STATE)
        const modeStore = createStore('detailed')
        let disposed = false
        let offMode = () => {}

        // The shipped pill's Compact/Detailed mode belongs to the Chat target;
        // read it when that namespace is served, otherwise stay Detailed.
        if (forms !== undefined) {
          try {
            const chat = forms.get(CHAT_NS)
            const syncMode = () => {
              const value = chat.getSnapshot().value
              modeStore.set(value !== undefined && value.performanceUsage === 'compact' ? 'compact' : 'detailed')
            }
            offMode = chat.subscribe(syncMode)
            syncMode()
          } catch (_error) {
            offMode = () => {}
          }
        }
        ctx.effect(() => () => { disposed = true; offMode() }, 'usage-cost: price state teardown')

        /** Read the Host price table into the observable. */
        const loadPrices = async () => {
          priceStore.set({ status: 'loading', prices: priceStore.getSnapshot().prices })
          try {
            const response = await fetch(PRICE_ROUTE, {
              cache: 'no-store',
              headers: { accept: 'application/json' },
            })
            if (!response.ok) throw new Error(`HTTP ${response.status}`)
            const body = await response.json()
            if (disposed) return
            priceStore.set({
              status: 'ready',
              prices: normalizeTable(body === null ? undefined : body.prices),
            })
          } catch (_error) {
            if (disposed) return
            priceStore.set({ status: 'error', prices: {} })
          }
        }
        void loadPrices()
        // Another window may have saved a table; re-read when this one returns.
        const onVisibilityChange = () => {
          if (document.visibilityState === 'visible') void loadPrices()
        }
        document.addEventListener('visibilitychange', onVisibilityChange)
        ctx.effect(() => () => document.removeEventListener('visibilitychange', onVisibilityChange),
          'usage-cost: price refresh on focus')

        /**
         * Replace the Host table with one merged snapshot.
         * @param {Record<string, object>} next - complete table.
         * @returns {Promise<boolean>} whether the Host accepted it.
         */
        const writePrices = async (next) => {
          try {
            const response = await fetch(PRICE_ROUTE, {
              method: 'POST',
              headers: { 'content-type': 'application/json', accept: 'application/json' },
              body: JSON.stringify({ prices: next }),
            })
            if (!response.ok) return false
            const body = await response.json()
            if (disposed) return true
            priceStore.set({
              status: 'ready',
              prices: normalizeTable(body === null ? undefined : body.prices),
            })
            return true
          } catch (_error) {
            return false
          }
        }

        /** Replace the whole saved table (the Settings page saves the draft). */
        const savePrices = (table) => writePrices(table)

        // Per-session per-route usage, cached so opening the dialog is instant
        // and a stateless re-render never refetches the whole log.
        const routeCache = new Map()
        const routeInflight = new Map()
        /** Read the cached route usage, if any. */
        const peekRouteUsage = (sessionId) => routeCache.get(String(sessionId))
        /**
         * Load one session's per-route usage for one projection snapshot.
         * @param {string} sessionId - session.
         * @param {object} usage - current tokenUsage projection value.
         * @returns {Promise<{ status: string, routes: object[] }>} the result state.
         */
        const loadRouteUsage = (sessionId, usage) => {
          const key = String(sessionId)
          const cached = routeCache.get(key)
          if (cached !== undefined && cached.usage === usage) return Promise.resolve(cached.state)
          const pending = routeInflight.get(key)
          if (pending !== undefined && pending.usage === usage) return pending.promise
          const token = {}
          const promise = requestJson(`${USAGE_ROUTE}?session=${encodeURIComponent(key)}`, {
            cache: 'no-store',
            headers: { accept: 'application/json' },
          }).then(
            body => ({ status: 'ready', routes: normalizeRoutes(body === null ? undefined : body.routes) }),
            () => ({ status: 'error', routes: [] }),
          ).then((state) => {
            if (routeInflight.get(key)?.token === token) {
              routeCache.set(key, { usage, state })
              routeInflight.delete(key)
              if (routeCache.size > 32) routeCache.delete(routeCache.keys().next().value)
            }
            return state
          })
          routeInflight.set(key, { token, usage, promise })
          return promise
        }

        const t = ctx.locale.bind(NS)

        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'usage',
          order: 1,
          // Shadow the shipped cell: a reused id competes by priority, lowest wins.
          priority: -1,
          locale: NS,
          inject: () => ({
            hooks: { performanceUsage: modeStore, priceState: priceStore },
            peekRouteUsage,
            loadRouteUsage,
          }),
        }, UsageCostPill))

        // Price management is its own sidebar panel; the popover stays read-only.
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: 'usage-cost',
          order: 20,
          label: () => t('settings.nav'),
          locale: NS,
        }, SidebarCostIcon))

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: 'usage-cost',
          locale: NS,
          inject: () => ({
            hooks: { priceState: priceStore },
            savePrices,
            reloadPrices: loadPrices,
          }),
        }, UsageCostPanel))
      },
    }
  },
})
