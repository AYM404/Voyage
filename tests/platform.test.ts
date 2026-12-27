import { afterEach, expect, it, vi } from 'vitest'
import { load, save, type Data } from '../src/platform'
import { analyze } from '../src/engine'

const run = {
  id: 'a',
  game: 'Fixture',
  demo: false,
  date: '2026-12-01',
  meta: {},
  analysis: analyze('fps\n55\n65', 60),
  findings: [],
  done: [],
  goal: 'Increase FPS',
  target: 60,
  spike: 50,
}
const history: Data = {
  revision: 1,
  runs: [run, { ...run, id: 'b' }],
  comparisons: [{ a: ['a'], b: ['b'] }],
  preferences: {
    ready: true,
    goal: run.goal,
    target: 60,
    spike: 50,
    interval: 1,
    theme: 'Dark',
    units: '°C',
  },
}
afterEach(() => vi.unstubAllGlobals())

it('refreshes old generic advice without reconstructing missing sample pairs or changing completed tasks', async () => {
  const old = {
    ...run,
    game: 'Need for Speed Heat',
    analysis: { ...run.analysis, count: 80, metrics: { avg: 54.74, gpu: 79.79 } },
    findings: [
      {
        issue: 'More evidence needed',
        explanation: 'Unknown',
        confidence: 'Insufficient information',
        evidence: '54.74',
        action: 'Record another run',
        how: 'Repeat',
        undo: 'Stop',
        tradeoff: 'Time',
        verify: 'Review',
      },
    ],
  }
  const saved = { ...history, runs: [old, { ...old, id: 'b', done: [0] }] }
  const setItem = vi.fn()
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(saved), setItem })
  const data = await load()
  expect(data?.runs[0].findings[0].action).toContain('Resolution Scale')
  expect(data?.runs[0].analysis.metrics).toEqual(old.analysis.metrics)
  expect(data?.runs[1].findings).toEqual(old.findings)
  expect(setItem).not.toHaveBeenCalled()
})

it.each([
  { comparisons: [{ a: [], b: ['a'] }] },
  { comparisons: [{ a: ['missing'], b: ['a'] }] },
  { runs: [run, run] },
  { runs: [{ ...run, done: null }], comparisons: [] },
  { runs: [{ ...run, analysis: { ...run.analysis, metrics: { avg: 60, bad: 1 } } }], comparisons: [] },
  { runs: [{ ...run, analysis: { ...run.analysis, series: [{ x: 0, fps: '60' }] } }], comparisons: [] },
  { preferences: { ...history.preferences, interval: 0 } },
  { revision: -1 },
])('refuses malformed history without rewriting it %#', async (changes) => {
  const setItem = vi.fn()
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ ...history, ...changes }), setItem })
  await expect(load()).rejects.toThrow(/history/i)
  expect(setItem).not.toHaveBeenCalled()
})

it('round trips the workspace and rejects stale browser revisions', async () => {
  let raw: string | null = null
  vi.stubGlobal('localStorage', { getItem: () => raw, setItem: (_: string, data: string) => (raw = data) })
  expect(await load()).toBeNull()
  await save(history)
  expect(await load()).toEqual(history)
  await expect(save(history)).rejects.toThrow(/another window/)
  expect(await load()).toEqual(history)
})
