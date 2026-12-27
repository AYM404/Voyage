// Run with node --experimental-strip-types scripts/import-benchmark.mjs
import { analyze } from '../src/engine.ts'
import assert from 'node:assert/strict'

const csv =
  'frametime,cpu_load,gpu_load,cpu_temp,gpu_temp\n' +
  Array.from({ length: 300000 }, (_, i) => (((i * 17) % 4000) / 100 + 8).toFixed(2) + ',30,90,50,60').join('\n')
const timings = []
for (let i = 0; i < 6; i++) {
  const start = performance.now()
  const result = analyze(csv, 60, 50, true)
  const elapsed = performance.now() - start
  assert.equal(result.count, 300000)
  assert.equal(result.series.length, 600)
  assert(Math.abs(result.metrics.avg - 1000 / 27.995) < 1e-8)
  assert(Math.abs(result.metrics.low01 - 1000 / 47.975) < 1e-8)
  if (i) timings.push(Math.round(elapsed))
}
console.log('300,000 synthetic frames, one warm-up excluded, milliseconds', timings)
console.log('Median (ms)', timings.sort((a, b) => a - b)[2])
