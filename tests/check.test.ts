import { expect, it } from 'vitest'
import { summarizeCheck } from '../src/check'

it('keeps card identities separate and ignores unavailable or infrequent readings', () => {
  const result = summarizeCheck(
    Array.from({ length: 15 }, (_, i) => ({
      'GPU usage (card 0)': i < 11 ? '100%' : 'Unavailable',
      'GPU usage (card 1)': '38%',
      'Memory pressure': '6.00%',
      'Busiest logical CPU': '97.0%',
      'Graphics thermal counter': '120 ticks',
    })),
  )
  expect(result.values['GPU usage (card 0)']).toContain('Only 11/15')
  expect(result.values['GPU usage (card 1)']).toContain('38% peak')
  expect(result.tips.join(' ')).toMatch(/memory/)
  expect(result.tips.join(' ')).toMatch(/logical CPU/)
  expect(result.tips.join(' ')).not.toMatch(/resolution|thermal/)
})
