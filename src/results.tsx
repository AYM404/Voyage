import { useState } from 'react'
import {
  ChartNoAxesCombined,
  Download,
  Bookmark,
  ArrowLeftRight,
  ArrowRight,
  FileChartColumn,
  Trash2,
  Check,
  SlidersHorizontal,
} from 'lucide-react'
import { Stats, Plot, Info } from './charts'
import { metricInfo } from './engine'
import {
  compare,
  defaultPair,
  fmt,
  signed,
  fields,
  report,
  regression,
  type Run,
  type Format,
  type Comparison,
} from './core'
import { download, type Pair } from './platform'
import { KeyValues } from './setup'
import { settingsPlan, settingOptions, testedValue, plannedFindings } from './tuning'

function Export({ run, c }: { run: Run; c?: Comparison }) {
  const [type, choose] = useState<Format>('html'),
    [msg, set] = useState('')
  return (
    <div className="actions">
      <select aria-label="Report format" value={type} onChange={(e) => choose(e.target.value as Format)}>
        <option value="html">HTML</option>
        <option value="json">JSON</option>
        <option value="csv">CSV</option>
      </select>
      <button
        onClick={async () => {
          try {
            set((await download(report(run, type, c), type)) ? 'Report exported.' : 'Export canceled.')
          } catch (e) {
            set(String(e))
          }
        }}
      >
        <Download />
        Export report
      </button>
      {msg && <small role="status">{msg}</small>}
    </div>
  )
}
export function Timeline({ run }: { run: Run }) {
  const [ms, set] = useState(false)
  return (
    <section>
      <div className="bar">
        <h2>
          <ChartNoAxesCombined />
          {ms ? 'Frame time · ms' : 'Frame rate · FPS'}
        </h2>
        {run.analysis.kind === 'frames' && (
          <div className="switch">
            {[false, true].map((v) => (
              <button key={String(v)} aria-pressed={ms === v} onClick={() => set(v)}>
                {v ? 'Frame time' : 'FPS'}
              </button>
            ))}
          </div>
        )}
      </div>
      <Plot run={run} ms={ms} />
    </section>
  )
}
export function Result({
  run,
  update,
  compareRun,
  units,
}: {
  run: Run
  update: (r: Run) => void
  compareRun: () => void
  units: string
}) {
  const { metrics: m, limitations, count, kind } = run.analysis
  const gap = run.target && m.avg !== undefined ? m.avg - run.target : null
  const plan = settingsPlan(run)
  const options = settingOptions(run.game)
  return (
    <div className="stack">
      <div className="bar">
        <div>
          <small>
            {run.date} · {run.meta.quality || kind}
          </small>
          <h1>{run.game}</h1>
        </div>
        <button onClick={compareRun}>
          <ArrowLeftRight />
          Compare with another benchmark
        </button>
      </div>
      <section>
        <Stats run={run} />
        <p>
          {gap == null
            ? 'No FPS target selected.'
            : Math.abs(gap) < 0.01
              ? 'You reached your target.'
              : fmt(Math.abs(gap)) +
                ' FPS ' +
                (gap > 0 ? 'above' : 'below') +
                ' your ' +
                run.target +
                ' FPS target.'}
        </p>
        <small>Goal · {run.goal}</small>
        {m.belowTarget !== undefined && (
          <p>
            <b>{fmt(m.belowTarget)}% of samples</b> fell below {run.target} FPS. Longest stretch ·{' '}
            {m.slowStreak} consecutive readings.
            {m.slowGpu !== undefined && (
              <> GPU usage averaged {fmt(m.slowGpu)}% during those below-target samples with readings.</>
            )}
          </p>
        )}
      </section>
      <section className="tuning" aria-label="Recommended settings">
        <div className="bar">
          <h2>
            <SlidersHorizontal />
            Recommended settings
          </h2>
          <small>Manual test · Nothing applied</small>
        </div>
        <div className="setting-row">
          {options && (
            <label>
              {options.setting} in this run
              <select
                value={testedValue(run) ?? ''}
                onChange={(e) => update({ ...run, meta: { ...run.meta, tested: e.target.value } })}
              >
                <option value="">Unknown</option>
                {options.values.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          )}
          <div aria-live="polite">
            <small>{plan.setting} · Next run</small>
            <strong>{plan.value}</strong>
          </div>
        </div>
        <p>{plan.detail}</p>
        {plan.alternative && (
          <p>
            <b>Next test · </b>
            {plan.alternative}
          </p>
        )}
        {options && (
          <small>
            Choose only a value you used in this recording. Voyage saves it with the run for comparison.
          </small>
        )}
      </section>
      <div>
        {limitations.map((s) => (
          <p className="amber" key={s}>
            {s}
          </p>
        ))}
      </div>
      <h2>What the recording shows</h2>
      {plannedFindings(run, plan).map((f, i) => (
        <section key={i} className="finding">
          <small>{f.confidence}</small>
          <h2>{f.issue}</h2>
          <p>{f.explanation}</p>
          <p>{f.evidence}</p>
          <h3>{f.action}</h3>
          <details>
            <summary>Show me how</summary>
            <p>{f.how}</p>
            <p>
              <b>Trade-off </b>
              {f.tradeoff}
            </p>
            <p>
              <b>Undo </b>
              {f.undo}
            </p>
            <p>
              <b>Check the result </b>
              {f.verify}
            </p>
          </details>
          <label className="check">
            <input
              type="checkbox"
              checked={run.done.includes(i)}
              onChange={(e) =>
                update({
                  ...run,
                  done: e.target.checked ? [...run.done, i] : run.done.filter((n) => n !== i),
                })
              }
            />
            Completed
          </label>
        </section>
      ))}
      <Timeline run={run} />
      <section>
        <details>
          <summary>Technical details</summary>
          <p>
            {count} {kind} · Spike threshold {run.spike} ms
          </p>
          <dl>
            {Object.entries(m).map(([k, n]) => {
              const temp = units === '°F' && k.endsWith('Temp')
              return (
                <div key={k}>
                  <dt>
                    <Info name={k} />
                  </dt>
                  <dd>
                    {fmt(temp ? Number(n) * 1.8 + 32 : n)} {temp ? units : metricInfo[k][1]}
                  </dd>
                </div>
              )
            })}
          </dl>
          {Object.keys(run.meta).length > 0 && <h3>Recording details</h3>}
          <KeyValues
            items={Object.fromEntries(
              Object.entries(run.meta)
                .filter(([, v]) => v)
                .map(([k, v]) => [fields[k], v]),
            )}
          />
          {run.hardware && (
            <>
              <h3>Computer used for import</h3>
              <KeyValues items={run.hardware} />
            </>
          )}
        </details>
      </section>
      <div className="bar">
        <button disabled={run.saved} onClick={() => update({ ...run, saved: true })}>
          {run.saved ? <Check /> : <Bookmark />}
          {run.saved ? 'Saved in History' : 'Save report'}
        </button>
        <Export run={run} />
      </div>
    </div>
  )
}
export function List({
  runs,
  open,
  remove,
}: {
  runs: Run[]
  open: (r: Run) => void
  remove?: (r: Run) => void
}) {
  const [ask, set] = useState('')
  return (
    <div className="list">
      {runs.map((r) => (
        <div className="entry" key={r.id}>
          <button className="row" onClick={() => open(r)}>
            <span className="tile">{r.saved ? <Bookmark /> : <FileChartColumn />}</span>
            <span>
              <b>{r.game}</b>
              <small>
                {r.meta.quality || r.analysis.kind} · {r.date}
              </small>
            </span>
            <b>{fmt(r.analysis.metrics.avg)} FPS</b>
            <ArrowRight />
          </button>
          {remove &&
            !r.demo &&
            (ask === r.id ? (
              <div className="actions">
                Delete this run and linked comparisons?<button onClick={() => remove(r)}>Yes, delete</button>
                <button onClick={() => set('')}>Cancel</button>
              </div>
            ) : (
              <button aria-label={'Delete ' + r.game} className="quiet" onClick={() => set(r.id)}>
                <Trash2 />
              </button>
            ))}
        </div>
      ))}
    </div>
  )
}
export function History({
  runs,
  open,
  remove,
}: {
  runs: Run[]
  open: (r: Run) => void
  remove: (r: Run) => void
}) {
  const [q, set] = useState(''),
    [filter, choose] = useState('All runs')
  const rows = runs.filter(
    (r) =>
      [r.game, r.meta.quality, r.meta.notes, r.date].join(' ').toLowerCase().includes(q.toLowerCase()) &&
      (filter === 'All runs' || (filter === 'Saved reports' ? r.saved : r.analysis.kind === filter)),
  )
  const group = rows
    .filter((r) => r.game === rows[0].game && r.analysis.kind === rows[0].analysis.kind)
    .sort((a, b) => b.date.localeCompare(a.date))
  const best = group.reduce<Run | undefined>(
    (b, r) => ((b?.analysis.metrics.avg ?? -1) < (r.analysis.metrics.avg ?? 0) ? r : b),
    undefined,
  )
  const latest = group[0]
  const prior = group.find((r) => r.date < latest.date && r.digest !== latest.digest)
  const drop = regression(group)
  const change = prior && compare([prior], [latest])
  return (
    <div className="stack">
      <div className="two">
        <input
          type="search"
          placeholder="Search games, dates or settings"
          aria-label="Search history"
          value={q}
          onChange={(e) => set(e.target.value)}
        />
        <select aria-label="Filter history" value={filter} onChange={(e) => choose(e.target.value)}>
          {['All runs', 'Saved reports', 'frames', 'samples'].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </div>
      {group.length > 1 && best && (
        <section>
          <h2>{best.game} · Average FPS</h2>
          <Plot run={best} trend={[...group].reverse()} />
          <button onClick={() => open(best)}>
            Highest average · {fmt(best.analysis.metrics.avg)} FPS · {best.meta.quality || best.date}
          </button>
          {drop && (
            <p className="amber">
              Repeated FPS drop since {drop}. Each of at least two newer runs was slower than every earlier
              run with matching conditions.
            </p>
          )}
          {change && (
            <p>
              Latest vs. previous date · {change.outcome}. {change.note}{' '}
              {change.warnings.length ? 'Changed details include ' + change.warnings.join(', ') + '.' : ''}{' '}
              This does not establish a cause.
            </p>
          )}
        </section>
      )}
      {rows.length ? (
        <section>
          <List runs={rows} open={open} remove={remove} />
        </section>
      ) : (
        <p>No matching recordings.</p>
      )}
    </div>
  )
}
function interval(s: Comparison['before']) {
  return s && s.sd !== undefined
    ? 'Run variation (SD) ' +
        fmt(s.sd) +
        ' FPS' +
        (s.margin != null
          ? ' · 95% interval ' + fmt(s.mean - s.margin) + '–' + fmt(s.mean + s.margin) + ' FPS'
          : '')
    : ''
}
export function Compare({
  runs,
  initial,
  save,
  pairs,
}: {
  runs: Run[]
  initial?: Pair
  save: (pair: Pair) => void
  pairs: Pair[]
}) {
  const [pair, set] = useState<Pair>(() => initial ?? defaultPair(runs))
  const pick = (ids: string[]) => ids.map((id) => runs.find((r) => r.id === id)!)
  const a = pick(pair.a),
    b = pick(pair.b),
    c = compare(a, b)
  const title = (r: Run) =>
    [
      r.game,
      r.meta.quality,
      testedValue(r),
      r.demo ? undefined : r.date,
      fmt(r.analysis.metrics.avg) + ' FPS',
    ]
      .filter(Boolean)
      .join(' · ')
  return (
    <div className="stack">
      {pairs.length > 0 && (
        <details>
          <summary>Saved comparisons</summary>
          {pairs.map((p, i) => (
            <button key={i} onClick={() => set(p)}>
              {title(pick(p.a)[0])} → {title(pick(p.b)[0])}
            </button>
          ))}
        </details>
      )}
      <div className="two">
        {(['a', 'b'] as const).map((k) => (
          <section key={k}>
            <label>
              {k === 'a' ? 'Original' : 'New'}
              <select value={pair[k][0]} onChange={(e) => set({ ...pair, [k]: [e.target.value] })}>
                {runs.map((r) => (
                  <option key={r.id} value={r.id}>
                    {title(r)}
                  </option>
                ))}
              </select>
            </label>
            {runs.length > 2 && (
              <details>
                <summary>Repeated runs ({pair[k].length})</summary>
                {runs
                  .filter((r) => r.id !== pair[k][0])
                  .map((r) => (
                    <label className="check" key={r.id}>
                      <input
                        type="checkbox"
                        checked={pair[k].includes(r.id)}
                        onChange={(e) =>
                          set({
                            ...pair,
                            [k]: e.target.checked ? [...pair[k], r.id] : pair[k].filter((id) => id !== r.id),
                          })
                        }
                      />
                      {title(r)}
                    </label>
                  ))}
              </details>
            )}
            <p>{interval(k === 'a' ? c.before : c.after)}</p>
          </section>
        ))}
      </div>
      <section>
        <h2>{c.outcome}</h2>
        {c.before &&
          c.after &&
          testedValue(a[0]) &&
          testedValue(b[0]) &&
          testedValue(a[0]) !== testedValue(b[0]) && (
            <div className="setting-comparison">
              <h3>
                {settingOptions(a[0].game)?.setting} · {testedValue(a[0])} → {testedValue(b[0])}
              </h3>
              <p>
                {fmt(c.before.mean)} → {fmt(c.after.mean)} FPS on average (
                {signed(c.after.mean - c.before.mean)} FPS).
              </p>
              <p>
                {c.warnings.some((w) => w !== 'Tested setting')
                  ? 'Other conditions changed. Repeat with only this setting changed.'
                  : c.outcome === 'No meaningful difference detected'
                    ? 'No clear winner. Keep the better-looking option if both feel equally smooth.'
                    : c.outcome === 'Performance improved'
                      ? 'The new setup performed better in these recordings. Repeat before keeping it.'
                      : c.outcome === 'Performance decreased'
                        ? 'The original setup performed better in these recordings. Restore it and repeat.'
                        : 'Check both smoothness and average FPS before choosing.'}
              </p>
            </div>
          )}
        <p>{c.note}</p>
        {c.warnings.length > 0 && (
          <p className="amber">
            Different conditions · {c.warnings.join(', ')}. Treat this as a comparison of setups.
          </p>
        )}
        {c.missing.length > 0 && <p>Unverified · {c.missing.join(', ')}</p>}
        <details>
          <summary>How we compare runs</summary>
          <p>
            We compare group averages for FPS, 1% lows, slow frames (99th percentile) and spikes per minute.
            Changes under 3% are treated as small. This rule does not prove statistical significance.
            Variation measures the spread of separate run averages.
          </p>
        </details>
      </section>
      {c.rows.length > 0 && !c.outcome.includes('not directly') && (
        <>
          <section>
            <h2>Frame rate · FPS</h2>
            <p>Solid line · Original &nbsp; / &nbsp; Dashed line · New. First run in each group.</p>
            <Plot run={a[0]} other={b[0]} />
          </section>
          <section className="tableWrap">
            <table>
              <thead>
                <tr>
                  <th>Metric</th>
                  <th>Original</th>
                  <th>New</th>
                  <th>Change</th>
                  <th>%</th>
                </tr>
              </thead>
              <tbody>
                {c.rows.map((r) => (
                  <tr key={r.key}>
                    <td>
                      <Info name={r.key} /> {metricInfo[r.key][1]}
                    </td>
                    <td>{fmt(r.old)}</td>
                    <td>{fmt(r.now)}</td>
                    <td>{signed(r.delta)}</td>
                    <td>{signed(r.percent)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
      <div className="bar">
        <button onClick={() => save(pair)} disabled={!c.before || !c.after}>
          <Bookmark />
          Save comparison
        </button>
        <Export run={b[0]} c={c} />
      </div>
    </div>
  )
}
