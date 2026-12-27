// Demo data — not measured on your computer.
// Each scenario follows the same 60-second route. Sensor refresh is slower
// than frame delivery, as in a real benchmark log.
const scenarios = [
  { name: 'Improved', baseMs: 13.5, gpu: 84, jitter: 0.7, hitches: 0 },
  { name: 'GPU-limited original', baseMs: 22.8, gpu: 98, jitter: 1, hitches: 4 },
  { name: 'Stable', baseMs: 16.66, gpu: 62, jitter: 0.025, hitches: 0 },
  { name: 'Memory pressure', baseMs: 19, gpu: 75, jitter: 1.1, hitches: 7 },
  { name: 'Severe frame-time spikes', baseMs: 14.6, gpu: 81, jitter: 0.7, hitches: 21 },
  { name: 'Performance regression', baseMs: 29, gpu: 98, jitter: 1.3, hitches: 9 },
  { name: 'Inconclusive', baseMs: 22.9, gpu: 98, jitter: 1, hitches: 4 },
]

function recording({ baseMs, gpu, jitter, hitches, name }: (typeof scenarios)[number]) {
  let seed = 71294
  function noise() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 2147483648 - 1
  }
  const memory = name === 'Memory pressure'
  const rows = [
    'frametime,cpu_load,gpu_load,cpu_temp,gpu_temp,gpu_power,ram_used,gpu_vram_used,swap_used' +
      (memory ? ',memory_psi_some_pct,ram_available_gib' : ''),
  ]
  const pauses = Array.from({ length: hitches }, (_, i) => ((i + 0.5 + noise() * 0.35) * 60) / hitches)
  let sensors = ''
  let refresh = 0
  let drift = 0
  for (let t = 0; t < 60;) {
    const scene = 1.35 * Math.sin(0.35 * t) - 0.7 * Math.sin(1.37 * t) + 0.52 * Math.sin(2.48 * t)
    const turn = [12, 26, 39, 55].reduce((d, at) => d + 4 * Math.exp(-((t - at) ** 2) / 1.8), 0)
    drift = drift * 0.96 + noise() * 0.16
    let ms = baseMs + jitter * (scene + turn + drift + noise() * 0.56)
    if (t >= pauses[0]) {
      pauses.shift()
      ms += (hitches > 10 ? 110 : 55) + 18 * noise()
    }
    if (t >= refresh) {
      refresh += 0.5
      const busy = Math.min(100, gpu + noise() * 2 + scene)
      const readings = [
        38 + 3 * scene + noise() * 6,
        busy,
        54 + t / 8 + noise(),
        34 + 0.36 * busy + t / 7 + noise(),
        0.92 * busy + 4 * noise(),
        (memory ? 30.8 : 12.4) + t / 130,
        4.8 + t / 160,
        memory ? 3.5 + t / 54 : 0,
      ]
      if (memory) readings.push(14 + noise() * 3, 0.6 + noise() * 0.25)
      sensors = readings.map((v) => v.toFixed(2)).join(',')
    }
    rows.push(ms.toFixed(4) + ',' + sensors)
    t += ms / 1000
  }
  return rows.join('\n')
}

export const demos = scenarios.map((scenario) => ({
  name: scenario.name,
  game: 'Aster Rally',
  get csv() {
    return recording(scenario)
  },
}))
