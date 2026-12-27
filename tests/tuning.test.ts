import { expect, it } from 'vitest'
import { diagnose, goals } from '../src/diagnostics'
import { analyze } from '../src/engine'
import { compare, report, type Run } from '../src/core'
import { settingsPlan, testedValue } from '../src/tuning'

function heat(game = 'Need for Speed Heat', fps = 54.74, goal = goals[0], tested = ''): Run {
  const analysis = analyze(
    'fps,gpu_load\n' +
      Array(40)
        .fill(fps + ',79.79')
        .join('\n'),
    60,
  )
  return {
    game,
    goal,
    analysis,
    id: String(fps),
    date: '2026-12-27',
    demo: false,
    spike: 50,
    meta: { quality: 'low', tested },
    target: 60,
    done: [],
    findings: diagnose(analysis, goal, 60, game, ''),
  }
}

it('suggests an explicit Heat experiment without guessing the current scale from Low', () => {
  const r = heat()
  expect(testedValue(r)).toBeUndefined()
  const plan = settingsPlan(r)
  expect(plan.setting).toBe('Resolution Scale')
  expect(plan.value).toContain('90%')
  expect(plan.detail).toMatch(/100%/)
  expect(plan.detail).toMatch(/same car/)
  expect(plan.detail).toMatch(/3%/)
  r.meta.tested = '90%'
  expect(settingsPlan(r).value).toBe('80%')
  r.meta.tested = '70%'
  expect(settingsPlan(r).value).not.toContain('90%')
  expect(report(r, 'html')).not.toContain('Test a lower Resolution Scale')
  expect(report(r, 'html')).toContain('Keep the current Resolution Scale')
})

it('uses only named controls for matching games and respects recorded quality', () => {
  expect(settingsPlan(heat('NFS Heat')).setting).toBe('Resolution Scale')
  expect(settingsPlan(heat('RDR2', 50, goals[0], 'High'))).toMatchObject({
    setting: 'Reflection Quality',
    value: 'Medium',
  })
  expect(settingsPlan(heat('Cyberpunk2077', 50, goals[0], 'Medium'))).toMatchObject({
    setting: 'Volumetric Fog Resolution',
    value: 'Low',
  })
  expect(settingsPlan(heat('Unknown')).setting).toBe('Rendering resolution')
})

it('keeps quality when already on target and protects short runs and other goals', () => {
  expect(settingsPlan(heat('NFS Heat', 65)).value).toContain('Keep')
  const short = heat()
  short.analysis.count = 2
  expect(settingsPlan(short).value).toContain('Keep')
  expect(settingsPlan(heat('NFS Heat', 55, goals[3])).setting).toBe('Frame limit')
  expect(settingsPlan(heat('NFS Heat', 55, goals[1])).setting).not.toBe('Resolution Scale')
})

it('keeps system limits and CPU contention ahead of a resolution test', () => {
  const r = heat()
  Object.assign(r.analysis.metrics, { gpu: 55, busiestCore: 94 })
  expect(settingsPlan(r).setting).toContain('View distance')
  r.analysis.metrics.pressure = 7
  expect(settingsPlan(r).value).toContain('Keep')
  r.analysis.metrics = { avg: 54.74 }
  expect(settingsPlan(r).value).toBe('90%')
  r.target = null
  expect(settingsPlan(r).value).toContain('Keep')
})

it('respects a detected cap and stops before repeatedly lowering quality', () => {
  const r = heat()
  r.analysis = analyze(
    'elapsed_s,fps,gpu_load\n' + Array.from({ length: 30 }, (_, i) => i + ',30,50').join('\n'),
    60,
  )
  r.findings = diagnose(r.analysis, r.goal, r.target, r.game, '')
  expect(settingsPlan(r)).toMatchObject({ setting: 'Frame limit', value: '60 FPS' })
  expect(settingsPlan(heat('Cyberpunk 2077', 54, goals[0], 'Low')).value).toContain('Keep')
  expect(settingsPlan(heat('NFS Heat', 54, goals[0], '75%')).value).toContain('Keep')
})

it('exports the plan, excludes arbitrary private labels and separates different repeat settings', () => {
  const r = heat()
  r.meta.tested = 'private secret'
  expect(testedValue(r)).toBeUndefined()
  for (const type of ['html', 'json', 'csv'] as const) {
    expect(report(r, type)).toContain('90%')
    expect(report(r, type)).not.toContain('private secret')
  }
  r.meta.tested = '100%'
  const next = heat('Need for Speed Heat', 56, goals[0], '90%')
  expect(compare([r], [next]).warnings).toContain('Tested setting')
  expect(compare([r, next], [heat('Need for Speed Heat', 61)]).before).toBeUndefined()
})
