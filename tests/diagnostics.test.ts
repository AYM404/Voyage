import { describe, expect, it } from 'vitest'
import { diagnose, goals } from '../src/diagnostics'
import { analyze, type Analysis } from '../src/engine'
import { demos } from '../src/demo'

function run(
  metrics: Analysis['metrics'],
  goal = 0,
  options: Partial<Analysis> = {},
  target: number | null = 60,
  game = '',
  hardware = '',
) {
  return diagnose(
    {
      kind: 'frames',
      count: 1200,
      metrics: { avg: 40, duration: 30, ...metrics },
      series: [],
      xUnit: 's',
      limitations: [],
      ...options,
    },
    goals[goal],
    target,
    game,
    hardware,
  )
}

describe('evidence gates', () => {
  it('withholds advice for a snapshot or missing FPS', () => {
    for (const result of [
      run({ gpu: 99 }, 0, { count: 1 }),
      run({ gpu: 99, duration: 1 }),
      run({}, 0, { metrics: { gpu: 99 } }),
    ]) {
      expect(result).toHaveLength(1)
      expect(result[0].confidence).toBe('Insufficient information')
    }
  })

  it('does not turn average CPU load, memory occupancy, watts or temperature into a cause', () => {
    const [result] = run({ cpu: 100, gpu: 45, ram: 28, swap: 12, cpuTemp: 92, power: 180 })
    expect(result.confidence).toBe('Confirmed measurement')
    expect(result.explanation).toContain('do not isolate a cause')
  })

  it('relates a busy CPU core to GPU headroom and a missed target', () => {
    const metrics = { busiestCore: 98, gpu: 55 }
    expect(run(metrics)[0]).toMatchObject({ issue: expect.stringMatching(/CPU/), confidence: 'Possible' })
    expect(run({ busiestCore: 98 })[0].issue).not.toMatch(/CPU/)
    expect(run({ ...metrics, avg: 65 })[0].issue).not.toMatch(/CPU/)
  })

  it('separates measured background load from speculation', () => {
    expect(run({ backgroundCpu: 34 })[0].issue).toMatch(/background/i)
    expect(run({ cpu: 34 })[0].issue).not.toMatch(/background/i)
  })

  it('looks for a narrow FPS plateau with graphics headroom before mentioning sync', () => {
    const metrics = { avg: 30, min: 29.9, max: 30.1, gpu: 52 }
    expect(run(metrics)[0]).toMatchObject({ issue: expect.stringMatching(/sync/i), confidence: 'Possible' })
    expect(run({ ...metrics, min: 18 })[0].issue).not.toMatch(/sync/i)
  })

  it('uses pressure or low available memory with swap, never swap alone', () => {
    const [pressure] = run({ pressure: 12, swap: 3, available: 0.7 })
    expect(pressure.issue).toMatch(/memory/i)
    expect(pressure.evidence).toMatch(/12.*3 GiB/)
    expect(pressure.confidence).toBe('Strong evidence')
    expect(run({ available: 0.7, swap: 3 })[0].confidence).toBe('Possible')
    expect(run({ swap: 3 })[0].issue).not.toMatch(/memory/i)
  })

  it('requires direct limit evidence and keeps the effect uncertain', () => {
    const limits = run({ thermalThrottle: 5, powerThrottle: 12 })
    expect(limits.map((item) => item.issue).join(' ')).toMatch(/thermal.*power/i)
    expect(limits.every((item) => item.confidence === 'Confirmed measurement')).toBe(true)
  })
})

describe('recommendations', () => {
  it('reports a baseline without requiring an FPS target for an informational goal', () => {
    const [result] = run({ gpu: 95 }, 6, {}, null)
    expect(result.confidence).toBe('Confirmed measurement')
    expect(result.evidence).toContain('40')
  })

  it('prioritizes measured frame delivery over a graphics experiment for a balance goal', () => {
    const metrics = { gpu: 99, spikes: 4 }
    expect(run(metrics, 0)[0].issue).toMatch(/graphics/i)
    expect(run(metrics, 5)[0].issue).toMatch(/spike/i)
  })

  it.each([
    ['Cyberpunk 2077', 'Volumetric Fog Resolution'],
    ['RED DEAD REDEMPTION 2 ', 'Reflection Quality'],
    ['Need for Speed™ Heat', 'Resolution Scale'],
    ['Cyberpunk 2077 sequel', 'rendering resolution'],
    ['My native Linux game', 'rendering resolution'],
  ])('selects documented or generic advice for %s', (game, setting) => {
    const [result] = run({ gpu: 98 }, 0, {}, 60, game)
    expect(result.issue).toMatch(/graphics/i)
    expect(result.confidence).toBe('Possible')
    expect(result.how).toContain(setting)
    expect(result.evidence).toMatch(/98.*40.*60/)
  })

  it('uses integrated graphics context only when provided', () => {
    expect(run({ gpu: 97 }, 0, {}, 60, '', 'AMD integrated graphics')[0].explanation).toMatch(/shared|share/i)
    expect(run({ gpu: 97 })[0].explanation).not.toMatch(/shared|share/i)
  })

  it('does not invent a target or diagnose a graphics limit from utilization alone', () => {
    expect(run({ gpu: 98, avg: 80 })[0].issue).not.toMatch(/graphics/i)
    const [result] = run({ gpu: 98 }, 6, {}, null)
    expect(result.evidence).not.toMatch(/60/)
    expect(result.issue).not.toMatch(/limit/i)
  })

  it('prioritizes spikes for smoothness, distinguishes broader variation and bounds the list', () => {
    const changes = run({ gpu: 99, spikes: 8, pressure: 22, backgroundCpu: 26, overBudget: 32 }, 1)
    expect(changes).toHaveLength(3)
    expect(changes[0]).toMatchObject({
      issue: expect.stringMatching(/spike/i),
      confidence: 'Confirmed measurement',
    })
    expect(run({ p95: 35, medianMs: 20, spikes: 0 }, 2)[0].issue).toMatch(/uneven/i)
    for (const finding of changes) {
      expect(Object.values(finding)).toHaveLength(9)
      expect(Object.values(finding).every((text) => text.trim().length > 0)).toBe(true)
    }
  })

  it('withholds frame pacing advice for sampled logs', () => {
    const [result] = run({ spikes: 10, gpu: 98 }, 1, { kind: 'samples' })
    expect(result.confidence).toBe('Insufficient information')
    expect(result.how).toMatch(/frame/i)
    expect(result.evidence).not.toMatch(/spike/i)
  })

  it('requires relevant measurements for power and heat experiments', () => {
    expect(run({ gpu: 100 }, 3)[0].confidence).toBe('Insufficient information')
    expect(run({ gpu: 100 }, 4)[0].confidence).toBe('Insufficient information')
    const [battery] = run({ avg: 90, power: 41 }, 3)
    expect(battery.evidence).toMatch(/41 W/)
    expect(battery.how).toContain('60 FPS')
    const [heat] = run({ cpuTemp: 83 }, 4)
    expect(heat.evidence).toContain('83 °C')
    expect(heat.issue).not.toMatch(/throttl|overheat/i)
  })
})

describe('CSV to diagnostic evidence', () => {
  it('uses matched samples during drops even when the overall GPU load looks moderate', () => {
    const rows = Array.from({ length: 40 }, (_, i) => (i < 20 ? '42,99,0' : '62,61,0'))
    const a = analyze(['fps,gpu_load,gpu_power', ...rows].join('\n'), 60)
    expect(a.metrics).toMatchObject({ gpu: 80, belowTarget: 50, slowGpu: 99, slowBusy: 100, slowStreak: 20 })
    expect(a.limitations.join(' ')).toMatch(/GPU power.*0\/40/)
    const [f] = diagnose(a, goals[0], 60, 'Need for Speed Heat', '')
    expect(f.evidence).toMatch(/99%/)
    expect(f.action).toContain('Resolution Scale')
    expect(f.confidence).toBe('Possible')
  })
  it('offers a reversible test for a missed target and never fills sparse slow rows', () => {
    const rows = Array.from({ length: 50 }, (_, i) => (i < 6 ? '30,' : i < 10 ? '30,100' : '61,75'))
    const a = analyze(['fps,gpu_load', ...rows].join('\n'), 60)
    expect(a.metrics.slowGpu).toBeUndefined()
    const [f] = diagnose(a, goals[0], 60, 'Need for Speed Heat', '')
    expect(f.action).toContain('Resolution Scale')
    expect(f.how).toContain('same car')
    expect(f.verify).toMatch(/3%/)
    expect(f.issue).not.toMatch(/limiting/)
  })
  it.each([
    ['GPU-limited original', /graphics/i],
    ['Memory pressure', /memory/i],
    ['Severe frame-time spikes', /spike/i],
    ['Stable', /target|baseline/i],
  ])('classifies %s through the normal parser', (name, pattern) => {
    const sample = demos.find((demo) => demo.name === name)!
    const analysis = analyze(sample.csv, 60, 50, true)
    const [result] = diagnose(analysis, goals[0], 60, sample.game, '')
    expect(result.issue).toMatch(pattern)
  })

  it('uses direct measurements in extended CSVs and ignores sparse readings', () => {
    const rows = Array.from({ length: 30 }, (_, i) => [i, 40, i < 5 ? 98 : '', 7].join(','))
    const log = ['elapsed_s,fps,gpu_load,memory_psi_some_pct', ...rows].join('\n')
    const results = diagnose(analyze(log, 60), goals[0], 60, 'Example', '')
    expect(results.map((f) => f.issue)).toEqual(['Memory pressure'])
    expect(results[0].evidence).toContain('7%')
  })

  it('reports a contiguous spike as one event only in confirmed frame data', () => {
    const log = 'frametime\n' + ['90', '55', ...Array(350).fill('17')].join('\n')
    const result = (frames: boolean) => diagnose(analyze(log, 60, 50, frames), goals[1], 60, '', '')[0]
    expect(result(false).confidence).toBe('Insufficient information')
    expect(result(true).evidence).toMatch(/^1 spike /)
  })
})
