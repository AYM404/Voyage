import { analyzeRecording } from './engine'
import { demos } from './demo'
import { diagnose } from './diagnostics'
import type { Run } from './core'

self.onmessage = async ({
  data: { files, base, perFrame },
}: {
  data: { files: File[]; base: Run; perFrame: boolean }
}) => {
  let context = ''
  try {
    const runs: Run[] = []
    const inputs = base.demo ? demos.map((d) => new File([d.csv], 'demo.csv')) : files
    for (const [i, file] of inputs.entries()) {
      if (!base.demo && inputs.length > 1) context = 'File ' + (i + 1) + ' of ' + inputs.length + ' · '
      const source = await file.arrayBuffer()
      const csv = new TextDecoder('utf-8', { fatal: true }).decode(source)
      const { analysis, meta } = analyzeRecording(csv, base.target, base.spike, perFrame, base.meta)
      const game = base.demo ? demos[i].game : base.game
      const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', source))).join('-')
      const findings = diagnose(analysis, base.goal, base.target, game, meta.hardware || '')
      runs.push({
        ...base,
        id: crypto.randomUUID(),
        game,
        meta,
        digest,
        analysis,
        findings,
        ...(base.demo ? { meta: { quality: demos[i].name }, date: 'Synthetic' } : {}),
      })
    }
    self.postMessage({ runs })
  } catch (e) {
    self.postMessage({ error: context + (e instanceof Error ? e.message : 'Could not read this recording.') })
  }
}
