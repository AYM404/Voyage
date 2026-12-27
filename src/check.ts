export type Snapshot = Record<string, string>

export function summarizeCheck(rows: Snapshot[]) {
  const values: Snapshot = {}
  const tips: string[] = []
  const keys = new Set(rows.flatMap((row) => Object.keys(row)))
  let gpu = false
  for (const key of keys) {
    if (!/^(CPU usage|Busiest logical CPU|Memory pressure|GPU usage)( \(card \d+\))?$/.test(key)) continue
    const samples = rows.flatMap((row) => {
      const v = row[key]
      return /^\d+(\.\d+)?%$/.test(v) && parseFloat(v) <= 100 ? [parseFloat(v)] : []
    })
    if (samples.length < rows.length * 0.8 || samples.length < 10) {
      values[key] = `Only ${samples.length}/${rows.length} readings`
      continue
    }
    const graphics = key.startsWith('GPU usage')
    const memory = key === 'Memory pressure'
    if (graphics) gpu = true
    const threshold = graphics ? 95 : memory ? 5 : 90
    const high = samples.filter((v) => v >= threshold).length
    values[key] = `${Math.max(...samples)}% peak · ${high}/${samples.length} at or above ${threshold}%`
    if (high < samples.length / 2) continue
    if (graphics)
      tips.push(
        key +
          ' was often high. Test one lower resolution on the same route, then restore it if FPS barely changes.',
      )
    if (memory)
      tips.push('Tasks often waited for memory. Save your work, close one large optional app and repeat.')
    if (key === 'Busiest logical CPU')
      tips.push(
        'At least one logical CPU was often busy. Check the system monitor for other busy apps before reducing graphics quality.',
      )
  }
  if (!gpu)
    tips.push(
      'No reliable GPU load series. On native Linux, check whether the game is running on an awake card that reports usage. CPU and memory readings still stand on their own.',
    )
  if (!tips.length)
    tips.push(
      'No frequent high readings at these thresholds. If FPS is low, check the game’s FPS limit and compare the same scene at one lower resolution.',
    )
  return { values, tips }
}
