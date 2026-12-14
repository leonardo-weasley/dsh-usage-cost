/**
 * Host half of the usage cost meter.
 *
 * Serves two read-mostly routes to the browser half:
 *
 * - `/plugins/usage-cost/prices` — the manually configured price table
 *   (`GET` reads, `POST` replaces), persisted at
 *   `<DSH_HOME>/usage-cost/prices.json` (default `~/.dsh`).
 * - `/plugins/usage-cost/session-usage?session=<id>` — per-route token usage
 *   folded from the same durable session log the software's own totals use,
 *   so a session that switched models is priced per model.
 *
 * A price maps a model key (`provider/model` or a bare `model`) to four US$
 * amounts per 1M tokens: `input`, `output`, `cacheRead`, `cacheWrite`. Prices
 * keep up to ten decimals and must be non-negative; an invalid or negative
 * value becomes 0.
 *
 * The price table is managed from a Settings page registered by the browser
 * half; this half only stores and serves it.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

/** The Web carrier that owns the routes. */
export const inject = ['webServer']

/** Exact route serving the price table. */
const PRICE_ROUTE = '/plugins/usage-cost/prices'

/** Exact route serving one session's per-route token usage. */
const USAGE_ROUTE = '/plugins/usage-cost/session-usage'

/** Exact route serving the cross-session spend dashboard. */
const SUMMARY_ROUTE = '/plugins/usage-cost/summary'

/** Price fields stored for one model. */
const FIELDS = ['input', 'output', 'cacheRead', 'cacheWrite']

/** Largest accepted request body. */
const MAX_BODY_BYTES = 64 * 1024

/**
 * Resolve the harness home the same way the launcher defaults: `$DSH_HOME`,
 * else `~/.dsh`.
 * @returns {string} absolute home directory.
 */
function resolveHome() {
  const configured = typeof process.env.DSH_HOME === 'string' ? process.env.DSH_HOME.trim() : ''
  return configured === '' ? join(homedir(), '.dsh') : configured
}

/** Absolute data file for the price table. */
const PRICE_FILE = join(resolveHome(), 'usage-cost', 'prices.json')

/** Persisted per-session request samples backing the spend dashboard. */
const USAGE_STORE_FILE = join(resolveHome(), 'usage-cost', 'usage-samples.json')


/**
 * Read one numeric price.
 * @param {unknown} value - stored or posted value.
 * @returns {number | null} non-negative finite number, else null.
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
 * Read one price as a non-negative US$ amount, keeping at most ten decimals.
 * Anything invalid or negative becomes 0.
 * @param {unknown} value - stored or posted value.
 * @returns {number} the rounded price.
 */
function roundPrice(value) {
  const parsed = toPrice(value)
  if (parsed === null) return 0
  const rounded = Number(parsed.toFixed(10))
  return Number.isFinite(rounded) ? rounded : 0
}

/**
 * Detach one price spec from stored or posted data.
 * @param {unknown} raw - candidate spec.
 * @returns {{ input: number, output: number, cacheRead: number, cacheWrite: number } | null} spec, or null when malformed.
 */
function normalizeSpec(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
  const spec = {}
  for (const field of FIELDS) {
    spec[field] = roundPrice(raw[field])
  }
  return spec
}

/**
 * Detach a whole table, dropping entries that are not model-to-price objects.
 * @param {unknown} raw - candidate table.
 * @returns {Record<string, object>} the normalized table.
 */
function normalizeTable(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const table = {}
  for (const [rawKey, rawValue] of Object.entries(raw)) {
    const key = String(rawKey).trim()
    if (key === '') continue
    const spec = normalizeSpec(rawValue)
    if (spec === null) continue
    table[key] = spec
  }
  return table
}

/**
 * Read the table from disk. A missing file is an empty table; an unreadable
 * or malformed one is reported and replaced with an empty table so the popover
 * still works.
 * @param {import('@deepseek-ai/cordis').Context} ctx - Host plugin context for logging.
 * @returns {Promise<Record<string, object>>} the table.
 */
async function readTable(ctx) {
  let text
  try {
    text = await readFile(PRICE_FILE, 'utf8')
  } catch (error) {
    if (error !== null && typeof error === 'object' && error.code === 'ENOENT') return {}
    ctx.logger.warn('usage-cost: cannot read %s, starting from an empty table', PRICE_FILE)
    await preserveBrokenFile(ctx, 'unreadable')
    return {}
  }
  try {
    const data = JSON.parse(text)
    return normalizeTable(data !== null && typeof data === 'object' ? data.prices : undefined)
  } catch (_error) {
    ctx.logger.warn('usage-cost: %s is not valid JSON, starting from an empty table', PRICE_FILE)
    await preserveBrokenFile(ctx, 'invalid-json')
    return {}
  }
}

/**
 * Move an unreadable or malformed price file aside before the first write so
 * an overwrite cannot destroy the user's data.
 * @param {import('@deepseek-ai/cordis').Context} ctx - Host plugin context for logging.
 * @param {string} reason - why the file is being preserved.
 */
async function preserveBrokenFile(ctx, reason) {
  const backup = `${PRICE_FILE}.${reason}-${Date.now()}`
  try {
    await rename(PRICE_FILE, backup)
    ctx.logger.warn('usage-cost: preserved the previous price file as %s', backup)
  } catch (_error) {
    // Absent or locked: the next write replaces it anyway.
  }
}

/**
 * Persist the table atomically: write a sibling temp file, then rename.
 * @param {Record<string, object>} table - normalized table.
 */
async function writeTable(table) {
  await mkdir(dirname(PRICE_FILE), { recursive: true })
  const temporary = `${PRICE_FILE}.${process.pid}.tmp`
  await writeFile(temporary, `${JSON.stringify({ version: 1, prices: table }, null, 2)}\n`, 'utf8')
  await rename(temporary, PRICE_FILE)
}

/**
 * Write one JSON response.
 * @param {import('node:http').ServerResponse} res - response.
 * @param {unknown} body - JSON-serializable payload.
 * @param {number} status - HTTP status.
 */
function sendJson(res, body, status) {
  const text = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(text),
  })
  res.end(text)
}

/** One empty token bucket. */
function zeroBuckets() {
  return { uncachedInputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 }
}

/**
 * The usage one durable Assistant settlement reports for its attempt, if any:
 * the event's explicit `usage`, else the last embedded stream usage sample.
 * @param {{ data: object }} event - assistant message or attempt event.
 * @returns {{ inputTokens: number, outputTokens: number, cacheReadTokens?: number, cacheWriteTokens?: number } | undefined} sample.
 */
function usageOf(event) {
  const data = event.data
  if (data.usage !== undefined && data.usage !== null) return data.usage
  const stream = Array.isArray(data.stream) ? data.stream : []
  for (let index = stream.length - 1; index >= 0; index -= 1) {
    const record = stream[index]
    if (record !== null && typeof record === 'object'
      && record.type === 'chunk' && record.chunk !== null && typeof record.chunk === 'object'
      && record.chunk.type === 'usage' && record.chunk.usage !== undefined) {
      return record.chunk.usage
    }
  }
  return undefined
}

/**
 * Fold one complete session log into provider-reported usage per model route.
 *
 * Mirrors the shipped `tokenUsage` fold: an attempt's sample replaces the
 * earlier sample in the same turn/step, and `llm/retry-started` closes that
 * replacement scope so a retried attempt adds another billed sample. Only the
 * route attribution is new — each sample is charged to the provider/model that
 * served its request.
 * @param {readonly object[]} events - complete raw session log.
 * @returns {{ routes: object[], totals: object }} per-route buckets and the aggregate.
 */
function foldRouteUsage(events) {
  const totals = zeroBuckets()
  const routes = new Map()
  let headerRoute = null
  let last = null

  /** Buckets from one usage sample; `inputTokens` is already uncached. */
  const bucketsFrom = (usage) => ({
    uncachedInputTokens: Number(usage.inputTokens) || 0,
    outputTokens: Number(usage.outputTokens) || 0,
    cacheReadTokens: Number(usage.cacheReadTokens) || 0,
    cacheWriteTokens: Number(usage.cacheWriteTokens) || 0,
  })
  const sameBuckets = (left, right) => left.uncachedInputTokens === right.uncachedInputTokens
    && left.outputTokens === right.outputTokens
    && left.cacheReadTokens === right.cacheReadTokens
    && left.cacheWriteTokens === right.cacheWriteTokens
  /** Accumulate one sample against one route, replacing the earlier same-step sample. */
  const add = (route, buckets, sign) => {
    const key = `${route.provider}/${route.model}`
    let row = routes.get(key)
    if (row === undefined) {
      row = { provider: route.provider, model: route.model, ...zeroBuckets() }
      routes.set(key, row)
    }
    for (const field of ['uncachedInputTokens', 'outputTokens', 'cacheReadTokens', 'cacheWriteTokens']) {
      totals[field] += sign * buckets[field]
      row[field] += sign * buckets[field]
    }
  }

  for (const event of events) {
    if (event === null || typeof event !== 'object') continue
    if (event.type === 'request/header') {
      const config = event.data !== undefined && event.data.header !== undefined ? event.data.header.config : undefined
      if (config !== null && typeof config === 'object'
        && typeof config.provider === 'string' && typeof config.model === 'string') {
        headerRoute = { provider: config.provider, model: config.model }
      }
      continue
    }
    if (event.type === 'llm/retry-started') {
      const data = event.data
      if (last !== null && data !== undefined && last.turn === data.turn && last.step === data.step) last = null
      continue
    }
    if (event.type !== 'assistant/message' && event.type !== 'assistant/attempt') continue
    const usage = usageOf(event)
    if (usage === undefined) continue
    const data = event.data
    if (data === undefined || typeof data.turn !== 'number' || typeof data.step !== 'number') continue

    let route = null
    if (event.type === 'assistant/message') {
      const source = data.message !== undefined && data.message !== null ? data.message.source : undefined
      if (source !== null && typeof source === 'object'
        && typeof source.provider === 'string' && typeof source.model === 'string') {
        route = { provider: source.provider, model: source.model }
      }
    }
    if (route === null) route = headerRoute
    if (route === null) continue

    const buckets = bucketsFrom(usage)
    const previous = last !== null && last.turn === data.turn && last.step === data.step ? last : null
    if (previous === null) {
      add(route, buckets, 1)
      last = { turn: data.turn, step: data.step, buckets, route }
      continue
    }
    if (sameBuckets(previous.buckets, buckets)) continue
    add(previous.route, previous.buckets, -1)
    add(route, buckets, 1)
    last = { turn: data.turn, step: data.step, buckets, route }
  }

  return {
    routes: [...routes.values()].filter(row =>
      row.uncachedInputTokens !== 0 || row.outputTokens !== 0
      || row.cacheReadTokens !== 0 || row.cacheWriteTokens !== 0),
    totals,
  }
}

/** Zero-pad one date part. */
function pad2(value) {
  return String(value).padStart(2, '0')
}

/**
 * Local calendar day key for one timestamp.
 * @param {number} time - epoch milliseconds.
 * @returns {string} `YYYY-MM-DD`.
 */
function dayKey(time) {
  const date = new Date(time)
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

/**
 * Local hour key for one timestamp.
 * @param {number} time - epoch milliseconds.
 * @returns {string} `YYYY-MM-DDTHH`.
 */
function hourKey(time) {
  return `${dayKey(time)}T${pad2(new Date(time).getHours())}`
}

/**
 * Fold one session log into billed request samples: the time each request
 * settled, its provider/model route, and its provider-reported buckets. A
 * later sample in the same turn/step replaces the earlier one; a retry closes
 * that scope so the retried attempt becomes its own sample.
 * @param {readonly object[]} events - complete raw session log.
 * @returns {object[]} one sample per billed request, in log order.
 */
function extractSamples(events) {
  const samples = []
  let headerRoute = null
  let last = null
  for (const event of events) {
    if (event === null || typeof event !== 'object') continue
    if (event.type === 'request/header') {
      const config = event.data !== undefined && event.data.header !== undefined ? event.data.header.config : undefined
      if (config !== null && typeof config === 'object'
        && typeof config.provider === 'string' && typeof config.model === 'string') {
        headerRoute = { provider: config.provider, model: config.model }
      }
      continue
    }
    if (event.type === 'llm/retry-started') {
      const data = event.data
      if (last !== null && data !== undefined && last.turn === data.turn && last.step === data.step) {
        last = { ...last, closed: true }
      }
      continue
    }
    if (event.type !== 'assistant/message' && event.type !== 'assistant/attempt') continue
    const usage = usageOf(event)
    if (usage === undefined) continue
    const data = event.data
    if (data === undefined || typeof data.turn !== 'number' || typeof data.step !== 'number') continue
    let route = null
    if (event.type === 'assistant/message') {
      const source = data.message !== undefined && data.message !== null ? data.message.source : undefined
      if (source !== null && typeof source === 'object'
        && typeof source.provider === 'string' && typeof source.model === 'string') {
        route = { provider: source.provider, model: source.model }
      }
    }
    if (route === null) route = headerRoute
    if (route === null) continue
    const sample = {
      time: typeof event.time === 'number' ? event.time : Date.now(),
      provider: route.provider,
      model: route.model,
      uncachedInputTokens: Number(usage.inputTokens) || 0,
      outputTokens: Number(usage.outputTokens) || 0,
      cacheReadTokens: Number(usage.cacheReadTokens) || 0,
      cacheWriteTokens: Number(usage.cacheWriteTokens) || 0,
    }
    if (last !== null && !last.closed && last.turn === data.turn && last.step === data.step) {
      samples[last.index] = sample
      continue
    }
    samples.push(sample)
    last = { turn: data.turn, step: data.step, index: samples.length - 1, closed: false }
  }
  return samples
}

/**
 * Resolve one route in the saved table: `provider/model` first, then the bare
 * model, each exact then case-insensitive.
 * @param {Record<string, object>} prices - normalized table.
 * @param {string} provider - provider id.
 * @param {string} model - model id.
 * @returns {object | null} the price, or null when unset.
 */
function priceFor(prices, provider, model) {
  const candidates = provider === '' ? [model] : [`${provider}/${model}`, model]
  for (const key of candidates) {
    const price = prices[key]
    if (price !== undefined) return price
  }
  const lowered = new Map(Object.keys(prices).map(key => [key.toLowerCase(), prices[key]]))
  for (const key of candidates) {
    const price = lowered.get(key.toLowerCase())
    if (price !== undefined) return price
  }
  return null
}

/**
 * Price one sample.
 * @param {object} sample - request sample.
 * @param {object | null} price - its per-1M rates.
 * @returns {number} US$ cost (0 when unpriced).
 */
function sampleCost(sample, price) {
  if (price === null) return 0
  return (
    sample.uncachedInputTokens * price.input
    + sample.outputTokens * price.output
    + sample.cacheReadTokens * price.cacheRead
    + sample.cacheWriteTokens * price.cacheWrite
  ) / 1_000_000
}

/**
 * Aggregate request samples into the dashboard's range totals, buckets, and
 * per-model rows, plus the all-time spend.
 * @param {object[]} samples - every cached sample across sessions.
 * @param {Record<string, object>} prices - current price table.
 * @param {number} from - inclusive range start (epoch ms).
 * @param {number} to - exclusive range end (epoch ms).
 * @param {'day' | 'hour'} granularity - bucket size.
 * @returns {object} summary payload.
 */
function summarizeSamples(samples, prices, from, to, granularity) {
  const all = { spend: 0, requests: 0, tokens: 0 }
  const range = {
    spend: 0,
    requests: 0,
    tokens: 0,
    uncachedInputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    outputTokens: 0,
  }
  const buckets = new Map()
  const models = new Map()
  const keyOf = granularity === 'hour' ? hourKey : dayKey

  for (const sample of samples) {
    const price = priceFor(prices, sample.provider, sample.model)
    const cost = sampleCost(sample, price)
    const tokens = sample.uncachedInputTokens + sample.cacheReadTokens
      + sample.cacheWriteTokens + sample.outputTokens
    all.spend += cost
    all.requests += 1
    all.tokens += tokens
    if (sample.time < from || sample.time >= to) continue

    range.spend += cost
    range.requests += 1
    range.tokens += tokens
    range.uncachedInputTokens += sample.uncachedInputTokens
    range.cacheReadTokens += sample.cacheReadTokens
    range.cacheWriteTokens += sample.cacheWriteTokens
    range.outputTokens += sample.outputTokens

    const bucketKey = keyOf(sample.time)
    let bucket = buckets.get(bucketKey)
    if (bucket === undefined) {
      bucket = { key: bucketKey, spend: 0, requests: 0, tokens: 0 }
      buckets.set(bucketKey, bucket)
    }
    bucket.spend += cost
    bucket.requests += 1
    bucket.tokens += tokens

    const route = `${sample.provider}/${sample.model}`
    let row = models.get(route)
    if (row === undefined) {
      row = {
        provider: sample.provider,
        model: sample.model,
        spend: 0,
        requests: 0,
        uncachedInputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        outputTokens: 0,
      }
      models.set(route, row)
    }
    row.spend += cost
    row.requests += 1
    row.uncachedInputTokens += sample.uncachedInputTokens
    row.cacheReadTokens += sample.cacheReadTokens
    row.cacheWriteTokens += sample.cacheWriteTokens
    row.outputTokens += sample.outputTokens
  }

  return {
    all,
    range,
    series: [...buckets.values()].sort((left, right) => left.key.localeCompare(right.key)),
    models: [...models.values()].sort((left, right) => right.spend - left.spend),
  }
}

/**
 * Move a malformed usage store aside so a rebuild cannot destroy it.
 * @param {import('@deepseek-ai/cordis').Context} ctx - Host plugin context for logging.
 * @param {string} reason - why the file is being preserved.
 */
async function preserveUsageStore(ctx, reason) {
  const backup = `${USAGE_STORE_FILE}.${reason}-${Date.now()}`
  try {
    await rename(USAGE_STORE_FILE, backup)
    ctx.logger.warn('usage-cost: preserved the previous usage cache as %s', backup)
  } catch (_error) {
    // Absent or locked: the rebuild replaces it anyway.
  }
}

/**
 * Read the persisted per-session sample cache.
 * @param {import('@deepseek-ai/cordis').Context} ctx - Host plugin context for logging.
 * @returns {Promise<Map<string, { length: number, live: boolean, samples: object[] }>>} the store, empty when absent.
 */
async function readUsageStore(ctx) {
  let text
  try {
    text = await readFile(USAGE_STORE_FILE, 'utf8')
  } catch (error) {
    if (error !== null && typeof error === 'object' && error.code === 'ENOENT') return new Map()
    ctx.logger.warn('usage-cost: cannot read %s, rebuilding the usage cache', USAGE_STORE_FILE)
    await preserveUsageStore(ctx, 'unreadable')
    return new Map()
  }
  try {
    const data = JSON.parse(text)
    if (data === null || typeof data !== 'object' || data.version !== 1
      || data.sessions === null || typeof data.sessions !== 'object') {
      return new Map()
    }
    const store = new Map()
    for (const [id, row] of Object.entries(data.sessions)) {
      if (row === null || typeof row !== 'object' || !Array.isArray(row.samples)) continue
      const samples = []
      for (const raw of row.samples) {
        if (!Array.isArray(raw) || raw.length < 7) continue
        const time = Number(raw[0])
        if (!Number.isFinite(time)) continue
        samples.push({
          time,
          provider: String(raw[1]),
          model: String(raw[2]),
          uncachedInputTokens: Number(raw[3]) || 0,
          outputTokens: Number(raw[4]) || 0,
          cacheReadTokens: Number(raw[5]) || 0,
          cacheWriteTokens: Number(raw[6]) || 0,
        })
      }
      store.set(id, { length: Number(row.length) || 0, live: row.live === true, samples })
    }
    return store
  } catch (_error) {
    ctx.logger.warn('usage-cost: %s is not valid JSON, rebuilding the usage cache', USAGE_STORE_FILE)
    await preserveUsageStore(ctx, 'invalid-json')
    return new Map()
  }
}

/**
 * Persist the sample cache atomically; each sample is a compact array.
 * @param {Map<string, { length: number, live: boolean, samples: object[] }>} store - the cache.
 */
async function writeUsageStore(store) {
  const sessions = {}
  for (const [id, row] of store) {
    sessions[id] = {
      length: row.length,
      live: row.live === true,
      samples: row.samples.map(sample => [
        sample.time,
        sample.provider,
        sample.model,
        sample.uncachedInputTokens,
        sample.outputTokens,
        sample.cacheReadTokens,
        sample.cacheWriteTokens,
      ]),
    }
  }
  const text = JSON.stringify({ version: 1, savedAt: Date.now(), sessions })
  await mkdir(dirname(USAGE_STORE_FILE), { recursive: true })
  const temporary = `${USAGE_STORE_FILE}.${process.pid}.tmp`
  await writeFile(temporary, text, 'utf8')
  await rename(temporary, USAGE_STORE_FILE)
}

/**
 * Register the plugin's routes.
 * @param {import('@deepseek-ai/cordis').Context} ctx - Host plugin context.
 */
export function apply(ctx) {
  /** Last table read from or written to disk. */
  let cached
  /** In-flight first read shared by concurrent requests. */
  let loading
  /** One write chain so two saves cannot interleave. */
  let writes = Promise.resolve()
  /** Optional Host query service used for per-route usage. */
  const sessionQuery = ctx.get('sessionQuery')
  /** Live in-memory sessions; reading their events avoids decompressing logs. */
  const sessionStore = ctx.get('sessions')

  /**
   * Read one live session's events from memory.
   * @param {string} id - session id.
   * @returns {Promise<readonly object[] | undefined>} events, or undefined when not live.
   */
  const liveSessionEvents = async (id) => {
    const live = sessionStore !== undefined && typeof sessionStore.get === 'function'
      ? sessionStore.get(id)
      : undefined
    if (live === undefined) return undefined
    try {
      if (typeof live.readEvents === 'function') return await live.readEvents()
      if (typeof live.snapshotEvents === 'function') return live.snapshotEvents()
    } catch (_error) {
      return undefined
    }
    return undefined
  }

  /**
   * Current live session log length.
   * @param {string} id - session id.
   * @returns {number | undefined} length, or undefined when not live.
   */
  const liveSessionLength = (id) => {
    const live = sessionStore !== undefined && typeof sessionStore.get === 'function'
      ? sessionStore.get(id)
      : undefined
    return live !== undefined && typeof live.seq === 'number' ? live.seq : undefined
  }
  /** Last folded route usage per session, keyed by the log's last event seq. */
  const usageCache = new Map()
  /** Persistent per-session sample cache; loaded lazily on the first dashboard request. */
  let usageStore = null
  let usageStoreLoad = null
  let usageStoreWrites = Promise.resolve()

  /**
   * Read the price table through the cache.
   * @returns {Promise<Record<string, object>>} the table.
   */
  const table = () => {
    if (cached !== undefined) return Promise.resolve(cached)
    if (loading === undefined) {
      loading = readTable(ctx).then((loaded) => {
        cached = loaded
        loading = undefined
        return loaded
      }, (error) => {
        loading = undefined
        throw error
      })
    }
    return loading
  }

  /**
   * Queue one replacement of the whole table.
   * @param {Record<string, object>} next - normalized table.
   * @returns {Promise<Record<string, object>>} the persisted table.
   */
  const replace = (next) => {
    const task = writes.then(async () => {
      await writeTable(next)
      cached = next
      return next
    })
    writes = task.then(() => {}, () => {})
    return task
  }

  /**
   * Serve one price-table request.
   * @param {import('node:http').IncomingMessage} req - request.
   * @param {import('node:http').ServerResponse} res - response.
   */
  const priceHandler = async (req, res) => {
    try {
      if (req.method === 'GET' || req.method === 'HEAD') {
        sendJson(res, { prices: await table() }, 200)
        return
      }
      if (req.method !== 'POST') {
        res.writeHead(405, { allow: 'GET, HEAD, POST' })
        res.end()
        return
      }
      const chunks = []
      let bytes = 0
      for await (const chunk of req) {
        bytes += chunk.length
        if (bytes > MAX_BODY_BYTES) {
          sendJson(res, { error: 'price table is too large' }, 413)
          return
        }
        chunks.push(chunk)
      }
      let parsed
      try {
        parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      } catch (_error) {
        sendJson(res, { error: 'body is not valid JSON' }, 400)
        return
      }
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        sendJson(res, { error: 'body must be an object with `prices`' }, 400)
        return
      }
      sendJson(res, { prices: await replace(normalizeTable(parsed.prices)) }, 200)
    } catch (error) {
      const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
      ctx.logger.warn('usage-cost: price route failed: %s', detail)
      if (!res.headersSent) sendJson(res, { error: 'price table request failed' }, 500)
    }
  }

  /**
   * Serve one per-route usage request.
   * @param {import('node:http').IncomingMessage} req - request.
   * @param {import('node:http').ServerResponse} res - response.
   */
  const usageHandler = async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { allow: 'GET, HEAD' })
      res.end()
      return
    }
    if (sessionQuery === undefined) {
      sendJson(res, { error: 'session query is unavailable' }, 503)
      return
    }
    let session = ''
    try {
      session = new URL(req.url ?? '/', 'http://localhost').searchParams.get('session') ?? ''
    } catch (_error) {
      session = ''
    }
    if (session === '') {
      sendJson(res, { error: 'missing `session`' }, 400)
      return
    }
    try {
      // A live session exposes its current log length cheaply; an unchanged
      // length means the cached fold is still exact, so a reopened dialog does
      // not reread and refold the whole log.
      let length = liveSessionLength(session)
      if (length === undefined) {
        try {
          length = await sessionQuery.inspectSession(session, current => current.seq)
        } catch (_error) {
          length = undefined
        }
      }
      const cached = usageCache.get(session)
      if (cached !== undefined && length !== undefined && cached.length === length) {
        sendJson(res, cached.usage, 200)
        return
      }
      // Live sessions are read from memory; only cold sessions touch the log.
      let events = await liveSessionEvents(session)
      if (events === undefined) {
        const snapshot = await sessionQuery.readSession(session)
        events = snapshot.events ?? []
      }
      const usage = foldRouteUsage(events)
      usageCache.set(session, { length: events.length, usage })
      if (usageCache.size > 64) usageCache.delete(usageCache.keys().next().value)
      sendJson(res, usage, 200)
    } catch (error) {
      ctx.logger.warn('usage-cost: session usage read failed: %s', error instanceof Error ? error.message : String(error))
      if (!res.headersSent) sendJson(res, { error: 'session usage read failed' }, 500)
    }
  }

  /**
   * Load the persistent sample cache once.
   * @returns {Promise<Map<string, { length: number, live: boolean, samples: object[] }>>} the cache.
   */
  const ensureUsageStore = () => {
    if (usageStore !== null) return Promise.resolve(usageStore)
    if (usageStoreLoad === null) {
      usageStoreLoad = readUsageStore(ctx).then((loaded) => {
        usageStore = loaded
        usageStoreLoad = null
        return loaded
      }, (error) => {
        usageStoreLoad = null
        throw error
      })
    }
    return usageStoreLoad
  }

  /** Queue one atomic save of the sample cache. */
  const persistUsageStore = () => {
    const task = usageStoreWrites.then(() => writeUsageStore(usageStore))
    usageStoreWrites = task.then(() => {}, () => {})
    return task
  }

  /** Shared in-flight scan: concurrent range requests reuse one pass. */
  let summaryScan = null

  /**
   * Collect every persisted session's samples. A stored session is reused
   * without touching its log; a live session is reread only when its log grew,
   * and a session that was live last time is finalized once after it closes.
   * Updates are written back, so a later process start reads the cache instead
   * of every log. Today's data stays current because its live session is
   * reread on each change.
   * @returns {Promise<object[]>} every request sample across sessions.
   */
  const collectSamples = () => {
    if (summaryScan !== null) return summaryScan
    const scan = (async () => {
      if (sessionQuery === undefined) throw new Error('session query is unavailable')
      const store = await ensureUsageStore()
      const records = await sessionQuery.listSessions()
      const results = new Array(records.length)
      const seen = new Set()
      let changed = false

      /**
       * Resolve one session's samples, updating its persistent entry.
       * @param {object} record - session record.
       * @returns {Promise<object[]>} request samples.
       */
      const samplesOfSession = async (record) => {
        const id = record.header.id
        seen.add(id)
        const cached = store.get(id)
        try {
          if (!record.live) {
            if (cached !== undefined && cached.live === false) return cached.samples
            // Never seen, or live at the last scan: read once and finalize.
            const snapshot = await sessionQuery.readSession(id)
            const events = snapshot.events ?? []
            const samples = extractSamples(events)
            store.set(id, { length: events.length, live: false, samples })
            changed = true
            return samples
          }
          let length = liveSessionLength(id)
          if (length === undefined) {
            try {
              length = await sessionQuery.inspectSession(id, current => current.seq)
            } catch (_error) {
              length = undefined
            }
          }
          if (cached !== undefined && length !== undefined && cached.length === length) {
            if (cached.live !== true) {
              store.set(id, { ...cached, live: true })
              changed = true
            }
            return cached.samples
          }
          // Live sessions are read from memory; only cold sessions touch the log.
          let events = await liveSessionEvents(id)
          if (events === undefined) {
            const snapshot = await sessionQuery.readSession(id)
            events = snapshot.events ?? []
          }
          const samples = extractSamples(events)
          store.set(id, { length: events.length, live: true, samples })
          changed = true
          return samples
        } catch (_error) {
          // One unreadable session must not fail the whole dashboard.
          return cached !== undefined ? cached.samples : []
        }
      }

      const batchSize = 6
      for (let index = 0; index < records.length; index += batchSize) {
        const chunk = records.slice(index, index + batchSize)
        const parts = await Promise.all(chunk.map(record => samplesOfSession(record)))
        for (let offset = 0; offset < parts.length; offset += 1) results[index + offset] = parts[offset]
      }

      // Drop sessions that no longer exist so deleted logs do not linger.
      for (const id of [...store.keys()]) {
        if (!seen.has(id)) {
          store.delete(id)
          changed = true
        }
      }

      if (changed) {
        try {
          await persistUsageStore()
        } catch (_error) {
          ctx.logger.warn('usage-cost: cannot save the usage cache at %s', USAGE_STORE_FILE)
        }
      }
      return results.flat()
    })()
    summaryScan = scan
    const clear = () => { if (summaryScan === scan) summaryScan = null }
    scan.then(clear, clear)
    return scan
  }

  /**
   * Serve the spend dashboard for one time range.
   * @param {import('node:http').IncomingMessage} req - request.
   * @param {import('node:http').ServerResponse} res - response.
   */
  const summaryHandler = async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { allow: 'GET, HEAD' })
      res.end()
      return
    }
    if (sessionQuery === undefined) {
      sendJson(res, { error: 'session query is unavailable' }, 503)
      return
    }
    try {
      const url = new URL(req.url ?? '/', 'http://localhost')
      let to = Number(url.searchParams.get('to'))
      let from = Number(url.searchParams.get('from'))
      if (!Number.isFinite(to) || to <= 0) to = Date.now() + 1
      if (!Number.isFinite(from) || from < 0) from = to - 30 * 24 * 60 * 60 * 1000
      if (from >= to) from = Math.max(0, to - 24 * 60 * 60 * 1000)
      const granularity = url.searchParams.get('granularity') === 'hour' ? 'hour' : 'day'
      const prices = await table()
      const samples = await collectSamples()
      sendJson(res, {
        generatedAt: Date.now(),
        from,
        to,
        granularity,
        ...summarizeSamples(samples, prices, from, to, granularity),
      }, 200)
    } catch (error) {
      ctx.logger.warn('usage-cost: summary read failed: %s', error instanceof Error ? error.message : String(error))
      if (!res.headersSent) sendJson(res, { error: 'summary read failed' }, 500)
    }
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: PRICE_ROUTE,
    handler: priceHandler,
  }), 'usage-cost: price route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: USAGE_ROUTE,
    handler: usageHandler,
  }), 'usage-cost: session usage route')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: SUMMARY_ROUTE,
    handler: summaryHandler,
  }), 'usage-cost: summary route')
}
