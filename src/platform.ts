import { invoke, isTauri } from '@tauri-apps/api/core'
import type { Run, Format } from './core'
import { metricInfo } from './engine'
import { diagnose } from './diagnostics'
export type Prefs = {
  goal: string
  target: number | null
  spike: number
  interval: number
  units: '°C' | '°F'
  theme: 'Dark' | 'Light'
  ready: boolean
}
export type Pair = { a: string[]; b: string[] }
export type Data = { revision?: number; runs: Run[]; comparisons: Pair[]; preferences: Prefs }
export type Hardware = {
  platform: string
  notice: string
  specs: Record<string, string>
  capabilities: string[]
  live: boolean
}
export const native = isTauri()
const key = 'framebridge-v1'
const text = (s: unknown) => typeof s === 'string'
const labels = (obj: unknown) =>
  !!obj && typeof obj === 'object' && !Array.isArray(obj) && Object.values(obj).every(text)
function settings(p: Prefs | Run) {
  return (
    text(p.goal) &&
    (p.target === null || (Number.isInteger(p.target) && p.target >= 1 && p.target <= 1000)) &&
    Number.isInteger(p.spike) &&
    p.spike >= 1 &&
    p.spike <= 5000
  )
}
function validRun(r: Run) {
  if (
    !r ||
    r.demo !== false ||
    !text(r.id) ||
    !r.id ||
    !text(r.game) ||
    !text(r.date) ||
    !settings(r) ||
    !labels(r.meta) ||
    (r.hardware !== undefined && !labels(r.hardware)) ||
    !Array.isArray(r.done) ||
    !r.done.every(Number.isInteger) ||
    !Array.isArray(r.findings) ||
    !r.findings.every(
      (f) =>
        labels(f) &&
        [
          f.issue,
          f.explanation,
          f.evidence,
          f.confidence,
          f.action,
          f.how,
          f.tradeoff,
          f.undo,
          f.verify,
        ].every(text),
    )
  )
    return false
  const a = r.analysis
  return (
    !!a &&
    ['samples', 'frames'].includes(a.kind) &&
    ['s', 'index'].includes(a.xUnit) &&
    Number.isInteger(a.count) &&
    a.count > 0 &&
    a.count <= 300000 &&
    Number.isFinite(a.metrics?.avg) &&
    Object.entries(a.metrics).every(([k, v]) => Object.hasOwn(metricInfo, k) && Number.isFinite(v)) &&
    Array.isArray(a.limitations) &&
    a.limitations.every(text) &&
    Array.isArray(a.series) &&
    a.series.length > 0 &&
    a.series.length <= 600 &&
    a.series.every(
      (p) =>
        p && Number.isFinite(p.x) && Number.isFinite(p.fps) && (p.ms === undefined || Number.isFinite(p.ms)),
    )
  )
}
function validHistory({ revision = 0, preferences: p, runs, comparisons }: Data) {
  if (
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    !p ||
    !settings(p) ||
    typeof p.ready !== 'boolean' ||
    ![1, 2, 5, 10].includes(p.interval) ||
    !['°F', '°C'].includes(p.units) ||
    !['Dark', 'Light'].includes(p.theme) ||
    !Array.isArray(runs) ||
    !runs.every(validRun) ||
    !Array.isArray(comparisons)
  )
    return false
  const ids = new Set(runs.map((r) => r.id))
  const group = (list: string[]) => Array.isArray(list) && list.length > 0 && list.every((id) => ids.has(id))
  return ids.size === runs.length && comparisons.every((pair) => pair && group(pair.a) && group(pair.b))
}
export async function load(): Promise<Data | null> {
  const data: Data | null = native
    ? await invoke<Data | null>('workspace', { data: null })
    : JSON.parse(localStorage.getItem(key) ?? 'null')
  if (data !== null && !validHistory(data))
    throw Error('Could not read your history. Existing data was left in place.')
  for (const r of data?.runs ?? []) {
    if (r.findings.length === 1 && r.findings[0].issue === 'More evidence needed' && !r.done.length) {
      r.findings = diagnose(r.analysis, r.goal, r.target, r.game, r.meta.hardware || '')
    }
  }
  return data
}
export async function save(data: Data) {
  if (data.runs.some((r) => r.demo !== false)) throw Error('Demo recordings cannot enter your history.')
  if (native) await invoke('workspace', { data })
  else {
    const revision = JSON.parse(localStorage.getItem(key) || 'null')?.revision ?? 0
    if (data.revision !== revision + 1)
      throw Error('History changed in another window. Reload before saving.')
    localStorage.setItem(key, JSON.stringify(data))
  }
}
export async function download(body: string, format: Format) {
  if (native) return invoke<boolean>('export_report', { body, format })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([body], { type: 'application/octet-stream' }))
  a.download = 'Voyage.' + format
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  return true
}
export function processFiles(
  files: File[],
  base: Omit<Run, 'id' | 'analysis' | 'findings'>,
  perFrame: boolean,
): Promise<Run[]> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./analyze.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }) => {
      worker.terminate()
      if (data.error) reject(Error(data.error))
      else resolve(data.runs)
    }
    worker.onerror = () => {
      worker.terminate()
      reject(Error('Analysis could not start. Please reload Voyage.'))
    }
    worker.postMessage({ files, base, perFrame })
  })
}
