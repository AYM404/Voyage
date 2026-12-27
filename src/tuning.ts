import type { Run } from './core'
import { goals, graphicsExperiment } from './diagnostics'
import { enoughEvidence } from './engine'

const levels = ['Low', 'Medium', 'High', 'Ultra']
const scales = Array.from({ length: 31 }, (_, i) => 50 + i * 5 + '%')

export function settingOptions(game: string) {
  const { setting } = graphicsExperiment(game)
  if (setting === 'rendering resolution') return
  return { setting, values: setting === 'Resolution Scale' ? scales : levels }
}

export function testedValue(run: Run) {
  const value = run.meta.tested
  return settingOptions(run.game)?.values.includes(value) ? value : undefined
}

type Plan = { setting: string; value: string; detail: string; alternative?: string }

// Keep saved observations intact while adapting their test instructions to the recorded value.
export function plannedFindings(run: Run, plan: Plan) {
  const option = settingOptions(run.game)
  return run.findings.map((f) => {
    if (!option || !f.action.includes(option.setting)) return f
    return {
      ...f,
      action:
        plan.setting === option.setting
          ? 'Test ' + plan.setting + ' · ' + plan.value
          : 'Keep the current ' + option.setting,
      how: plan.detail,
      undo: 'Restore the value used for this recording after the test.',
      verify:
        plan.alternative ??
        'Compare average FPS and picture quality across the same route before keeping any change.',
    }
  })
}
export function settingsPlan(run: Run): Plan {
  const { analysis, game, goal, target } = run
  const m = analysis.metrics
  const avg = m.avg
  const keep = (detail: string) => ({ setting: 'Graphics settings', value: 'Keep current values', detail })
  if (!avg || !enoughEvidence(analysis))
    return keep(
      'Record at least 30 seconds of gameplay before choosing a setting. Skip menus and loading screens.',
    )
  if (goal === goals[3] || goal === goals[4] || goal === goals[1] || goal === goals[2]) {
    const efficiency = goal === goals[3] || goal === goals[4]
    if (!efficiency && analysis.kind !== 'frames')
      return keep(
        'Use a frame-by-frame recording to check pacing before trading peak FPS for smoother delivery.',
      )
    if (
      !efficiency &&
      !m.spikes &&
      !(m.p95 && m.medianMs && m.p95 >= 1.5 * m.medianMs) &&
      (!target || avg >= target)
    )
      return keep('No clear pacing issue appeared. Repeat the same route before changing the frame limit.')
    const cap = Math.min(target ?? Infinity, Math.floor((avg - 0.01) / 5) * 5)
    if (cap < 20)
      return keep('A lower frame limit could make motion too slow. Check the scene and FPS readings first.')
    return {
      setting: 'Frame limit',
      value: cap + ' FPS',
      detail:
        'If available, test this cap only if your current limit is higher or off. Peak FPS will fall. ' +
        (efficiency
          ? 'Compare temperature or power at equal play times. FPS alone cannot verify savings.'
          : 'Compare slow frames and spikes on the same route.') +
        ' Restore the old cap if controls feel worse.',
    }
  }
  if (!target) return keep('Choose a target FPS when importing to get a performance setting.')
  if (avg >= target * 0.97)
    return keep(
      'Your average is close to or above target. Check repeat runs before giving up picture quality.',
    )
  if (
    m.thermalThrottle ||
    m.powerThrottle ||
    (m.pressure ?? 0) >= 5 ||
    ((m.available ?? Infinity) < 1 && (m.swap ?? 0) >= 2) ||
    (m.backgroundCpu ?? 0) >= 20
  )
    return keep(
      'Check the reported system limits or background activity below first. Repeat with the same graphics settings.',
    )
  if ((m.gpu ?? Infinity) <= 75 && (m.busiestCore ?? 0) >= 90 && (m.slowBusy ?? 0) < 70)
    return {
      setting: 'View distance, if available',
      value: 'One step lower',
      detail:
        'A logical CPU was often busy. Distant objects may appear later. Repeat the route and restore the original value if FPS barely changes.',
    }
  if (run.findings.some((f) => f.issue === 'A frame cap or sync setting may be active'))
    return {
      setting: 'Frame limit',
      value: target + ' FPS',
      detail:
        'Check for a lower limit first. Raise only that cap if supported. Restore it if temperatures or power rise too much.',
    }
  const { setting, validation, tradeoff } = graphicsExperiment(game)
  const current = testedValue(run)
  let value = 'One step lower'
  let instruction = 'Keep the same aspect ratio.'
  if (setting === 'Resolution Scale') {
    const base = current ? parseInt(current) : 100
    if (base <= 75)
      return keep(
        'Resolution Scale is already low. Check for a frame cap and run the hardware check on Linux before sacrificing more detail.',
      )
    value = Math.max(75, base - 10) + '%'
    instruction = current
      ? 'Change only the scale.'
      : 'If currently at 100%, try this value. Otherwise record your actual scale first.'
    instruction +=
      ' If that value is unavailable, choose the closest step below your original. Leave the preset unchanged.'
  } else if (settingOptions(game)) {
    if (current === 'Low')
      return keep(setting + ' is already Low. Check for a frame cap before reducing other settings.')
    value = current ? levels[levels.indexOf(current) - 1] : 'Medium'
    instruction = current
      ? 'Try the next lower level if available.'
      : 'Try Medium only from High. For other starting values, record the actual level first.'
  }
  return {
    setting: setting === 'rendering resolution' ? 'Rendering resolution' : setting,
    value,
    ...(setting === 'Resolution Scale'
      ? {
          alternative:
            'If FPS barely changes, restore the scale. Check for a frame limit below your goal. For a separate test, try Shadow Quality on Low only if it was higher.',
        }
      : {}),
    detail: [
      instruction,
      tradeoff,
      validation,
      'Compare three runs per setting. Restore the original if the gain is under 3% or the picture looks worse.',
    ].join(' '),
  }
}
