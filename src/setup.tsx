import { useEffect, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { ArrowRight, ArrowLeft, Play, Check, Cpu, ChevronRight, Monitor, ShieldCheck } from 'lucide-react'
import { goals } from './diagnostics'
import { summarizeCheck, type Snapshot } from './check'
import type { Hardware, Prefs } from './platform'

export function Brand() {
  return (
    <div className="brand">
      <img alt="" width="38" height="38" src="/mark.svg" />
      Voyage
    </div>
  )
}
export function KeyValues({ items, units }: { items: Record<string, string>; units?: string }) {
  return (
    <dl>
      {Object.entries(items).map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>
            {units === '°F' && /°C/.test(v) && Number.isFinite(parseFloat(v))
              ? v.replace(/^-?[\d.]+ °C/, (parseFloat(v) * 1.8 + 32).toFixed(1) + ' °F')
              : v}
          </dd>
        </div>
      ))}
    </dl>
  )
}
export function useHardwareCheck() {
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<ReturnType<typeof summarizeCheck>>()
  const [message, setMessage] = useState('')
  async function start() {
    setRunning(true)
    setResult(undefined)
    setMessage('Checking for 30 seconds. Switch to your game now. Voyage will stop this check automatically.')
    try {
      const rows = await invoke<Snapshot[]>('hardware_check')
      if (rows.length) {
        setResult(summarizeCheck(rows))
        setMessage(
          'Last check · 15 readings over about 30 seconds. These cover the whole system. A busy processor alone cannot identify the cause of low FPS.',
        )
      } else setMessage('Hardware check cancelled.')
    } catch (error) {
      setMessage('Could not complete the check. ' + String(error))
    } finally {
      setRunning(false)
    }
  }
  async function cancel() {
    setMessage('Stopping the hardware check…')
    try {
      await invoke('cancel_check')
    } catch {
      setMessage('Could not cancel. The check will finish automatically.')
    }
  }
  return { running, start, cancel, message, result }
}

function LiveReadings({ p, check }: { p: Prefs; check: ReturnType<typeof useHardwareCheck> }) {
  const panel = useRef<HTMLElement>(null)
  const [paused, setPaused] = useState(false)
  const [refreshing, setRefreshing] = useState(true)
  const [live, setLive] = useState<Record<string, string>>({})
  useEffect(() => {
    if (check.running || paused) return
    let ended = false,
      pending = false,
      generation = 0,
      reset = true,
      inView = false,
      active = false,
      timer: number
    function sync() {
      const next = inView && document.visibilityState === 'visible'
      if (ended || active === next) return
      active = next
      if (active) setRefreshing(true)
      generation++
      reset = true
      clearTimeout(timer)
      tick()
    }
    async function tick() {
      if (ended || pending || !active) return
      pending = true
      const started = generation
      try {
        const data = await invoke<Record<string, string>>('sample', { reset })
        if (!ended && started === generation) {
          reset = false
          setLive((previous) => {
            const keys = Object.keys(data)
            return keys.length === Object.keys(previous).length &&
              keys.every((key) => data[key] === previous[key])
              ? previous
              : data
          })
        }
      } catch {
        reset = true
        if (!ended && started === generation)
          setLive({ Sensors: 'Could not read hardware sensors. Retrying…' })
      }
      pending = false
      if (!ended && active && started === generation) setRefreshing(false)
      if (!ended && active) timer = window.setTimeout(tick, started === generation ? p.interval * 1000 : 0)
    }
    const observer = new IntersectionObserver((entries) => {
      inView = entries[entries.length - 1].isIntersecting
      sync()
    })
    observer.observe(panel.current!)
    document.addEventListener('visibilitychange', sync)
    return () => {
      ended = true
      observer.disconnect()
      document.removeEventListener('visibilitychange', sync)
      clearTimeout(timer)
    }
  }, [p.interval, check.running, paused])
  const available = Object.fromEntries(Object.entries(live).filter(([, value]) => value !== 'Unavailable'))
  const missing = Object.keys(live).filter((key) => live[key] === 'Unavailable')
  return (
    <>
      <section>
        <div className="bar">
          <h2>Check while playing</h2>
          <button className="primary" onClick={check.running ? check.cancel : check.start}>
            {check.running ? 'Cancel check' : 'Start 30-second check'}
          </button>
        </div>
        <p>
          Open your game first. Voyage checks CPU, GPU and memory every two seconds, even while minimized. No
          log required. This measures system load, not FPS.
        </p>
        <p role="status">{check.message}</p>
        {check.result && (
          <>
            <KeyValues items={check.result.values} />
            {check.result.tips.map((tip) => (
              <p key={tip}>{tip}</p>
            ))}
            <small>
              Kept until the next check or until you close Voyage. The busiest logical CPU may change between
              readings.
            </small>
          </>
        )}
      </section>
      {!check.running && (
        <section ref={panel} className="live-panel">
          <div className="bar">
            <h2>
              <Monitor /> GPUBridge
            </h2>
            <button onClick={() => setPaused(!paused)}>
              {paused ? 'Resume monitoring' : 'Pause monitoring'}
            </button>
          </div>
          <p>
            {paused
              ? 'Paused · Showing the last readings.'
              : refreshing
                ? 'Refreshing readings…'
                : 'Live readings every ' + p.interval + ' s while this panel is visible.'}{' '}
            These readings are separate from imported recordings.
          </p>
          {Object.keys(available).length > 0 ? (
            <KeyValues items={available} units={p.units} />
          ) : (
            <p>
              {paused
                ? 'No readings yet.'
                : missing.length
                  ? 'No sensors are reporting. Retrying…'
                  : 'Reading sensors…'}
            </p>
          )}
          {missing.length > 0 && (
            <details>
              <summary>Unavailable readings ({missing.length})</summary>
              <p>{missing.join(' · ')}</p>
            </details>
          )}
          <details>
            <summary>What do these readings mean?</summary>
            <p>
              CPU and GPU usage show how busy each processor is. CPU usage needs two readings. The GPU clock
              describes speed. Graphics power can cover just the graphics engine, while chip power may also
              include the CPU.
            </p>
            <p>
              Chip throttle flags indicate a reported limit. Thermal and power counters accumulate firmware
              ticks. A nonzero total alone cannot show a current slowdown.
            </p>
            <p>
              RAM is working memory. Swap is disk space used for memory pages. Pressure tracks time waiting
              for memory. GPU memory busy describes activity, not bandwidth. A sleeping device can resume
              reporting when it wakes.
            </p>
          </details>
        </section>
      )}
    </>
  )
}

export function Computer({
  hw,
  compact = false,
  p,
  check,
}: {
  hw: Hardware
  compact?: boolean
  p: Prefs
  check?: ReturnType<typeof useHardwareCheck>
}) {
  const specs = Object.fromEntries(
    Object.entries(hw.specs).filter(
      ([k]) => !compact || /^(Processor|Graphics( \(|$)|System memory|Operating system)/.test(k),
    ),
  )
  return (
    <div className="stack">
      {hw.notice && <div className="notice">{hw.notice}</div>}
      {!compact && hw.live && check && <LiveReadings p={p} check={check} />}
      <section>
        <h2>
          <Cpu /> {hw.platform}
        </h2>
        <KeyValues items={specs} />
      </section>
      {(compact || !hw.live) && (
        <section>
          <h2>
            <Monitor /> GPUBridge
          </h2>
          {hw.capabilities.length ? (
            <p>Available monitoring · {hw.capabilities.join(', ')}</p>
          ) : (
            <p>Live hardware readings are unavailable here. You can still analyze imported recordings.</p>
          )}
          {!compact && (
            <details>
              <summary>What do these readings mean?</summary>
              <p>
                CPU and GPU usage show how busy the processor and graphics chip are. Clock speed shows how
                fast they run. Temperature describes heat, power describes energy use per second. Throttle
                events count reported slowdowns.
              </p>
              <p>
                RAM is working memory. Swap is disk space used for memory pages. Pressure tracks time spent
                waiting for memory. GPU memory busy describes activity, not bandwidth. Vulkan is a graphics
                interface. Missing tools such as vulkaninfo can leave a reading unavailable.
              </p>
            </details>
          )}
        </section>
      )}
    </div>
  )
}
function Target({ p, set }: { p: Prefs; set: (p: Prefs) => void }) {
  const choices = [30, 40, 45, 60, 90, 120, null]
  const [custom, select] = useState(!choices.includes(p.target))
  return (
    <>
      <div className="choices">
        {choices.map((v) => (
          <button
            type="button"
            key={v ?? 'none'}
            aria-pressed={!custom && p.target === v}
            onClick={() => {
              select(false)
              set({ ...p, target: v })
            }}
          >
            {v ? v + ' FPS' : 'Not sure'}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={custom}
          onClick={() => {
            select(true)
            set({ ...p, target: 75 })
          }}
        >
          Custom
        </button>
      </div>
      {custom && (
        <label>
          Custom FPS
          <input
            type="number"
            min="1"
            max="1000"
            value={p.target ?? ''}
            onChange={(e) => set({ ...p, target: Number(e.target.value) || null })}
          />
        </label>
      )}
    </>
  )
}
export function Preferences({ p, set }: { p: Prefs; set: (p: Prefs) => void }) {
  return (
    <>
      <label>
        Performance goal
        <select value={p.goal} onChange={(e) => set({ ...p, goal: e.target.value })}>
          {goals.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
      </label>
      <div>
        <h3>Target frame rate</h3>
        <Target p={p} set={set} />
      </div>
    </>
  )
}
export const valid = (p: Prefs) =>
  p.target === null || (Number.isInteger(p.target) && p.target >= 1 && p.target <= 1000)
export function Setup({
  hw,
  prefs,
  finish,
}: {
  hw: Hardware
  prefs: Prefs
  finish: (p: Prefs, demo: boolean) => void
}) {
  const [p, set] = useState(prefs)
  const [step, go] = useState(0)
  return (
    <main className={'setup ' + (step ? 'steps' : 'welcome')}>
      <header>
        <Brand />
        <button className="quiet" onClick={() => finish(prefs, false)}>
          Skip setup <ChevronRight />
        </button>
      </header>
      <div className="setupBody" key={step}>
        {!step ? (
          <>
            <h1>
              Welcome to <span>Voyage.</span>
            </h1>
            <p>
              {hw.platform === 'Windows'
                ? 'Windows benchmark analysis · Import and compare recordings. Live monitoring is available on Linux.'
                : 'Find out why your games are running slowly and discover which changes actually help.'}
            </p>
            <div className="actions">
              <button className="primary" onClick={() => go(1)}>
                Get started <ArrowRight />
              </button>
              <button onClick={() => finish(p, true)}>
                <Play /> Explore demo
              </button>
            </div>
          </>
        ) : (
          <>
            <small>SETUP &nbsp; / &nbsp; 0{step + 1}</small>
            <h1>
              {['', 'Your computer', 'What would you like to improve?', 'Pick a target frame rate'][step]}
            </h1>
            {step === 1 ? (
              <Computer compact hw={hw} p={p} />
            ) : step === 2 ? (
              <div className="goals">
                {goals.map((g) => (
                  <button key={g} aria-pressed={g === p.goal} onClick={() => set({ ...p, goal: g })}>
                    {g}
                    {g === p.goal && <Check />}
                  </button>
                ))}
              </div>
            ) : (
              <>
                <p>FPS means frames per second. Pick “Not sure” to analyze without a target.</p>
                <Target p={p} set={set} />
                {!valid(p) && <p role="alert">Enter a whole number from 1 to 1,000.</p>}
              </>
            )}
            <div className="actions">
              <button onClick={() => go(step - 1)}>
                <ArrowLeft />
                Back
              </button>
              <button
                className="primary"
                disabled={!valid(p)}
                onClick={() => (step === 3 ? finish(p, false) : go(step + 1))}
              >
                {step === 3 ? 'Finish setup' : 'Continue'}
                <ArrowRight />
              </button>
            </div>
          </>
        )}
      </div>
      <footer>
        <div aria-label={'Step ' + (step + 1) + ' of 4'} className="dots">
          {[0, 1, 2, 3].map((i) => (
            <i key={i} className={step === i ? 'active' : ''} />
          ))}
        </div>
        <small>
          <ShieldCheck /> Your data stays on this device
        </small>
      </footer>
    </main>
  )
}
export function Settings({ prefs, save, count }: { prefs: Prefs; save: (p: Prefs) => void; count: number }) {
  const [p, set] = useState(prefs)
  return (
    <div className="stack">
      <section className="stack">
        <h2>Analysis preferences</h2>
        <Preferences p={p} set={set} />
        <div className="two">
          <label>
            Appearance
            <select value={p.theme} onChange={(e) => set({ ...p, theme: e.target.value as Prefs['theme'] })}>
              <option>Dark</option>
              <option>Light</option>
            </select>
          </label>
          <label>
            Temperature display
            <select value={p.units} onChange={(e) => set({ ...p, units: e.target.value as Prefs['units'] })}>
              <option>°C</option>
              <option>°F</option>
            </select>
          </label>
        </div>
        <details>
          <summary>Advanced options</summary>
          <div className="two">
            <label>
              Spike threshold (ms)
              <input
                type="number"
                min={1}
                max={5000}
                value={p.spike || ''}
                onChange={(e) => set({ ...p, spike: Number(e.target.value) })}
              />
            </label>
            <label>
              Monitoring interval
              <select value={p.interval} onChange={(e) => set({ ...p, interval: Number(e.target.value) })}>
                {[1, 2, 5, 10].map((n) => (
                  <option value={n} key={n}>
                    {n} s
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p>Consecutive frames above this time count as one spike. New settings apply to future imports.</p>
        </details>
        {valid(p) && Number.isInteger(p.spike) && p.spike >= 1 && p.spike <= 5000 ? (
          <button className="primary" onClick={() => save(p)}>
            Save settings
          </button>
        ) : (
          <p role="alert">Use 1–1,000 FPS and 1–5,000 ms, in whole numbers.</p>
        )}
      </section>
      <section>
        <h2>Storage and privacy</h2>
        <p>
          {count} personal recordings stored locally. Delete individual recordings in History. Raw files stay
          where you chose them. Voyage sends nothing to a server.
        </p>
      </section>
      <section>
        <h2>Voyage · 0.1.0</h2>
        <p>Understand your performance. Improve your gameplay.</p>
        <button onClick={() => save({ ...prefs, ready: false })}>Reopen setup</button>
      </section>
    </div>
  )
}
