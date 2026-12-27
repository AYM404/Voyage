import { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { invoke } from '@tauri-apps/api/core'
import {
  House,
  ScanLine,
  ArrowLeftRight,
  History as HistoryIcon,
  Monitor,
  Settings as Gear,
  Play,
  ArrowRight,
  Target,
  FileUp,
  ChevronRight,
  BookOpen,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react'
import { Brand, Setup, Settings, Computer, Preferences, valid } from './setup'
import { List, History, Compare, Timeline, Result } from './results'
import { Stats } from './charts'
import { fields, demoLabel, defaultPair, type Run } from './core'
import { goals } from './diagnostics'
import { useHardwareCheck } from './setup'
import { native, processFiles, save, load, type Data, type Prefs, type Hardware, type Pair } from './platform'
import './style.css'

const pages = ['Home', 'Analyze', 'Compare', 'History', 'My Computer', 'Settings']
const icons = [House, ScanLine, ArrowLeftRight, HistoryIcon, Monitor, Gear]
const fallback: Hardware = {
  platform: native ? 'Detecting hardware…' : 'Browser preview',
  notice: native ? '' : 'Open the Linux desktop app to monitor hardware. Imported files work here.',
  specs: {
    Processor: 'Unavailable',
    Graphics: 'Unavailable',
    'System memory': 'Unavailable',
    'Operating system': 'Unavailable',
  },
  live: false,
  capabilities: [],
}
const initial: Data = {
  runs: [],
  comparisons: [],
  preferences: {
    ready: false,
    target: 60,
    goal: goals[0],
    interval: 2,
    spike: 50,
    theme: 'Dark',
    units: '°C',
  },
}

function Importer({
  prefs,
  start,
}: {
  prefs: Prefs
  start: (
    files: File[],
    p: Prefs,
    game: string,
    date: string,
    meta: Record<string, string>,
    perFrame: boolean,
  ) => void
}) {
  const [p, set] = useState(prefs),
    [files, choose] = useState<File[]>([]),
    [game, name] = useState(''),
    [meta, edit] = useState<Record<string, string>>({}),
    [perFrame, confirm] = useState(false)
  const [date, when] = useState(() => new Date().toLocaleDateString('sv-SE'))
  const file = useRef<HTMLInputElement>(null)
  const error = !files.length
    ? 'Choose a CSV file to begin.'
    : files.length > 8 ||
        files.some((f) => f.size > 16 * 1024 * 1024 || !f.name.toLowerCase().endsWith('.csv'))
      ? 'Select up to 8 CSV files, each 16 MiB or smaller.'
      : !valid(p)
        ? 'Enter a target from 1 to 1,000 FPS.'
        : ''
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        if (!error && game.trim()) start(files, p, game.trim(), date, meta, perFrame)
      }}
    >
      <section className="stack">
        <h2>1 · Import a recording</h2>
        <p>
          A benchmark records how a game runs. Import the same scene before and after a change to see what
          helped.
        </p>
        <details>
          <summary>
            <BookOpen /> How to record with MangoHud
          </summary>
          <ol>
            <li>
              With MangoHud installed on Linux, choose an existing writable output folder in its settings. In
              MangoHud.conf the option is <code>output_folder</code>.
            </li>
            <li>
              For per-frame analysis use <code>log_interval=0</code>. In Steam launch options enter{' '}
              <code>mangohud %command%</code>.
            </li>
            <li>
              Press Left Shift + F2 to start. Play a repeatable route, then press the keys again to stop.
            </li>
            <li>
              Open the output folder and choose the timestamped game CSV. Skip files ending in _summary.csv.
            </li>
          </ol>
        </details>
        <input
          ref={file}
          hidden
          type="file"
          multiple
          accept=".csv,text/csv"
          onChange={(e) => choose(Array.from(e.target.files || []))}
        />
        <button
          type="button"
          className="drop"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            choose(Array.from(e.dataTransfer.files))
          }}
          onClick={() => file.current?.click()}
        >
          <FileUp />
          <b>{files.length ? files.map((f) => f.name).join(', ') : 'Drop MangoHud CSV files here'}</b>
          <span>Browse files</span>
        </button>
        <label className="check">
          <input type="checkbox" checked={perFrame} onChange={(e) => confirm(e.target.checked)} />I recorded
          every frame with log_interval=0
        </label>
        <div className="two">
          <label>
            Game name
            <input
              list="games"
              required
              maxLength={90}
              value={game}
              onChange={(e) => name(e.target.value)}
              placeholder="Choose or enter a game"
            />
          </label>
          <datalist id="games">
            {['Cyberpunk 2077', 'Red Dead Redemption 2', 'Need for Speed Heat'].map((g) => (
              <option value={g} key={g} />
            ))}
          </datalist>
          <label>
            Recording date
            <input type="date" required value={date} onChange={(e) => when(e.target.value)} />
          </label>
        </div>
        <details>
          <summary>Graphics settings, runtime and notes</summary>
          <p>
            Entries apply to the whole batch. Leave hardware, driver and kernel blank to use each file’s
            MangoHud details when available.
          </p>
          <div className="two">
            {Object.entries(fields)
              .filter(([k]) => k !== 'tested')
              .map(([k, label]) => (
                <label key={k}>
                  {label}
                  <input
                    maxLength={k === 'notes' ? 500 : 128}
                    onChange={(e) => edit({ ...meta, [k]: e.target.value })}
                  />
                </label>
              ))}
          </div>
        </details>
      </section>
      <section className="stack">
        <h2>2 · Choose your goal</h2>
        <Preferences p={p} set={set} />
      </section>
      {error && <p>{error}</p>}
      <button type="submit" disabled={!!error || !game.trim()} className="primary">
        <ScanLine />
        Analyze performance
      </button>
    </form>
  )
}
function App() {
  const check = useHardwareCheck()
  const [data, setData] = useState<Data>(initial),
    [temporary, setTemporary] = useState(false),
    [loaded, ready] = useState(false),
    [hw, detect] = useState(fallback)
  const [samples, demoRuns] = useState<Run[]>([]),
    [demoPairs, saveDemoPairs] = useState<Pair[]>([])
  const [page, setPage] = useState(0),
    [id, select] = useState(''),
    [pair, setPair] = useState<Pair>()
  const [error, fail] = useState(''),
    [busy, wait] = useState(false),
    [status, note] = useState('')
  const prefs = data.preferences,
    demo = samples.length > 0,
    runs = demo ? samples : data.runs,
    run = runs.find((r) => r.id === id),
    last = runs[0]
  useEffect(() => {
    load()
      .then((d) => {
        if (d) setData(d)
        ready(true)
      })
      .catch((e) => fail(String(e)))
    if (native)
      invoke<Hardware>('detect')
        .then(detect)
        .catch(() =>
          detect({
            ...fallback,
            platform: 'Hardware unavailable',
            notice: 'Hardware detection failed. Your recordings still work.',
          }),
        )
  }, [])
  useEffect(() => {
    document.documentElement.dataset.theme = prefs.theme
  }, [prefs.theme])
  useEffect(() => {
    if (status) {
      const timer = setTimeout(() => note(''), 3000)
      return () => clearTimeout(timer)
    }
  }, [status])
  function go(n: number, r?: Run, comparison?: Pair) {
    setPage(n)
    select(r?.id || '')
    setPair(comparison)
    fail('')
    window.scrollTo(0, 0)
  }
  async function task(work: () => Promise<void>) {
    wait(true)
    fail('')
    try {
      await work()
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e))
    } finally {
      wait(false)
    }
  }
  async function commit(next: Data) {
    const revised = { ...next, revision: (data.revision ?? 0) + 1 }
    if (!temporary) await save(revised)
    setData(revised)
  }
  function finish(p: Prefs, examples: boolean) {
    task(async () => {
      if (!prefs.ready) await commit({ ...data, preferences: { ...p, ready: true } })
      if (examples) {
        const items = await processFiles(
          [],
          {
            demo: true,
            goal: p.goal,
            target: p.target,
            spike: p.spike,
            game: '',
            meta: {},
            date: '',
            done: [],
          },
          true,
        )
        demoRuns(items)
        saveDemoPairs([])
      }
      go(0)
    })
  }
  function exit(n = 0) {
    demoRuns([])
    saveDemoPairs([])
    go(n)
  }
  function open(r: Run) {
    go(1, r)
  }
  function update(r: Run) {
    const changed = runs.map((x) => (x.id === r.id ? r : x))
    if (demo) demoRuns(changed)
    else task(() => commit({ ...data, runs: changed }))
  }
  const explore = (
    <button onClick={() => finish(prefs, true)}>
      <Play />
      Explore demo
    </button>
  )
  const action = (
    <button className="primary" onClick={() => go(1)}>
      <Plus />
      Analyze a Game
    </button>
  )
  const empty = (
    <section className="empty">
      <ScanLine />
      <h2>{runs.length ? 'Add a second recording' : 'No recordings yet'}</h2>
      <p>Import MangoHud files to review results and compare changes.</p>
      <div className="actions">
        {action}
        {!demo && explore}
      </div>
    </section>
  )
  const alerts = (
    <>
      {error && (
        <div className="alert" role="alert">
          {error}
          {loaded && (
            <button aria-label="Dismiss error" onClick={() => fail('')}>
              <X />
            </button>
          )}
        </div>
      )}
      {busy && (
        <div role="status" className="busy">
          Working…
        </div>
      )}
      {status && (
        <div className="toast" role="status">
          {status}
        </div>
      )}
    </>
  )
  if (!loaded)
    return (
      <main className="content">
        {!error ? (
          <p>Opening Voyage…</p>
        ) : (
          <section className="stack">
            <Brand />
            <h1>History could not be opened</h1>
            <p role="alert">{error}</p>
            <p>
              Try again or use a temporary session. Your existing history will stay untouched. Export any new
              reports before closing.
            </p>
            <div className="actions">
              <button className="primary" onClick={() => window.location.reload()}>
                Retry
              </button>
              <button
                onClick={() => {
                  setTemporary(true)
                  fail('')
                  setData({ ...initial, preferences: { ...initial.preferences, ready: true } })
                  ready(true)
                }}
              >
                Continue without saving
              </button>
            </div>
          </section>
        )}
      </main>
    )
  return (
    <>
      {alerts}
      <div inert={busy}>
        {!prefs.ready ? (
          <Setup hw={hw} prefs={prefs} finish={finish} />
        ) : (
          <div className="app">
            <aside>
              <Brand />
              <nav aria-label="Main">
                {pages.map((label, i) => {
                  const Icon = icons[i]
                  return (
                    <button key={i} aria-current={page === i ? 'page' : undefined} onClick={() => go(i)}>
                      <Icon />
                      {label}
                    </button>
                  )
                })}
              </nav>
              <div className="sideBottom">
                {!demo && explore}
                <small>
                  <ShieldCheck />
                  {temporary ? 'In memory only' : 'Local storage'}
                </small>
              </div>
            </aside>
            <main className="content">
              {check.running && page !== 4 && (
                <button onClick={() => go(4)}>Hardware check running · View or cancel</button>
              )}
              {hw.platform === 'Windows' && page === 0 && (
                <p className="notice">
                  Windows · Benchmark analysis only. Live GPUBridge readings require Linux.
                </p>
              )}
              {temporary && (
                <p className="notice">
                  Temporary session · Changes last until you close or reload. Export reports to keep them.
                </p>
              )}
              {demo && (
                <div className="demo">
                  {demoLabel}
                  <button onClick={() => exit()}>Exit demo</button>
                </div>
              )}
              <div className="bar title">
                <h1>{page === 0 ? 'Welcome back' : run ? 'Your game performance' : pages[page]}</h1>
                {page === 0 && action}
                {run && <button onClick={() => go(1)}>New analysis</button>}
              </div>
              {page === 0 ? (
                <div className="stack">
                  <div className="goal">
                    <Target />
                    <div>
                      <small>Current goal</small>
                      <h2>
                        {prefs.goal} {prefs.target ? ' · ' + prefs.target + ' FPS' : ''}
                      </h2>
                    </div>
                    <button aria-label="Edit goal" onClick={() => go(5)}>
                      <ChevronRight />
                    </button>
                  </div>
                  {last ? (
                    <>
                      <section>
                        <div className="bar">
                          <div>
                            <small>Latest analysis · {last.meta.quality || last.date}</small>
                            <h2>{last.game}</h2>
                          </div>
                          <button onClick={() => open(last)}>
                            View analysis
                            <ArrowRight />
                          </button>
                        </div>
                        <Stats run={last} />
                      </section>
                      <Timeline run={last} />
                      <section>
                        <div className="bar">
                          <h2>Recent recordings</h2>
                          <button onClick={() => go(2)}>
                            Compare runs
                            <ArrowLeftRight />
                          </button>
                        </div>
                        <List runs={runs.slice(0, 3)} open={open} />
                      </section>
                    </>
                  ) : (
                    empty
                  )}
                </div>
              ) : page === 1 ? (
                run ? (
                  <Result
                    run={run}
                    units={prefs.units}
                    update={update}
                    compareRun={() => go(2, undefined, runs.length > 1 ? defaultPair(runs, run) : undefined)}
                  />
                ) : demo ? (
                  <section>
                    <h2>Choose a demo scenario</h2>
                    <List open={open} runs={runs} />
                    <button onClick={() => exit(1)}>Exit demo and import a file</button>
                  </section>
                ) : (
                  <Importer
                    prefs={prefs}
                    start={(files, p, game, date, meta, perFrame) =>
                      task(async () => {
                        const rows = await processFiles(
                          files,
                          {
                            demo: false,
                            goal: p.goal,
                            target: p.target,
                            spike: p.spike,
                            game,
                            date,
                            meta,
                            done: [],
                            hardware: hw.specs,
                          },
                          perFrame,
                        )
                        await commit({ ...data, runs: [...rows, ...data.runs] })
                        open(rows[0])
                      })
                    }
                  />
                )
              ) : page === 2 ? (
                runs.length < 2 ? (
                  empty
                ) : (
                  <Compare
                    initial={pair}
                    runs={runs}
                    pairs={demo ? demoPairs : data.comparisons}
                    save={(p) =>
                      task(async () => {
                        if (demo) saveDemoPairs([p, ...demoPairs])
                        else await commit({ ...data, comparisons: [p, ...data.comparisons] })
                        note('Comparison saved.')
                      })
                    }
                  />
                )
              ) : page === 3 ? (
                runs.length ? (
                  <History
                    runs={runs}
                    open={open}
                    remove={(r) =>
                      task(() =>
                        commit({
                          ...data,
                          runs: runs.filter((x) => x.id !== r.id),
                          comparisons: data.comparisons.filter((c) => ![...c.a, ...c.b].includes(r.id)),
                        }),
                      )
                    }
                  />
                ) : (
                  empty
                )
              ) : page === 4 ? (
                <Computer hw={hw} p={prefs} check={check} />
              ) : (
                <Settings
                  prefs={prefs}
                  count={data.runs.length}
                  save={(p) =>
                    task(async () => {
                      await commit({ ...data, preferences: p })
                      if (!p.ready) exit()
                      else note('Settings saved.')
                    })
                  }
                />
              )}
            </main>
          </div>
        )}
      </div>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
