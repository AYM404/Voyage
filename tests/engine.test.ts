import { describe, expect, it } from 'vitest'
import legacy from '../fixtures/mangohud-v1.csv?raw'
import periodic from '../fixtures/mangohud-periodic.csv?raw'
import { analyze, analyzeRecording, metricInfo } from '../src/engine'
import { demos } from '../src/demo'

describe('MangoHud imports', () => {
  it.each([legacy, periodic])('keeps capture details separate and respects manual corrections', (csv) => {
    const { analysis, meta } = analyzeRecording(csv, 60, 50, false, {
      driver: 'Manual',
      kernel: '  ',
      notes: 'example',
    })
    expect(meta).toEqual({
      hardware: 'Demo CPU · Demo GPU',
      driver: 'Manual',
      kernel: 'Example',
      notes: 'example',
    })
    expect(JSON.stringify(analysis)).not.toMatch(/Demo CPU|Demo GPU|Example/)
  })
  it('does not trust shifted, unavailable or path-like system fields', () => {
    const csv = periodic.replace('Demo GPU', 'GPU,extra')
    expect(analyzeRecording(csv, 60).meta).toEqual({})
    const bad = periodic
      .replace('Demo CPU', 'unknown')
      .replace('Example,Example', '/home/player,token=private')
    expect(analyzeRecording(bad, 60).meta).toEqual({})
    expect(analyzeRecording('fps\n60', 60).meta).toEqual({})
  })
  it('reads the versioned layout, maps sensors by name and drops metadata', () => {
    const result = analyze(legacy, 60, 50, true)
    expect(result.kind).toBe('frames')
    expect(result.metrics).toMatchObject({
      cpu: 30,
      gpu: 95,
      cpuTemp: 64,
      gpuTemp: 71,
      gpuClock: 2250,
      vram: 3.5,
      ram: 11,
      swap: 0,
      power: 85,
    })
    expect(JSON.stringify(result)).not.toContain('Demo Linux')
  })

  it('keeps the new layout sampled by default and reads elapsed nanoseconds', () => {
    const result = analyze(periodic, 60)
    expect(result.kind).toBe('samples')
    expect(result.xUnit).toBe('s')
    expect(result.series).toEqual([
      { x: 0, fps: 100 },
      { x: 0.5, fps: 50 },
    ])
    expect(result.metrics).toMatchObject({ avg: 75, duration: 0.5, cpuPower: 33, cpuClock: 4400 })
    expect(result.metrics).not.toHaveProperty('meanMs')
    expect(result.metrics).not.toHaveProperty('spikes')
    expect(result.limitations.length).toBeGreaterThan(0)
  })

  it('keeps clearly periodic data sampled even if marked per-frame', () => {
    expect(analyze(periodic, 60, 50, true).kind).toBe('samples')
  })

  it('detects timing gaps even when later samples mask them in the overall span', () => {
    const csv =
      'frametime,elapsed_ms\n' +
      Array.from({ length: 401 }, (_, i) => '20,' + (i <= 200 ? 30 * i : 6000 + 10 * (i - 200))).join('\n')
    const result = analyze(csv, 60, 50, true)
    expect(result.kind).toBe('samples')
    expect(result.metrics.duration).toBe(8)
    expect(result.metrics).not.toHaveProperty('low1')
    expect(result.limitations.join(' ')).toMatch(/timestamps disagree/)
  })
  it('keeps per-frame captures with ordinary timestamp jitter and a real pause', () => {
    let elapsed = 0
    const csv =
      'frametime,elapsed_ms\n' +
      Array.from({ length: 401 }, (_, i) => {
        const ms = i === 90 ? 320 : 20
        elapsed += ms
        return ms + ',' + (elapsed + (i % 4))
      }).join('\n')
    const result = analyze(csv, 60, 50, true)
    expect(result.kind).toBe('frames')
    expect(result.metrics.spikes).toBe(1)
  })

  it('handles quoted fields, BOM, CRLF and explicit time units', () => {
    const result = analyze('\uFEFF"Elapsed (ms)","FPS"\r\n100,"60"\r\n350,40\r\n', null)
    expect(result.series).toEqual([
      { x: 0, fps: 60 },
      { x: 0.25, fps: 40 },
    ])
  })

  it('keeps zero FPS samples and never derives frame times or duration from FPS', () => {
    const result = analyze('fps\n50\n0\n100', 60, 50, true)
    expect(result.metrics).toEqual({
      avg: 50,
      median: 50,
      min: 0,
      max: 100,
      belowTarget: 200 / 3,
      slowStreak: 2,
    })
    expect(result.xUnit).toBe('index')
  })

  it('omits sparse or unavailable sensors without assigning missing readings a value', () => {
    const csv =
      'fps,cpu_load,gpu_load,gpu_power,gpu_temp\n' +
      '10,,100,0,0\n20,,50,0,0\n30,,50,0,0\n40,80,50,0,0\n50,90,,0,0'
    const result = analyze(csv, null)
    expect(result.metrics.gpu).toBe(62.5)
    expect(result.metrics.cpu).toBeUndefined()
    expect(result.metrics.power).toBeUndefined()
    expect(result.metrics.gpuTemp).toBeUndefined()
    expect(result.limitations.join(' ')).toMatch(/sensor/i)
  })

  it('supports explicitly named optional diagnostic columns', () => {
    const csv =
      'fps,memory_psi_some_pct,ram_available_gib,thermal_throttle_pct,power_throttle_pct,busiest_core_pct,background_cpu_pct\n60,2,5,0,5,92,4'
    expect(analyze(csv, null).metrics).toMatchObject({
      pressure: 2,
      available: 5,
      thermalThrottle: 0,
      powerThrottle: 5,
      busiestCore: 92,
      backgroundCpu: 4,
    })
  })

  it.each([
    ['', /empty/i],
    ['fps\n', /no.*(data|measurement)/i],
    ['0.1% Min FPS,1% Min FPS,Average FPS\n30,40,50', /summary/i],
    ['cpu_temp,gpu_load\n40,60', /fps|frame time/i],
    ['fps,FPS\n1,2', /duplicate/i],
    ['fps,frametime_s\n30,0.033', /unit|column/i],
    ['fps,ram_used_mb\n50,1000', /unit|column/i],
    ['fps,elapsed\n50,10\n60,10', /time/i],
    ['fps,elapsed\n50,10\n60,5', /time/i],
    ['fps,elapsed\n50,-10', /time|elapsed/i],
    ['fps,elapsed\n50,', /time|elapsed/i],
    ['fps,elapsed\n50,12.3', /time|elapsed/i],
    ['fps,gpu_load\n50,101', /gpu|range/i],
    ['fps,cpu_load\n50', /column/i],
    ['fps,cpu_load\n,80', /fps|missing/i],
    ['fps,frametime\n50,0', /frame/i],
    ['fps\n-4', /fps/i],
    ['fps\n60fps', /fps/i],
    ['fps\n=SUM(1)', /fps/i],
    ['fps\n1e400', /fps/i],
    ['fps\n1e-999', /fps/i],
    ['fps\n"5"0"', /csv|quote/i],
    ['fps,frametime\n50,5', /disagree|inconsistent/i],
    ['v1\n0.7.2\n---SYSTEM INFO---\nmalformed\nstuff\n---FRAME METRICS---\nfps\n50', /heading/i],
    ['fps\n"50', /csv|quote/i],
    ['fps\n5\u0000', /text|encoding/i],
    ['fps\n' + '5'.repeat(9000), /long|large/i],
  ] as const)('rejects invalid input %#', (csv, reason) => {
    expect(() => analyze(csv, 60)).toThrow(reason)
  })

  it('bounds the UTF-8 file size in bytes', () => {
    expect(() => analyze('界'.repeat(6_000_000), 60)).toThrow(/16 MiB/)
  })

  it('bounds the total number of physical lines before allocating rows', () => {
    expect(() => analyze('fps\n' + '\n'.repeat(400000) + '50', 60)).toThrow(/line/i)
  })

  it('rejects an additional measurement beyond the 300,000-row limit', () => {
    expect(() => analyze('fps\n' + '50\n'.repeat(300001), 60)).toThrow(/300,000/)
  })

  it('supports a sampled frametime column without claiming a continuous recording', () => {
    const r = analyze('frametime_ms\n10\n20', null)
    expect(r.kind).toBe('samples')
    expect(r.metrics).toEqual({ avg: 75, median: 75, min: 50, max: 100 })
  })

  it('rejects invalid settings instead of making all frames look late', () => {
    expect(() => analyze('fps\n30', -1)).toThrow(/target/i)
    expect(() => analyze('fps\n30', null, NaN)).toThrow(/threshold/i)
  })
})

describe('per-frame measurements', () => {
  it('uses actual time for throughput and instantaneous FPS for the distribution', () => {
    const { metrics, series } = analyze('Frame Time (ms)\n10\n20', 60, 50, true)
    expect(metrics.avg).toBeCloseTo(66.66667)
    expect(metrics).toMatchObject({
      meanMs: 15,
      medianMs: 15,
      variation: 5,
      median: 75,
      min: 50,
      max: 100,
      spikes: 0,
      overBudget: 50,
      duration: 0.03,
    })
    expect(series).toEqual([
      { x: 0.01, ms: 10, fps: 100 },
      { x: 0.03, ms: 20, fps: 50 },
    ])
    for (const key of ['p95', 'p99', 'low1', 'low01']) expect(metrics[key]).toBeUndefined()
  })

  it('uses nearest ranks and measures the slowest fraction by total time', () => {
    const csv = 'frametime\n' + Array.from({ length: 1000 }, (_, i) => i + 1).join('\n')
    const { metrics } = analyze(csv, null, 50, true)
    expect(metrics).toMatchObject({ p95: 950, p99: 990, low01: 1 })
    expect(metrics.low1).toBeCloseTo(1.00452034, 6)
    expect(metrics.overBudget).toBeUndefined()
  })

  it.each([
    [19, []],
    [20, ['p95']],
    [99, ['p95']],
    [100, ['p95', 'p99', 'low1']],
    [999, ['p95', 'p99', 'low1']],
  ] as const)('limits estimates at %i frames', (n, present) => {
    const { metrics } = analyze('frametime\n' + '10\n'.repeat(n), null, 50, true)
    expect(['p95', 'p99', 'low1', 'low01'].filter((k) => metrics[k] !== undefined)).toEqual(present)
  })

  it('counts consecutive slow frames as one event and treats equality as on budget', () => {
    const csv = 'frametime\n60\n70\n50\n20\n100'
    const { metrics } = analyze(csv, 50, 50, true)
    expect(metrics.spikes).toBe(2)
    expect(metrics.spikesMin).toBeCloseTo(400)
    expect(metrics.overBudget).toBe(80)
    expect(analyze(csv, 50, 75, true).metrics.spikes).toBe(1)
  })

  it('keeps extreme slow frames and both endpoints when reducing the chart', () => {
    const csv = 'frametime\n' + '10\n'.repeat(5000) + '95\n' + '10\n'.repeat(5000)
    const result = analyze(csv, 60, 50, true)
    expect(result.count).toBe(10001)
    expect(result.series.length).toBeLessThanOrEqual(600)
    expect(result.series[0].x).toBe(0.01)
    expect(result.series.at(-1)?.x).toBeCloseTo(100.095)
    expect(result.series.some((p) => p.ms === 95)).toBe(true)
    expect(result.metrics.spikes).toBe(1)
  })
})

it('exercises all demo scenarios through the same parser and exposes explanations', () => {
  const results = demos.map((d) => analyze(d.csv, 60, 50, true))
  for (const result of results) {
    expect(result.kind).toBe('frames')
    expect(result.count).toBeGreaterThan(1000)
    for (const key of Object.keys(result.metrics)) {
      expect(metricInfo[key]?.[2]).toBeTruthy()
      expect(Number.isFinite(result.metrics[key])).toBe(true)
    }
  }
  const [improved, original, stable, memory, spikes, regression, uncertain] = results.map((r) => r.metrics)
  expect(improved.avg!).toBeGreaterThan(original.avg!)
  expect(original.gpu!).toBeGreaterThan(95)
  expect(stable.variation!).toBeLessThan(1)
  expect(memory.available!).toBeLessThan(1)
  expect(memory.pressure!).toBeGreaterThan(10)
  expect(spikes.spikes!).toBeGreaterThan(10)
  expect(regression.avg!).toBeLessThan(original.avg!)
  expect(Math.abs(uncertain.avg! - original.avg!)).toBeLessThan(1)
})
