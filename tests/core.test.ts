import { test, expect } from 'vitest'
import { compare, report, regression, defaultPair, type Run } from '../src/core'
let serial = 0
function run(avg: number, extra: Partial<Run> = {}): Run {
  return {
    id: String(++serial),
    game: 'Racer',
    meta: {},
    goal: 'Increase FPS',
    target: 60,
    spike: 50,
    date: '2026-12-26',
    demo: false,
    done: [],
    analysis: { metrics: { avg }, series: [], limitations: [], kind: 'samples', count: 150, xUnit: 'index' },
    findings: [],
    ...extra,
  }
}
test('preliminary, incompatible and mixed results remain distinct', () => {
  const a = run(50),
    b = run(60)
  expect(compare([a], [b]).outcome).toBe('Performance improved')
  expect(compare([a], [b]).note).toMatch(/preliminary/i)
  expect(compare([a], [a]).outcome).toBe('Insufficient evidence')
  expect(compare([a], [run(51)]).outcome).toMatch(/No meaningful/)
  expect(compare([a], [run(60, { game: 'Different' })]).outcome).toMatch(/not directly/)
  a.analysis.metrics.low1 = 40
  b.analysis.metrics.low1 = 30
  expect(compare([a], [b]).outcome).toBe('Mixed results')
  a.analysis.metrics.power = 0
  b.analysis.metrics.power = 20
  expect(compare([a], [b]).rows.find((r) => r.key === 'power')?.percent).toBeUndefined()
})
test('small differences suggest a next step and comparisons respect different targets', () => {
  const a = run(54.74)
  const b = run(55)
  const subset = { belowTarget: 60, slowBusy: 80, slowGpu: 92, slowStreak: 30 }
  for (const r of [a, b]) Object.assign(r.analysis.metrics, subset)
  const result = compare([a], [b])
  expect(result.note).toContain('Restore the original setting')
  expect(result.rows.map((r) => r.key)).toContain('slowGpu')
  b.target = 90
  expect(compare([a], [b]).rows.map((r) => r.key)).toEqual(['avg'])
})
test('intervals require independent runs and use run means', () => {
  const c = compare([run(59), run(60), run(61)], [run(50), run(51), run(52)])
  expect(c.before?.sd).toBe(1)
  expect(c.before?.margin).toBeCloseTo(2.484, 2)
  expect(c.outcome).toBe('Performance decreased')
})
test('brief recordings keep descriptive values without verdicts or intervals', () => {
  for (const [kind, count, duration] of [
    ['frames', 119, 6],
    ['frames', 150, 1.5],
    ['samples', 20, 4.99],
    ['samples', 9, 10],
  ] as const) {
    const short = run(50)
    Object.assign(short.analysis, { kind, count })
    short.analysis.metrics.duration = duration
    const others = [60, 62, 61, 50, 52].map((avg) => run(avg))
    for (const r of others) r.analysis.kind = kind
    const c = compare([short, ...others.slice(3)], others.slice(0, 3))
    expect(c.outcome).toBe('Insufficient evidence')
    expect(c.note).toContain('5 seconds')
    expect(c.rows[0].key).toBe('avg')
    expect(c.before?.margin).toBeUndefined()
    expect(c.after?.margin).toBeUndefined()
  }
})
test('mismatched durations invalidate repeats within a group only', () => {
  const set = (times: number[], avg: number) =>
    times.map((t) => {
      const r = run(avg)
      r.analysis.metrics.duration = t
      return r
    })
  const b = set([30, 31, 32], 60)
  expect(compare(set([10, 11, 12], 50), b).outcome).toBe('Performance improved')
  const c = compare(set([10, 11, 13], 50), b)
  expect(c.outcome).toMatch(/not directly/)
  expect(c.note).toMatch(/duration/i)
  expect(c.before).toBeUndefined()
})
test('open comparison keeps the newer result on the right and finds the same game', () => {
  const latest = run(60),
    other = run(15, { game: 'Other' }),
    old = run(48, { date: '2026-12-01' })
  for (const chosen of [latest, old])
    expect(defaultPair([latest, other, old], chosen)).toEqual({ a: [old.id], b: [latest.id] })
  expect(defaultPair([old, other, latest])).toEqual({ a: [old.id], b: [latest.id] })
})
test('same-day imports prefer the previous distinct recording with the same timing mode', () => {
  const current = run(60, { digest: 'new' })
  const old = run(48)
  const frame = run(45)
  frame.analysis.kind = 'frames'
  expect(defaultPair([current, run(60, { digest: 'new' }), frame, old])).toEqual({
    a: [old.id],
    b: [current.id],
  })
})
test('duplicates and incompatible recordings do not produce intervals', () => {
  const a = run(60)
  expect(compare([a, a, a], [run(55)]).before?.margin).toBeUndefined()
  expect(compare([run(60)], [run(50, { game: 'Other' })]).rows).toHaveLength(0)
})
test('a repeated drop needs distinct runs, matched conditions and no overlapping ranges', () => {
  const meta = { quality: 'low', scene: 'track', resolution: '1080p', hardware: 'PC A', power: 'plugged in' }
  const set = (date: string, fps: number[]) => fps.map((avg) => run(avg, { date, meta }))
  const older = set('2026-12-01', [60, 61])
  const newer = set('2026-12-02', [50, 51])
  expect(regression([...newer, ...older])).toBeTruthy()
  expect(regression([newer[0], newer[0], ...older])).toBeFalsy()
  expect(regression([...newer, ...set('2026-12-01', [50, 61])])).toBeFalsy()
  expect(
    regression([...newer, ...older.map((r) => ({ ...r, meta: { ...meta, scene: 'city' } }))]),
  ).toBeFalsy()
})
test('reports omit private text, protect cells and disallow markup', () => {
  const a = run(58, {
    game: '=1+2<script>',
    meta: { notes: 'C:/Users/Private/token', runtime: 'secret' },
    demo: true,
  })
  for (const type of ['json', 'csv', 'html'] as const) {
    const text = report(a, type)
    expect(text).not.toMatch(/Private|secret/)
    expect(text).toContain('Demo data')
    if (type === 'html') expect(text).not.toContain('<script>')
    if (type === 'csv') expect(text).not.toContain('"=1')
  }
})

test('reports include numbered graphics cards and omit unsafe or unrelated labels', () => {
  const r = run(60, {
    hardware: {
      'Graphics (card 0)': 'Radeon iGPU',
      'Graphics (card 3)': 'Discrete GPU',
      'Graphics (card 4)': '/home/private',
      'Graphics (user)': 'private',
      'GPU vendor (card 0)': 'private',
    },
  })
  for (const format of ['json', 'csv', 'html'] as const) {
    const output = report(r, format)
    expect(output).toContain('Radeon iGPU')
    expect(output).toContain('Discrete GPU')
    expect(output).not.toContain('private')
  }
})
