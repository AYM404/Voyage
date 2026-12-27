import type { Analysis } from './engine'
import { enoughEvidence, metricInfo } from './engine'
import type { Finding } from './diagnostics'
import { settingsPlan, plannedFindings } from './tuning'

export type Run = {
  id: string
  date: string
  game: string
  meta: Record<string, string>
  goal: string
  target: number | null
  spike: number
  analysis: Analysis
  demo: boolean
  findings: Finding[]
  done: number[]
  digest?: string
  hardware?: Record<string, string>
  saved?: boolean
}
export const demoLabel = 'Demo data — not measured on your computer.'
export const fields: Record<string, string> = {
  tested: 'Tested setting',
  quality: 'Graphics settings',
  resolution: 'Resolution',
  scene: 'Scene',
  version: 'Game version',
  runtime: 'Runtime & version',
  hardware: 'Hardware',
  driver: 'Graphics driver',
  kernel: 'Kernel',
  power: 'Power conditions',
  notes: 'Notes',
}
export const fmt = (n?: number) =>
  n === undefined ? '—' : (Number(n.toFixed(2)) || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })
export const signed = (n?: number) => (n != null && n >= 0.005 ? '+' + fmt(n) : fmt(n))
const average = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length
// Imports are stored newest first. Prefer a distinct recording of the same game.
export function defaultPair(runs: Run[], current = runs[0]) {
  const candidates = runs.filter((r) => r.id !== current.id)
  const sameGame = candidates.filter((r) => r.game.trim().toLowerCase() === current.game.trim().toLowerCase())
  const other =
    sameGame.find(
      (r) => r.analysis.kind === current.analysis.kind && (!current.digest || r.digest !== current.digest),
    ) ??
    sameGame[0] ??
    candidates[0]
  const newer =
    current.date === other.date ? runs.indexOf(current) < runs.indexOf(other) : current.date > other.date
  return newer ? { a: [other.id], b: [current.id] } : { a: [current.id], b: [other.id] }
}
function stats(values: number[]) {
  if (!values.length) return
  const mean = average(values),
    n = values.length
  const sd = n >= 2 ? Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1)) : undefined
  // Conservative two-sided Student t critical values, using the next lower tabulated df.
  const t =
    n >= 31
      ? 2.043
      : n >= 21
        ? 2.086
        : n >= 11
          ? 2.229
          : [0, 0, 12.707, 4.303, 3.183, 2.777, 2.571, 2.447, 2.365, 2.307, 2.263][n]
  return { mean, sd, margin: n >= 3 && sd !== undefined ? (t * sd) / Math.sqrt(n) : undefined }
}
export function compare(a: Run[], b: Run[]) {
  const all = [...a, ...b]
  const differs = (get: (r: Run) => unknown) => new Set(all.map(get)).size > 1
  const warnings = Object.keys(fields)
    .filter((k) => k !== 'notes' && differs((r) => r.meta[k] || ''))
    .map((k) => fields[k])
  const missing = Object.keys(fields)
    .filter(
      (k) =>
        k !== 'notes' && (k !== 'tested' || all.some((r) => r.meta.tested)) && all.some((r) => !r.meta[k]),
    )
    .map((k) => fields[k])
  function differentLength(group: Run[]) {
    const durations = group.flatMap((r) => r.analysis.metrics.duration ?? [])
    return Math.max(...durations) > 1.2 * Math.min(...durations)
  }
  if (differentLength(all)) warnings.push('Duration (>20%)')
  if (all.some((r) => r.analysis.metrics.duration === undefined)) missing.push('Duration')
  if (differs((r) => r.target)) warnings.push('FPS target')
  if (differs((r) => r.spike)) warnings.push('Spike threshold')
  const incompatible =
    differs((r) => r.game.trim().toLowerCase()) || differs((r) => r.demo) || differs((r) => r.analysis.kind)
  const repeated = differsWithin(a) || differsWithin(b) || differentLength(a) || differentLength(b)
  function differsWithin(group: Run[]) {
    return Object.keys(fields).some(
      (k) => k !== 'notes' && new Set(group.map((r) => r.meta[k] || '')).size > 1,
    )
  }
  const duplicate = new Set(all.map((r) => r.digest || r.id)).size !== all.length
  function values(group: Run[], key: string) {
    const list = group.flatMap((r) => r.analysis.metrics[key] ?? [])
    return list.length === group.length ? list : []
  }
  const invalid = incompatible || duplicate || repeated
  const insufficient = all.some((r) => !enoughEvidence(r.analysis))
  const before = invalid || insufficient ? undefined : stats(values(a, 'avg')),
    after = invalid || insufficient ? undefined : stats(values(b, 'avg'))
  const rows = invalid
    ? []
    : Object.keys(metricInfo).flatMap((key) => {
        if (
          (['overBudget', 'slowGpu', 'slowBusy', 'slowStreak', 'belowTarget'].includes(key) &&
            differs((r) => r.target)) ||
          (key.startsWith('spikes') && differs((r) => r.spike))
        )
          return []
        const left = values(a, key),
          right = values(b, key)
        if (!left.length || !right.length) return []
        const old = average(left),
          now = average(right),
          delta = now - old
        const percent = old && !key.toLowerCase().includes('temp') ? (100 * delta) / old : undefined
        return [{ key, old, now, delta, percent }]
      })
  const signals = rows.flatMap(({ key, delta, percent }) => {
    if (key === 'spikesMin' && percent == null && delta >= 1) return -1
    if (percent == null || Math.abs(percent) < 3) return []
    if (['avg', 'low1'].includes(key)) return Math.sign(delta)
    if (['p99', 'spikesMin'].includes(key)) return -Math.sign(delta)
    return []
  })
  const outcome =
    incompatible || repeated
      ? 'Benchmarks are not directly comparable'
      : !before || !after
        ? 'Insufficient evidence'
        : signals.includes(1) && signals.includes(-1)
          ? 'Mixed results'
          : signals.includes(1)
            ? 'Performance improved'
            : signals.includes(-1)
              ? 'Performance decreased'
              : 'No meaningful difference detected'
  const note = duplicate
    ? 'Select distinct recordings for each group.'
    : incompatible
      ? 'Use the same game and recording type.'
      : repeated
        ? 'Keep settings consistent and durations within 20% of the shortest run in each group.'
        : insufficient
          ? 'Each run needs a positive average FPS and 120 frames or 10 samples. Record at least 5 seconds when timing is available.'
          : Math.min(a.length, b.length) < 3
            ? 'Preliminary observation. Repeat each setup at least three times.'
            : 'Based on run averages. Intervals assume independent recordings under matching conditions.'
  const next =
    outcome === 'No meaningful difference detected'
      ? ' The change was small. Restore the original setting if image quality suffered. Check for an FPS cap, then test one different setting on the same route. Compare the share of samples below target or the 1% low when available.'
      : ''
  return { outcome, rows, before, after, warnings, missing, note: note + next }
}
// Compare the two latest dates with matching route, device and graphics conditions.
export function regression(sorted: Run[]) {
  const latest = sorted[0]
  const match = ['quality', 'resolution', 'hardware', 'scene', 'power']
  if (!latest || latest.demo || match.some((k) => !latest.meta[k])) return
  const comparable = sorted.filter(
    (r) =>
      (r.meta.tested || '') === (latest.meta.tested || '') &&
      match.every((k) => r.meta[k] === latest.meta[k]),
  )
  const previous = comparable.find((r) => r.date < latest.date)
  if (!previous) return
  const a = comparable.filter((r) => r.date === previous.date),
    b = comparable.filter((r) => r.date === latest.date)
  if (a.length < 2 || b.length < 2) return
  const result = compare(a, b)
  const fps = (r: Run) => r.analysis.metrics.avg!
  if (
    result.outcome === 'Performance decreased' &&
    !result.warnings.includes('Duration (>20%)') &&
    Math.max(...b.map(fps)) <= 0.97 * Math.min(...a.map(fps))
  )
    return previous.date
}
export type Comparison = ReturnType<typeof compare>
export type Format = 'html' | 'json' | 'csv'
function escapeHtml(s: string) {
  return s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}
export function report(run: Run, type: Format, comparison?: Comparison) {
  const { analysis, goal, target, demo, hardware, spike } = run
  const game = /[\\/@:=]|token|password|secret|key\b/i.test(run.game) ? 'Game omitted' : run.game
  const origin = demo
    ? demoLabel
    : 'Imported recording • hardware listed separately describes the import device.'
  const specs = Object.fromEntries(
    Object.entries(hardware || {}).filter(
      ([k, v]) =>
        (['Processor', 'Graphics', 'System memory', 'Architecture', 'Logical CPUs'].includes(k) ||
          /^Graphics \(card \d+\)$/.test(k)) &&
        !/[\\/@=]|token|secret|password/i.test(v),
    ),
  )
  const suggestedSettings = settingsPlan(run)
  const findings = plannedFindings(run, suggestedSettings)
  const data = {
    origin,
    game,
    goal,
    target,
    spike,
    hardware: specs,
    analysis,
    findings,
    suggestedSettings,
    comparison,
  }
  if (type === 'json') return JSON.stringify(data, null, 2)
  const lines = [
    origin,
    game,
    goal,
    'FPS target ' + (target ?? 'unset'),
    'Spike threshold ' + spike + ' ms',
    'Import device • ' + (Object.values(specs).join(' · ') || 'Unavailable'),
    analysis.count + ' ' + analysis.kind,
    'Recommended settings · Manual test only',
    suggestedSettings.setting + ' · ' + suggestedSettings.value,
    suggestedSettings.detail,
    ...(suggestedSettings.alternative ? [suggestedSettings.alternative] : []),
    ...analysis.limitations,
  ]
  const metrics = Object.entries(analysis.metrics).map(([k, v]) => [
    metricInfo[k][0],
    String(v),
    metricInfo[k][1],
  ])
  const advice = findings.flatMap((f) => [
    f.issue,
    f.confidence,
    f.explanation,
    f.evidence,
    f.action,
    f.how,
    f.tradeoff,
    f.undo,
    f.verify,
  ])
  const changes = comparison
    ? [
        comparison.outcome,
        comparison.note,
        ...comparison.warnings.map((k) => 'Different • ' + k),
        ...comparison.missing.map((k) => 'Unknown • ' + k),
        ...comparison.rows.map(
          (r) =>
            metricInfo[r.key][0] +
            ' • ' +
            fmt(r.old) +
            ' → ' +
            fmt(r.now) +
            ' ' +
            metricInfo[r.key][1] +
            ' (' +
            signed(r.delta) +
            (r.percent == null ? '' : ', ' + signed(r.percent) + '%') +
            ')',
        ),
      ]
    : []
  if (type === 'csv') {
    const rows = [
      ...lines.map((s) => [s]),
      ...metrics,
      ...[...advice, ...changes].map((s) => [s]),
      ['Position (' + analysis.xUnit + ')', 'FPS', 'Frame time (ms)'],
      ...analysis.series.map((p) => [String(p.x), String(p.fps ?? ''), String(p.ms ?? '')]),
    ]
    return rows
      .map((row) =>
        row.map((s) => '"' + (/^[\s]*[=+@-]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"').join(','),
      )
      .join('\r\n')
  }
  const paragraphs = (items: string[]) => items.map((s) => '<p>' + escapeHtml(s) + '</p>').join('')
  const vals = analysis.series.flatMap((p) => p.fps ?? [])
  const max = Math.max(...vals, 1)
  const first = analysis.series[0]?.x ?? 0,
    last = analysis.series.at(-1)?.x ?? 0
  const graph = vals.length
    ? '<h2>FPS across recording · peak ' +
      fmt(max) +
      '</h2><svg viewBox="0 0 800 140"><polyline stroke="#0872bd" stroke-width="2" fill="none" points="' +
      analysis.series
        .filter((p) => p.fps != null)
        .map((p) => [((p.x - first) * 800) / (last - first || 1), 138 - (135 * p.fps!) / max].join(','))
        .join(' ') +
      '"/></svg><p>' +
      fmt(first) +
      ' – ' +
      fmt(last) +
      ' ' +
      analysis.xUnit +
      '</p>'
    : ''
  return (
    '<!doctype html><html lang="en"><meta charset="utf-8"><title>Voyage report</title><style>body{max-width:800px;margin:auto;padding:32px;font:16px/1.5 system-ui;color:#172135}h2{color:#145893}td{border-bottom:1px solid #ddd;padding:6px 16px}svg{width:100%;background:#edf6ff}</style><h1>Voyage</h1>' +
    paragraphs(lines) +
    graph +
    '<table>' +
    metrics
      .map((row) => '<tr>' + row.map((s) => '<td>' + escapeHtml(s) + '</td>').join('') + '</tr>')
      .join('') +
    '</table><h2>Findings and next steps</h2>' +
    paragraphs(advice) +
    (changes.length ? '<h2>Comparison</h2>' + paragraphs(changes) : '') +
    '</html>'
  )
}
