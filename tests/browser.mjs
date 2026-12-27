import { chromium } from 'playwright'
import { Buffer } from 'node:buffer'
import { pathToFileURL } from 'node:url'
import { preview } from 'vite'
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
await mkdir('.test', { recursive: true })
const server = await preview({ preview: { port: 4273, host: '127.0.0.1', strictPort: true } })
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined })
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(5500)
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
  const see = (t) => page.getByText(t, { exact: false }).first().waitFor()
  const snap = async (name) => {
    await page.evaluate(() => document.fonts.ready)
    await page.screenshot({ path: '.test/' + name + '.png', fullPage: true })
  }
  const fits = async () =>
    assert(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      'page overflow',
    )
  await page.goto(
    process.argv.includes('--offline') ? pathToFileURL('release/Voyage.html').href : 'http://127.0.0.1:4273',
  )
  await see('Welcome to')
  assert.equal(await page.title(), 'Voyage')
  await snap('welcome')
  await page.setViewportSize({ width: 390, height: 844 })
  await fits()
  await snap('welcome-small')
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.keyboard.press('Tab')
  assert(await page.locator('button:focus, a:focus').count())
  await click('Get started')
  await see('Processor')
  await click('Continue')
  await click('Reduce stuttering')
  await click('Continue')
  await click('40 FPS')
  await click('Finish setup')
  await see('Analyze a Game')
  await click('History')
  await see('No recordings yet')
  await click('Settings')
  await see('40 FPS')
  await page.reload()
  await see('Reduce stuttering')
  await click('Explore demo')
  await see('Demo data')
  await snap('home')
  await click('Compare')
  await see('Performance improved')
  await snap('compare')
  await fits()
  await click('Save comparison')
  await see('Saved comparisons')
  await click('History')
  await see('Aster Rally')
  await click('Exit demo')
  await click('History')
  await see('No recordings yet')
  await click('Analyze')
  await page.getByLabel('Game name').fill('Tour')
  const files = async (csv) =>
    page
      .locator('input[type=file]')
      .setInputFiles({ name: 'Tour.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
  await files('invalid')
  await click('Analyze performance')
  await page.getByRole('alert').first().waitFor()
  await files('fps,cpu_load,gpu_load\n38,21,98\n40,29,99\n42,22,97')
  await click('Analyze performance')
  await see('Technical details')
  await snap('analysis')
  await page.locator('summary', { hasText: 'Show me how' }).first().click()
  await see('Trade-off')
  await click('Save report')
  const download = page.waitForEvent('download')
  await click('Export report')
  const stream = await download
  assert.match(await readFile(await stream.path(), 'utf8'), /Voyage/)
  await page.reload()
  await click('History')
  await see('Tour')
  await click('Analyze')
  await page.getByLabel('Game name').fill('Tour')
  const transfer = await page.evaluateHandle(() => {
    const dt = new window.DataTransfer()
    dt.items.add(
      new window.File(
        ['fps,gpu_load\n' + Array.from({ length: 30 }, (_, i) => [50 + i, 90].join(',')).join('\n')],
        'New.csv',
        { type: 'text/csv' },
      ),
    )
    return dt
  })
  await page.locator('.drop').dispatchEvent('drop', { dataTransfer: transfer })
  await click('Analyze performance')
  await see('Technical details')
  await click('Compare with another benchmark')
  assert.match(
    await page.getByRole('combobox', { name: 'New', exact: true }).locator('option:checked').innerText(),
    /64.5 FPS/,
  )
  await see('Insufficient evidence')
  await click('History')
  await click('Delete Tour')
  await click('Cancel')
  await click('Delete Tour')
  await click('Yes, delete')
  await page.waitForFunction(() => document.querySelectorAll('.entry').length === 1)
  await click('Analyze')
  await page.getByLabel('Game name').fill('Repeated route')
  await page.getByRole('checkbox').check()
  const batch = [17, 18, 19, 21, 22, 23].map((time, i) => ({
    name: 'route-' + i + '.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'os,cpu,gpu,ram,kernel,driver,cpuscheduler\nLinux,CPU A,GPU B,16 GiB,6.8,Mesa ' +
        (i < 3 ? '26' : '25') +
        ',default\nframetime,gpu_load\n' +
        (time + ',96\n').repeat(360),
    ),
  }))
  const history = () => page.evaluate(() => window.localStorage.getItem('framebridge-v1'))
  const original = await history()
  await page
    .locator('input[type=file]')
    .setInputFiles([batch[0], { ...batch[1], buffer: Buffer.from('fps\ninvalid') }])
  await click('Analyze performance')
  await see('File 2 of 2')
  assert.equal(await history(), original)
  await page.locator('input[type=file]').setInputFiles(batch)
  await click('Analyze performance')
  await see('Technical details')
  await page.locator('summary', { hasText: 'Technical details' }).click()
  await see('CPU A · GPU B')
  await see('Mesa 26')
  await click('Compare with another benchmark')
  const groups = page.locator('.two section')
  await groups.nth(0).locator('select').selectOption({ index: 3 })
  for (const [group, indices] of [
    [0, [3, 4]],
    [1, [0, 1]],
  ]) {
    const panel = groups.nth(group)
    await panel.locator('summary').click()
    for (const index of indices) await panel.locator('input').nth(index).check()
  }
  await see('95% interval')
  await see('Different conditions · Graphics driver')
  await see('Performance improved')
  await click('Save comparison')
  await see('Comparison saved.')
  await page.reload()
  await click('Compare')
  await page.getByText('Saved comparisons').click()
  await page.locator('details[open] button').first().click()
  await see('95% interval')
  await see('Performance improved')
  for (const format of ['json', 'csv']) {
    await page.getByLabel('Report format').selectOption(format)
    const pending = page.waitForEvent('download')
    await click('Export report')
    const output = await readFile(await (await pending).path(), 'utf8')
    assert.match(output, /Performance improved/)
    assert.doesNotMatch(output, /Mesa 26|CPU A/)
    if (format === 'json') assert(JSON.parse(output).comparison.before.margin > 0)
  }
  await click('Settings')
  await page.getByLabel('Appearance').selectOption('Light')
  await click('Save settings')
  await see('Settings saved.')
  await click('My Computer')
  await see('Unavailable')
  for (const width of [1920, 1600, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 })
    await fits()
  }
  await click('Home')
  await fits()
  await snap('small')
  await click('Settings')
  await click('Reopen setup')
  await click('Skip setup')
  await click('History')
  await see('Repeated route')
  const damaged = JSON.parse(await history())
  damaged.comparisons[0].a = ['missing']
  await page.evaluate(
    (value) => window.localStorage.setItem('framebridge-v1', value),
    JSON.stringify(damaged),
  )
  await page.reload()
  await see('History could not be opened')
  await click('Continue without saving')
  await click('Analyze')
  await page.getByLabel('Game name').fill('Temporary')
  await files('fps\n50\n65')
  await click('Analyze performance')
  await see('Technical details')
  await see('Temporary session')
  assert.equal(await history(), JSON.stringify(damaged))
  // Exercise the visibility lifecycle with a controlled desktop IPC response.
  await page.addInitScript(() => {
    window.isTauri = true
    window.samples = 0
    window.baselines = []
    window.__TAURI_INTERNALS__ = {
      invoke(command, args) {
        if (command === 'workspace') return null
        if (command === 'detect' && window.sessionStorage.getItem('windows'))
          return {
            platform: 'Windows',
            notice: 'Benchmark analysis only.',
            specs: {},
            live: false,
            capabilities: [],
          }
        if (command === 'detect')
          return {
            live: true,
            platform: 'Test device',
            notice: '',
            specs: Object.fromEntries(Array.from({ length: 24 }, (_, i) => ['Field ' + i, 'Example'])),
            capabilities: ['CPU'],
          }
        if (command === 'hardware_check')
          return new Promise((resolve) => {
            window.finishCheck = () =>
              resolve(Array(15).fill({ 'GPU usage (card 1)': '98%', 'Busiest logical CPU': '70%' }))
            window.cancelCheck = () => resolve([])
          })
        if (command === 'cancel_check') return window.cancelCheck()
        if (command === 'sample') {
          window.baselines.push(args.reset)
          if (window.deferSample) {
            window.deferSample = false
            return new Promise((resolve) => {
              window.finishSample = () => resolve({ CPU: 'Stale reply' })
            })
          }
          if (window.failSample) {
            window.failSample = false
            throw Error('Temporary sensor error')
          }
          return {
            CPU: 'Sample ' + ++window.samples,
            'GPU monitoring (card 1)': 'Waiting for device to wake',
            'GPU usage (card 1)': 'Unavailable',
            'Graphics thermal counter (card 2)': '513 ticks',
          }
        }
        throw Error('Unexpected command')
      },
    }
  })
  await page.reload()
  await click('Skip setup')
  await page.setViewportSize({ width: 1240, height: 810 })
  await click('My Computer')
  await see('Sample 1')
  const visibility = (state) =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'visibilityState', { value, configurable: true })
      document.dispatchEvent(new window.Event('visibilitychange'))
    }, state)
  await visibility('hidden')
  await page.waitForTimeout(2250)
  assert.equal(await page.evaluate(() => window.samples), 1)
  await visibility('visible')
  await page.getByText('Sample 2', { exact: true }).waitFor({ timeout: 650 })
  await see('Sample 3')
  assert.deepEqual(await page.evaluate(() => window.baselines), [true, true, false])
  await click('Pause monitoring')
  await see('Showing the last readings')
  await page.waitForTimeout(2200)
  assert.equal(await page.evaluate(() => window.samples), 3)
  await click('Resume monitoring')
  await see('Sample 4')
  assert.equal(await page.evaluate(() => window.baselines.at(-1)), true)
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
  await page.waitForTimeout(2250)
  assert.equal(await page.evaluate(() => window.samples), 4)
  await page.evaluate(() => window.scrollTo(0, 0))
  await see('Sample 5')
  await see('Waiting for device to wake')
  await fits()
  await snap('sensors')
  await click('Pause monitoring')
  await page.evaluate(() => {
    window.deferSample = true
  })
  await click('Resume monitoring')
  await page.waitForFunction(() => !!window.finishSample)
  await visibility('hidden')
  await visibility('visible')
  await page.evaluate(() => {
    window.failSample = true
    window.finishSample()
  })
  await see('Could not read hardware sensors')
  assert.equal(await page.getByText('Stale reply').count(), 0)
  await see('Sample 6')
  assert.deepEqual(await page.evaluate(() => window.baselines.slice(-3)), [true, true, true])
  await click('Home')
  await page.waitForTimeout(2250)
  assert.equal(await page.evaluate(() => window.samples), 6)
  await click('My Computer')
  await click('Start 30-second check')
  await click('Home')
  await see('Hardware check running')
  await page.evaluate(() => window.finishCheck())
  await click('My Computer')
  await see('15/15 at or above 95%')
  await see('Test one lower resolution')
  await click('Start 30-second check')
  await click('Cancel check')
  await see('Hardware check cancelled')
  await click('Analyze')
  await page.getByLabel('Game name').fill('Need for Speed Heat')
  await files('fps,gpu_load,gpu_power\n' + Array(40).fill('54.74,79.79,0').join('\n'))
  await click('Analyze performance')
  await see('Recommended settings')
  const setting = page.getByLabel('Resolution Scale in this run')
  await see('Resolution Scale · Next run')
  assert.equal(await setting.inputValue(), '')
  assert.equal(await page.locator('.setting-row strong').innerText(), '90%')
  await setting.selectOption('90%')
  await page.locator('.setting-row strong', { hasText: '80%' }).waitFor()
  await setting.selectOption('100%')
  await page.locator('.setting-row strong', { hasText: '90%' }).waitFor()
  await see('same car')
  await see('GPU power 0/40')
  await see('100% of samples')
  await see('Shadow Quality on Low')
  await page.locator('.tuning').screenshot({ path: '.test/recommended.png' })
  await snap('heat-test')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForFunction(
    () => document.querySelector('.recharts-wrapper')?.getBoundingClientRect().width < window.innerWidth,
  )
  await fits()
  await page.locator('.tuning').screenshot({ path: '.test/recommended-narrow.png' })
  await page.setViewportSize({ width: 1240, height: 810 })
  await click('New analysis')
  await page.getByLabel('Game name').fill('Need for Speed Heat')
  await files('fps,gpu_load\n' + Array(40).fill('55,80').join('\n'))
  await click('Analyze performance')
  await setting.selectOption('90%')
  await click('Compare with another benchmark')
  await see('Resolution Scale · 100% → 90%')
  await see('No clear winner')
  await page.evaluate(() => window.sessionStorage.setItem('windows', 'true'))
  await page.reload()
  await see('Windows benchmark analysis')
  await click('Skip setup')
  await see('Windows · Benchmark analysis only')
  await click('My Computer')
  await see('Live hardware readings are unavailable')
  assert.deepEqual(errors, [])
  console.log(
    'Onboarding, keyboard, navigation, demo isolation, comparison, invalid and valid import, HTML download, persistence and viewport checks passed.',
  )
} finally {
  await browser.close()
  await server.close()
}
