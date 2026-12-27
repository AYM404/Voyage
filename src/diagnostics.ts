import { enoughEvidence, type Analysis } from './engine'

export const goals: string[] = [
  'Increase FPS',
  'Reduce stuttering',
  'Maintain a stable frame rate',
  'Improve battery efficiency',
  'Reduce overheating',
  'Balance graphics and performance',
  "Understand my computer's performance",
]

export type Finding = {
  issue: string
  explanation: string
  evidence: string
  confidence: string
  action: string
  how: string
  tradeoff: string
  undo: string
  verify: string
}

type Profile = {
  name: string
  aliases: string[]
  experiment: { setting: string; tradeoff: string; validation: string }
}

const profiles = Object.values(
  import.meta.glob<Profile>('../profiles/*.json', {
    eager: true,
    import: 'default',
  }),
)

function gameKey(name: string) {
  return name.replace(/[™®]/g, '').trim().toLowerCase().replace(/\s+/g, ' ')
}

export function graphicsExperiment(game: string) {
  const key = gameKey(game)
  return (
    profiles.find((p) => [p.name, ...p.aliases].some((n) => gameKey(n) === key))?.experiment ?? {
      setting: 'rendering resolution',
      tradeoff: 'Edges and small details may look less sharp.',
      validation: 'Repeat the same scene, keeping the game version and runtime unchanged.',
    }
  )
}

const fmt = (n: number) => (n > 0 && n < 0.01 ? 'under 0.01' : String(Number(n.toFixed(2))))
const measured = 'Confirmed measurement'
const insufficient = 'Insufficient information'
const possible = 'Possible'

function collect(issue: string, explanation: string, evidence: string, how: string): Finding {
  return {
    issue,
    explanation,
    evidence,
    confidence: insufficient,
    action: 'Record another run',
    how,
    tradeoff: 'Extra logging takes time and disk space. Image quality stays the same.',
    undo: 'Stop logging and return to your usual recording settings.',
    verify: 'Check the new log for the missing readings before comparing the same scene.',
  }
}

function pacing(m: Analysis['metrics']): Finding | undefined {
  const { spikes, p95, medianMs } = m
  if (spikes !== undefined && spikes > 0) {
    return {
      issue: 'Frame-time spikes',
      explanation:
        'Sudden delays can feel like a pause even when average FPS looks good. Their cause is unknown.',
      evidence: `${spikes} spike${spikes === 1 ? '' : 's'} met the selected detection rule.`,
      confidence: measured,
      action: 'Check whether the pauses repeat',
      how: 'Replay the same route twice without changing settings. Note where you feel each pause.',
      tradeoff: 'The second pass may benefit from data already loaded. Image quality stays the same.',
      undo: 'No settings changed. Return to your usual route.',
      verify: 'Compare spikes over equal recording times and check whether they recur at the same points.',
    }
  }
  if (p95 !== undefined && medianMs !== undefined && p95 >= medianMs * 1.5) {
    return {
      issue: 'Uneven frame delivery',
      explanation:
        'Some frames took much longer than usual. A steady limit may give slower frames more room.',
      evidence: `Typical frame time was ${fmt(medianMs)} ms. The slowest 5% started around ${fmt(p95)} ms.`,
      confidence: measured,
      action: 'Try a steadier frame rate',
      how: 'Note the game’s current FPS limit. If available, try the closest cap just below your average FPS.',
      tradeoff: 'Image detail stays the same. Peak FPS falls and controls may feel slower.',
      undo: 'Restore the previous FPS limit.',
      verify:
        'Repeat the route. Check for a smaller gap between typical and slow frame times at an acceptable FPS.',
    }
  }
}

function limit(thermal: boolean, value: number): Finding {
  const name = thermal ? 'Thermal' : 'Power'
  return {
    issue: `${name} limit reported`,
    explanation: 'The log reports a hardware limit. Its effect on the game is uncertain.',
    evidence: `${name} throttling readings averaged ${fmt(value)}%.`,
    confidence: measured,
    action: thermal ? 'Compare a cool start with a later run' : 'Compare power conditions',
    how: thermal
      ? 'Let the computer cool at idle. Record the same route after starting and again after normal play.'
      : 'Note whether the machine was plugged in. Repeat under the same conditions before comparing another usual power source, if available.',
    tradeoff: 'Repeating takes time. Scene changes can affect the result. Image quality stays the same.',
    undo: 'Return to your normal routine. Leave hardware limits unchanged.',
    verify: 'Compare the reported limit and FPS across repeated runs. Changes together are only a clue.',
  }
}

function efficiency(m: Analysis['metrics'], avg: number, target: number | null, heat: boolean): Finding {
  const temperatures = [m.cpuTemp, m.gpuTemp].flatMap((temp, i) =>
    temp === undefined ? [] : [`${i ? 'GPU' : 'CPU'} ${fmt(temp)} °C`],
  )
  const readings = heat
    ? temperatures.join(', ')
    : m.power !== undefined && m.power > 0
      ? `GPU ${fmt(m.power)} W`
      : ''
  if (!readings) {
    return collect(
      heat ? 'Temperature readings needed' : 'Power readings needed',
      'FPS alone cannot tell us how much heat or power the system produced.',
      `Average FPS was ${fmt(avg)}. No usable ${heat ? 'temperature' : 'graphics power'} readings.`,
      `Record the same scene with ${heat ? 'CPU or GPU temperature' : 'GPU power'} logging if supported.`,
    )
  }
  const cap = target && avg > target ? `${target} FPS` : 'a limit just below your average FPS'
  return {
    issue: heat ? 'Temperature baseline' : 'Graphics power baseline',
    explanation: heat
      ? 'Fewer frames may reduce heat. Temperature alone cannot show whether the computer slowed down.'
      : 'Rendering fewer frames may save energy. Graphics power measures only part of battery use.',
    evidence: `Averages were ${readings} and ${fmt(avg)} FPS.`,
    confidence: measured,
    action: 'Try a lower FPS limit',
    how: `Note the current limit in the game. If supported, try ${cap}.`,
    tradeoff: 'Image detail stays the same. Motion may feel slower and you may miss your FPS goal.',
    undo: 'Restore the previous limit or turn it off if it was off before.',
    verify: heat
      ? 'Use equal warm-up times. Compare the same temperature sensor and FPS over the same route.'
      : 'Compare GPU watts and FPS over equal runs. Check battery drain separately with brightness unchanged.',
  }
}

function memory(m: Analysis['metrics']): Finding | undefined {
  const { pressure, available, swap } = m
  const stalled = pressure !== undefined && pressure >= 5
  const low = available !== undefined && available < 1
  const highSwap = swap !== undefined && swap >= 2
  if (!stalled && !(low && highSwap)) return
  const evidence = [
    pressure !== undefined && `Memory stall readings averaged ${fmt(pressure)}%`,
    available !== undefined && `${fmt(available)} GiB available RAM`,
    swap !== undefined && `${fmt(swap)} GiB swap in use`,
  ]
    .filter(Boolean)
    .join(', ')
  return {
    issue: highSwap ? 'Memory pressure and swap use' : 'Memory pressure',
    explanation: stalled
      ? 'Some tasks waited for memory. This could interrupt the game, though the log does not identify the waiting tasks.'
      : 'Little memory was available. Swap holds data outside regular RAM, but its size alone cannot tell us how often it was accessed.',
    evidence,
    confidence: stalled ? 'Strong evidence' : possible,
    action: 'Free up memory for one run',
    how: 'Save your work. Use the system monitor to find one large optional app, then close it normally.',
    tradeoff: 'That app will be unavailable during the test. Image detail stays the same.',
    undo: 'Reopen the app and restore your work.',
    verify: 'Compare memory readings and FPS on the same route. Check whether pauses persist.',
  }
}

function workload(
  m: Analysis['metrics'],
  summary: string,
  game: string,
  hardware: string,
): Finding | undefined {
  const { gpu, busiestCore, min, max, avg, duration } = m
  const slowBusy = m.slowBusy !== undefined && m.slowBusy >= 70 && m.slowGpu !== undefined
  if (slowBusy || (gpu !== undefined && gpu >= 95 && m.slowGpu === undefined)) {
    const { setting, tradeoff, validation } = graphicsExperiment(game)
    const shared = /\b(igpu|integrated graphics|integrated gpu)\b/i.test(hardware)
      ? ' Integrated graphics can share system memory with other apps.'
      : ''
    return {
      issue: 'Graphics work may be limiting FPS',
      explanation: 'Your graphics chip was busy. Reducing what it draws could help test its role.' + shared,
      evidence: slowBusy
        ? `Below target, GPU use averaged ${fmt(m.slowGpu!)}%. It reached 95% or more in ${fmt(m.slowBusy!)}% of matched samples. ${summary}`
        : `Graphics use averaged ${fmt(gpu!)}%. ${summary}`,
      confidence: possible,
      action: `Try lowering ${setting}`,
      how: `In the game’s graphics menu, note the current ${setting}. If available, lower it one step and leave other options alone.`,
      tradeoff,
      undo: `Restore the original ${setting} value.`,
      verify: `${validation} Compare average FPS. If the change is under 3%, restore the setting and check for a frame limit before lowering quality further.`,
    }
  }
  if (gpu === undefined || gpu > 75) return
  if (busiestCore !== undefined && busiestCore >= 90) {
    return {
      issue: 'The CPU may be holding back frames',
      explanation:
        'At least one CPU core was often busy while graphics use was lower. Another app could also explain this.',
      evidence: `Busiest core averaged ${fmt(busiestCore)}% and graphics use averaged ${fmt(gpu)}%. ${summary}`,
      confidence: possible,
      action: 'Test a lower view distance',
      how: 'If the game offers view distance, note its value and lower it one step to reduce the number of distant objects.',
      tradeoff: 'Distant details may appear later. The change can also affect graphics work.',
      undo: 'Restore the original view distance.',
      verify:
        'Repeat the same route. Compare FPS and busiest-core use. A change alone cannot isolate the cause.',
    }
  }
  if (
    avg &&
    min !== undefined &&
    max !== undefined &&
    duration !== undefined &&
    duration >= 10 &&
    max - min <= avg * 0.02 &&
    [30, 40, 45, 60, 75, 90, 120, 144].some((rate) => Math.abs(rate - avg) <= rate * 0.01)
  ) {
    return {
      issue: 'A frame cap or sync setting may be active',
      explanation:
        'FPS stayed close to a common limit with room left on the graphics chip. The log cannot show which settings were active.',
      evidence: `FPS ranged from ${fmt(min)} to ${fmt(max)}. Graphics use averaged ${fmt(gpu)}%. ${summary}`,
      confidence: possible,
      action: 'Check the game’s frame limit',
      how: 'Note the FPS limit and vertical sync setting. If the limit matches your result, try raising only that limit to your target.',
      tradeoff: 'Image detail stays the same. Higher FPS can use more power.',
      undo: 'Restore your original limit.',
      verify: 'Repeat the scene. See whether FPS follows the new limit or stays at the old value.',
    }
  }
}

function background(cpu: number): Finding {
  return {
    issue: 'Background apps may be competing for CPU time',
    explanation: 'Other programs were using a share of the processor that the game might need.',
    evidence: `Background CPU use averaged ${fmt(cpu)}%.`,
    confidence: possible,
    action: 'Pause one optional background task',
    how: 'Use your system monitor to find a busy app you recognize. Pause it in the app itself and leave system services running.',
    tradeoff: 'The task will finish later. Game image quality stays the same.',
    undo: 'Resume the task in the same app.',
    verify: 'Repeat the route and compare background CPU use, FPS and any pauses.',
  }
}

export function diagnose(
  analysis: Analysis,
  goal: string,
  target: number | null,
  game: string,
  hardware: string,
): Finding[] {
  const { kind, count, metrics: m } = analysis
  const { avg, duration, thermalThrottle, powerThrottle, backgroundCpu } = m
  const frames = kind === 'frames'
  const records = `${count} ${kind}${duration === undefined ? '' : ` in ${fmt(duration)} s`}.`
  if (!avg || !enoughEvidence(analysis)) {
    return [
      collect(
        'More data needed',
        'A short or incomplete recording can give a misleading picture.',
        records,
        'Record at least 30 seconds of gameplay with FPS or frame times. Leave menus and loading screens out.',
      ),
    ]
  }
  const smooth = goal === goals[1] || goal === goals[2]
  if (smooth && !frames) {
    return [
      collect(
        'Frame times needed',
        'Periodic FPS samples can miss brief pauses.',
        records,
        'Record every frame with its timing, then import that recording as per-frame data.',
      ),
    ]
  }

  const limits: Finding[] = []
  if (thermalThrottle && thermalThrottle > 0) limits.push(limit(true, thermalThrottle))
  if (powerThrottle && powerThrottle > 0) limits.push(limit(false, powerThrottle))
  if (goal === goals[3] || goal === goals[4]) {
    const heat = goal === goals[4]
    if (!heat) limits.reverse()
    const baseline = efficiency(m, avg, target, heat)
    return baseline.confidence === insufficient ? [baseline, ...limits] : [...limits, baseline]
  }

  const summary = `Average FPS was ${fmt(avg)}${target ? ` against a target of ${target}` : ''}.`
  const shortfall = target !== null && avg < target * 0.97
  const timing = frames ? pacing(m) : undefined
  const speed = shortfall ? workload(m, summary, game, hardware) : undefined
  const contention =
    (shortfall || timing) && backgroundCpu !== undefined && backgroundCpu >= 20
      ? background(backgroundCpu)
      : undefined
  const paceFirst = smooth || goal === goals[5] || goal === goals[6]
  const findings = [
    ...(paceFirst ? [timing] : []),
    ...limits,
    memory(m),
    speed,
    contention,
    ...(!paceFirst ? [timing] : []),
  ]
    .filter((finding): finding is Finding => !!finding)
    .slice(0, 3)
  if (findings.length) return findings
  if (target !== null || goal === goals[6] || smooth) {
    if (shortfall) {
      const { setting, tradeoff, validation } = graphicsExperiment(game)
      const load =
        m.slowGpu !== undefined
          ? ` GPU use averaged ${fmt(m.slowGpu)}% in matched samples below target.`
          : m.gpu !== undefined
            ? ` Overall GPU use averaged ${fmt(m.gpu)}%.`
            : ''
      return [
        {
          issue: 'Test whether graphics settings matter',
          confidence: measured,
          explanation:
            'Your average was below target. The readings do not isolate a cause. Try one change before reducing other settings.',
          evidence:
            summary +
            load +
            ` Reaching ${target} FPS would take a ${fmt(100 * (target / avg - 1))}% increase from this average.`,
          action: `Test a lower ${setting}`,
          how: `Check for a frame limit below your goal first. If uncapped, note the current ${setting} and lower it one step if available. Keep the preset unchanged. Record 60 seconds without menus or loading screens. ${validation}`,
          tradeoff,
          undo: `Restore the original ${setting}.`,
          verify:
            'Compare three runs per setting. Under 3% change in average FPS? Restore the setting and check for busy background apps instead. A repeatable increase suggests graphics work matters. Compare the share below target when available.',
        },
      ]
    }
    return [
      {
        issue:
          target === null
            ? 'Your frame rate baseline'
            : avg >= target
              ? 'Average FPS met your target'
              : 'Average FPS was close to your target',
        explanation: 'This recording gives you a starting point. Averages can still hide brief drops.',
        evidence:
          summary +
          (frames && m.overBudget !== undefined
            ? ` ${fmt(m.overBudget)}% of frames missed the target time.`
            : ''),
        confidence: measured,
        action: 'Keep a baseline for comparison',
        how: 'Record the same scene twice more without changing your settings.',
        tradeoff: 'Image quality stays the same. Repeated recordings take time.',
        undo: 'No setting changes are needed.',
        verify: 'Compare average FPS across runs to see how much results vary.',
      },
    ]
  }
  return [
    collect(
      'Choose a target for comparison',
      'An FPS goal helps put this average in context.',
      summary,
      'Choose an FPS target, then record the same route with CPU and graphics use if available.',
    ),
  ]
}
