import Papa from 'papaparse'

export type Analysis = {
  kind: 'frames' | 'samples'
  count: number
  metrics: Partial<Record<string, number>>
  series: { x: number; fps?: number; ms?: number }[]
  xUnit: 's' | 'index'
  limitations: string[]
}

export const metricInfo: Record<string, [string, string, string]> = {
  avg: [
    'Average FPS',
    'FPS',
    'Frames divided by seconds. For sampled logs this is the mean of recorded FPS readings.',
  ],
  median: ['Median FPS', 'FPS', 'The middle frame rate when ordered from lowest to highest.'],
  belowTarget: [
    'Samples below target',
    '%',
    'Share of FPS samples below the selected goal. This is not elapsed time.',
  ],
  slowStreak: [
    'Longest below-target sequence',
    'samples',
    'Most consecutive FPS readings below target. Gaps between readings can vary.',
  ],
  slowGpu: ['GPU below FPS target', '%', 'Mean GPU usage on samples below target with a valid reading.'],
  slowBusy: [
    'High GPU load below target',
    '%',
    'Share of matched below-target readings with at least 95% GPU use.',
  ],
  min: ['Minimum FPS', 'FPS', 'The lowest frame rate in the recording.'],
  max: ['Maximum FPS', 'FPS', 'The highest frame rate in the recording.'],
  low1: ['1% low', 'FPS', 'The speed of the slowest 1% of frames, based on their combined time.'],
  low01: ['0.1% low', 'FPS', 'The speed of the slowest 0.1% of frames, based on their combined time.'],
  meanMs: ['Average frame time', 'ms', 'The average time needed to deliver one frame. Shorter is faster.'],
  medianMs: ['Median frame time', 'ms', 'The middle frame time when ordered from fastest to slowest.'],
  p95: ['95th percentile', 'ms', 'At least 95% of frames arrived within this time.'],
  p99: ['99th percentile', 'ms', 'At least 99% of frames arrived within this time.'],
  variation: [
    'Frame time variation',
    'ms',
    'Standard deviation of frame times. Smaller values indicate steadier delivery.',
  ],
  spikes: [
    'Frame time spikes',
    '',
    'Each uninterrupted stretch of frames above your spike threshold counts once. You might feel a hitch.',
  ],
  spikesMin: [
    'Spikes per minute',
    '/min',
    'Spike count divided by recording length in minutes. Short runs can exaggerate this rate.',
  ],
  overBudget: [
    'Over target time',
    '%',
    'The share of frames that took longer than 1,000 milliseconds divided by your target FPS.',
  ],
  duration: ['Duration', 's', 'Total frame time, or the time from first to last reading for a sampled log.'],
  cpu: ['CPU usage', '%', 'Average processor load across all cores. A busy core can hide in the average.'],
  gpu: ['GPU usage', '%', 'Average reported load on the graphics processor.'],
  ram: ['RAM used', 'GiB', 'Average system memory in use, including other apps.'],
  vram: [
    'Graphics memory used',
    'GiB',
    'Average graphics memory in use. Some graphics chips share system memory.',
  ],
  swap: [
    'Swap used',
    'GiB',
    'Average space used for memory pages in swap. This alone cannot show active paging.',
  ],
  cpuTemp: [
    'CPU temperature',
    '°C',
    'Average processor temperature. Temperature alone cannot confirm a slowdown.',
  ],
  gpuTemp: [
    'GPU temperature',
    '°C',
    'Average graphics chip temperature. Temperature alone cannot confirm a slowdown.',
  ],
  power: ['GPU power', 'W', 'Average power reported for graphics. Total system power can differ.'],
  cpuPower: [
    'CPU power',
    'W',
    'Average power reported for the processor. Sensor coverage varies by computer.',
  ],
  cpuClock: ['CPU clock', 'MHz', 'Average reported processor clock speed.'],
  gpuClock: ['GPU clock', 'MHz', 'Average reported graphics core clock speed.'],
  pressure: ['Memory pressure', '%', 'Mean share of time that at least one task was waiting for memory.'],
  available: ['Available RAM', 'GiB', 'Average system memory available for new work.'],
  thermalThrottle: ['Thermal limits', '%', 'Average reported share of time a temperature limit was active.'],
  powerThrottle: ['Power limits', '%', 'Average reported share of time a power limit was active.'],
  busiestCore: [
    'Busiest CPU core',
    '%',
    'Mean of the highest core usage at each reading. The core can change.',
  ],
  backgroundCpu: ['Background CPU use', '%', 'Average share of processor capacity used by background work.'],
}

// Each accepted column has a specific unit. The two unused MangoHud fields
// are validated too, so shifted columns cannot silently become measurements.
type Sensor = [key: string, maximum: number, zeroUnavailable?: boolean]
const sensors = new Map<string, Sensor>([
  ['cpu_load', ['cpu', 100]],
  ['gpu_load', ['gpu', 100]],
  ['cpu_temp', ['cpuTemp', 200, true]],
  ['gpu_temp', ['gpuTemp', 200, true]],
  ['cpu_power', ['cpuPower', 10000, true]],
  ['gpu_power', ['power', 10000, true]],
  ['cpu_mhz', ['cpuClock', 20000, true]],
  ['gpu_core_clock', ['gpuClock', 20000, true]],
  ['ram_used', ['ram', 1048576, true]],
  ['swap_used', ['swap', 1048576]],
  ['gpu_vram_used', ['vram', 1048576, true]],
  ['gpu_mem_clock', ['', 100000]],
  ['process_rss', ['', 1048576]],
  // Optional Voyage fields for logs augmented by a separate collector.
  ['memory_psi_some_pct', ['pressure', 100]],
  ['ram_available_gib', ['available', 1048576]],
  ['thermal_throttle_pct', ['thermalThrottle', 100]],
  ['power_throttle_pct', ['powerThrottle', 100]],
  ['busiest_core_pct', ['busiestCore', 100]],
  ['background_cpu_pct', ['backgroundCpu', 100]],
])
const timeUnits = new Map([
  ['elapsed', 1e9],
  ['elapsed_ns', 1e9],
  ['elapsed_ms', 1e3],
  ['elapsed_s', 1],
  ['timestamp_ns', 1e9],
  ['timestamp_ms', 1e3],
  ['timestamp_s', 1],
])
const decimal = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i

function validateText(csv: string) {
  const maxBytes = 16 * 1024 * 1024
  if (csv.length > maxBytes || new TextEncoder().encode(csv).length > maxBytes)
    throw new Error('Choose a CSV file up to 16 MiB.')
  if (!csv.trim()) throw new Error('This file is empty. Record a benchmark before importing.')
  if (/[\0\uFFFD]/.test(csv)) throw new Error('Choose a UTF-8 text CSV file.')
  // Only single-line records are supported. Bound each record before splitting.
  let start = 0
  let lines = 1
  let quoted = false
  for (let i = 0; i < csv.length; i++) {
    if (i - start > 8192) throw new Error('A CSV line is too long. Choose a raw benchmark file.')
    if (csv[i] === '"') quoted = !quoted
    if (csv[i] === '\n' || csv[i] === '\r') {
      if (quoted) throw new Error('A CSV quote is missing or spans several lines.')
      if (csv[i] === '\r' && csv[i + 1] === '\n') i++
      if (++lines > 300010)
        throw new Error('Too many CSV lines. Choose a shorter run of up to 300,000 readings.')
      start = i + 1
    }
  }
  if (quoted) throw new Error('A CSV quote is missing.')
}

function columnNames(row: string[]) {
  const names = row.map((cell) => {
    const name = cell
      .trim()
      .toLowerCase()
      .replace(/[\s([._]+/g, '_')
      .replace(/[\])]$/, '')
    return /^(?:frame_time|frametime)(?:_ms)?$/.test(name) ? 'frametime' : name
  })
  if (names.includes('average_fps'))
    throw new Error('This is a summary. Choose the timestamped game CSV instead.')
  if (!names.includes('fps') && !names.includes('frametime'))
    throw new Error('Missing FPS or frame time. Choose the raw MangoHud CSV.')
  if (new Set(names).size !== names.length || names.filter((n) => timeUnits.has(n)).length > 1)
    throw new Error('Duplicate CSV columns. Keep one column per reading.')
  for (const name of names) {
    if (name !== 'fps' && name !== 'frametime' && !timeUnits.has(name) && !sensors.has(name))
      throw new Error('Unknown column or measurement unit. Choose a supported raw MangoHud CSV.')
  }
  return names
}

// MangoHud may emit unquoted commas in model names. Never guess shifted columns.
function captureDetails(header: string[], row: string[]): Record<string, string> {
  if (header.join(',') !== 'os,cpu,gpu,ram,kernel,driver,cpuscheduler' || row.length !== 7) return {}
  const field = (i: number) => {
    const value = row[i].trim()
    return /^[a-z0-9][a-z0-9 ._+():,[\]®™-]{0,127}$/i.test(value) &&
      !/^(?:unknown|none|null|na|unavailable)$|password|secret|token/i.test(value)
      ? value
      : ''
  }
  const cpu = field(1),
    gpu = field(2),
    kernel = field(4),
    driver = field(5)
  const meta: Record<string, string> = {}
  if (cpu && gpu) meta.hardware = cpu + ' · ' + gpu
  if (kernel) meta.kernel = kernel
  if (driver) meta.driver = driver
  return meta
}

function readLog(csv: string) {
  validateText(csv)
  const fps: number[] = []
  const gpuByRow: number[] = []
  const ms: number[] = []
  const seconds: number[] = []
  const totals = new Map<string, { sum: number; count: number }>()
  let names: string[] = []
  let line = 0
  let versioned = false
  let systemHeader: string[] | undefined
  let captured: Record<string, string> = {}
  let origin = 0
  Papa.parse<string[]>(csv, {
    delimiter: ',',
    skipEmptyLines: true,
    step({ data, errors }) {
      line++
      if (errors.length) throw new Error('Malformed CSV near row ' + line + '. Check the quotes.')
      if (!names.length) {
        if (line === 1 && data[0] === 'v1') versioned = true
        if ((line === 1 || (versioned && line === 4)) && data.slice(0, 4).join(',') === 'os,cpu,gpu,ram') {
          systemHeader = data
          return
        }
        if (systemHeader && line === (versioned ? 5 : 2)) {
          captured = captureDetails(systemHeader, data)
          return
        }
        if (versioned && line <= 6) {
          if (
            (line === 3 && !/^-+SYSTEM INFO-+$/.test(data[0])) ||
            line === 4 ||
            (line === 6 && !/^-+FRAME METRICS-+$/.test(data[0]))
          )
            throw new Error('Invalid MangoHud v1 CSV headings.')
          return
        }
        names = columnNames(data)
        return
      }
      if (data.length !== names.length) throw new Error('Unexpected column count in row ' + line + '.')
      if (Math.max(ms.length, fps.length) >= 300000)
        throw new Error('Choose a shorter recording with up to 300,000 readings.')
      const row = Math.max(ms.length, fps.length)
      for (let i = 0; i < names.length; i++) {
        const name = names[i]
        const text = data[i].trim()
        const value = Number(text)
        const invalid = () => new Error('Invalid or missing ' + name + ' in row ' + line + '.')
        const sensor = sensors.get(name)
        if (sensor && /^(?:n\/a|na|--)?$/i.test(text)) continue
        if (
          !decimal.test(text) ||
          !Number.isFinite(value) ||
          value < 0 ||
          (value === 0 && /[1-9]/.test(text.split(/[eE]/)[0]))
        )
          throw invalid()
        if (sensor) {
          const [key, max, zeroUnavailable] = sensor
          if (value > max) throw invalid()
          if (!key || (zeroUnavailable && value === 0)) continue
          if (key === 'gpu') gpuByRow[row] = value
          const total = totals.get(key) ?? { sum: 0, count: 0 }
          total.sum += value
          total.count++
          totals.set(key, total)
        } else if (name === 'fps') {
          if (value > 1000000) throw invalid()
          fps.push(value)
        } else if (name === 'frametime') {
          if (value < 0.001 || value > 3600000) throw invalid()
          ms.push(value)
        } else {
          const unit = timeUnits.get(name)!
          if (value > Number.MAX_SAFE_INTEGER || (unit === 1e9 && !Number.isInteger(value))) throw invalid()
          if (!seconds.length) origin = value
          const t = (value - origin) / unit
          if (seconds.length && t <= seconds[seconds.length - 1])
            throw new Error('Timestamps must increase in every row. Check row ' + line + '.')
          seconds.push(t)
        }
      }
      if (fps.length && ms.length && Math.abs(fps[fps.length - 1] * ms[ms.length - 1] - 1000) > 100)
        throw new Error(
          'FPS and frame time disagree in row ' + line + '. Check the units or use the raw log.',
        )
    },
  })
  const count = Math.max(fps.length, ms.length)
  if (!count) throw new Error('No measurements found. Record a benchmark before importing.')
  const metrics: Analysis['metrics'] = {}
  const limitations: string[] = []
  const incomplete: string[] = []
  for (const name of names) {
    const key = sensors.get(name)?.[0]
    if (!key) continue
    const total = totals.get(key)
    if (!total || total.count < count)
      incomplete.push(metricInfo[key][0] + ' ' + (total?.count ?? 0) + '/' + count)
    if (total && total.count >= count * 0.8) metrics[key] = total.sum / total.count
  }
  if (incomplete.length)
    limitations.push(
      'Partial sensor data · ' +
        incomplete.join(', ') +
        '. Only sensors with at least 80% coverage contribute averages. FPS is independent.',
    )
  return { fps, ms, seconds, count, metrics, limitations, captured, gpuByRow }
}

function sum(values: ArrayLike<number>) {
  let total = 0
  for (let i = 0; i < values.length; i++) total += values[i]
  return total
}

function middle(sorted: Float64Array) {
  const i = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[i] : (sorted[i - 1] + sorted[i]) / 2
}

// Keep the endpoints and the extrema of each bucket in chronological order.
function chart(fps: number[], x: number[], ms?: number[]): Analysis['series'] {
  const point = (i: number) => {
    const p = { x: x[i] ?? i + 1, fps: fps[i] }
    return ms ? { ...p, ms: ms[i] } : p
  }
  if (fps.length <= 600) return fps.map((_, i) => point(i))
  const series = [point(0)]
  const end = fps.length - 1
  const width = Math.ceil((end - 1) / 299)
  for (let i = 1; i < end; i += width) {
    let lo = i
    let hi = i
    for (let j = i + 1; j < Math.min(i + width, end); j++) {
      if (fps[j] < fps[lo]) lo = j
      if (fps[j] > fps[hi]) hi = j
    }
    series.push(point(Math.min(lo, hi)))
    if (lo !== hi) series.push(point(Math.max(lo, hi)))
  }
  series.push(point(end))
  return series
}

export function analyze(csv: string, target: number | null, spike = 50, perFrame = false): Analysis {
  return analyzeRecording(csv, target, spike, perFrame).analysis
}

export function enoughEvidence({ count, kind, metrics }: Analysis) {
  return (
    Boolean(metrics.avg) &&
    count >= (kind === 'frames' ? 120 : 10) &&
    (metrics.duration === undefined || metrics.duration >= 5)
  )
}

export function analyzeRecording(
  csv: string,
  target: number | null,
  spike = 50,
  perFrame = false,
  manual: Record<string, string> = {},
) {
  if (target !== null && (!Number.isFinite(target) || target <= 0))
    throw new Error('Choose a positive FPS target or leave it unset.')
  if (!Number.isFinite(spike) || spike <= 0)
    throw new Error('Choose a positive spike threshold in milliseconds.')
  const log = readLog(csv)
  const meta = log.captured
  for (const [k, v] of Object.entries(manual)) if (v.trim()) meta[k] = v.trim()
  return { meta, analysis: summarize(log, target, spike, perFrame) }
}

// Sustained drift can cancel out across a file. Check complete one-second
// stretches as well as the total span, allowing for timestamp jitter.
function timingMismatch(seconds: number[], ms: number[], totalMs: number) {
  if (seconds.length < 2 || !ms.length) return false
  const expected = totalMs - ms[0]
  if (Math.abs(seconds[seconds.length - 1] * 1000 - expected) > Math.max(2, expected * 0.1)) return true
  let start = 0,
    duration = 0
  for (let i = 1; i < ms.length; i++) {
    duration += ms[i]
    if (duration < 1000) continue
    const observed = (seconds[i] - seconds[start]) * 1000
    if (Math.abs(observed - duration) > duration * 0.2) return true
    start = i
    duration = 0
  }
  return false
}

function summarize(
  log: ReturnType<typeof readLog>,
  target: number | null,
  spike: number,
  perFrame: boolean,
): Analysis {
  const { fps, ms, seconds, count, metrics, limitations } = log
  const totalMs = sum(ms)
  // The first logged frame started before the first timestamp.
  const spanMs = (seconds.at(-1) ?? 0) * 1000
  const mismatch = perFrame && timingMismatch(seconds, ms, totalMs)
  if (mismatch) limitations.push('The timestamps disagree with the frame times. Check the logging interval.')
  if (!perFrame || !ms.length || mismatch) {
    const rates = fps.length ? fps : ms.map((t) => 1000 / t)
    const sorted = new Float64Array(rates).sort()
    metrics.avg = sum(rates) / count
    metrics.median = middle(sorted)
    metrics.min = sorted[0]
    metrics.max = sorted[count - 1]
    if (target !== null) {
      let slow = 0,
        streak = 0,
        longest = 0,
        matched = 0,
        busy = 0,
        load = 0
      for (let i = 0; i < count; i++) {
        if (rates[i] >= target) {
          streak = 0
          continue
        }
        slow++
        longest = Math.max(longest, ++streak)
        const gpu = log.gpuByRow[i]
        if (gpu !== undefined) {
          matched++
          load += gpu
          if (gpu >= 95) busy++
        }
      }
      metrics.belowTarget = (100 * slow) / count
      metrics.slowStreak = longest
      if (matched >= 10 && matched >= slow * 0.8) {
        metrics.slowGpu = load / matched
        metrics.slowBusy = (100 * busy) / matched
      }
    }
    if (spanMs) metrics.duration = seconds[count - 1]
    limitations.push(
      'Sampled FPS can miss pauses. Frame times, lows and spikes require a confirmed frame-by-frame recording.',
    )
    if (!fps.length) limitations.push('FPS readings are calculated from individual sampled frame times.')
    return {
      kind: 'samples',
      count,
      metrics,
      limitations,
      series: chart(rates, seconds),
      xUnit: seconds.length ? 's' : 'index',
    }
  }

  const sorted = new Float64Array(ms).sort()
  const mid = Math.floor(count / 2)
  metrics.duration = totalMs / 1000
  metrics.meanMs = totalMs / count
  metrics.avg = 1000 / metrics.meanMs
  metrics.medianMs = middle(sorted)
  metrics.median = count % 2 ? 1000 / sorted[mid] : (1000 / sorted[mid - 1] + 1000 / sorted[mid]) / 2
  metrics.min = 1000 / sorted[count - 1]
  metrics.max = 1000 / sorted[0]
  const low = (divisor: number) => {
    const n = Math.ceil(count / divisor)
    return (1000 * n) / sum(sorted.subarray(-n))
  }
  if (count >= 20) metrics.p95 = sorted[Math.ceil((count * 95) / 100) - 1]
  if (count >= 100) {
    metrics.p99 = sorted[Math.ceil((count * 99) / 100) - 1]
    metrics.low1 = low(100)
  }
  if (count >= 1000) metrics.low01 = low(1000)
  else
    limitations.push(
      'The 95th percentile needs 20 frames, the 99th and 1% low need 100, and the 0.1% low needs 1,000.',
    )

  let elapsed = 0
  let spikes = 0
  let over = 0
  let squared = 0
  const budget = target === null ? Infinity : 1000 / target
  // The raw rates and timestamps are no longer needed after validation.
  for (let i = 0; i < count; i++) {
    elapsed += ms[i]
    seconds[i] = elapsed / 1000
    fps[i] = 1000 / ms[i]
    if (ms[i] > spike && (!i || ms[i - 1] <= spike)) spikes++
    if (ms[i] > budget) over++
    squared += (ms[i] - metrics.meanMs) ** 2
  }
  metrics.spikes = spikes
  metrics.spikesMin = (spikes * 60) / metrics.duration
  metrics.variation = Math.sqrt(squared / count)
  if (target !== null) metrics.overBudget = (100 * over) / count
  return { kind: 'frames', count, metrics, limitations, series: chart(fps, seconds, ms), xUnit: 's' }
}
