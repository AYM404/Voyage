import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const read = (path) => readFileSync(path, 'utf8')
const pkg = JSON.parse(read('package.json'))
const lock = JSON.parse(read('package-lock.json'))
const config = JSON.parse(read('src-tauri/tauri.conf.json'))
const version = pkg.version
const tag = 'v' + version
const task = process.argv[2]
assert.match(version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/)
assert.equal(pkg.name, 'voyage')
assert.equal(config.productName, 'Voyage')
for (const v of [
  config.version,
  lock.version,
  lock.packages[''].version,
  read('src/setup.tsx').match(/Voyage · ([\d.]+)<\/h2>/)?.[1],
  read('src-tauri/Cargo.toml').match(/^\[package\]\s+name = "voyage"\s+version = "([^"]+)"/m)?.[1],
  read('src-tauri/Cargo.lock').match(/\[\[package\]\]\s+name = "voyage"\s+version = "([^"]+)"/)?.[1],
]) {
  assert.equal(v, version, 'Version mismatch across Settings, package manifests and lockfiles')
}
const ref = process.argv[3] || process.env.GITHUB_REF || ''
if (ref.startsWith('refs/tags/'))
  assert.equal(ref, 'refs/tags/' + tag, 'Release tag must match package version')
console.log('Voyage', tag)
const base = 'Voyage_' + version
const linux = [base + '_amd64.deb', base + '_amd64.AppImage']
const windows = [base + '_x64-setup.exe']
const extras = ['Voyage.html', 'Frontend-notices.txt', 'THIRD_PARTY_NOTICES.md', 'INSTALL.md']
const expected = [...linux, ...windows, ...extras].sort()

function notices() {
  const texts = ['Frontend package notices']
  for (const [path, meta] of Object.entries(lock.packages)) {
    if (!path || meta.dev || meta.optional) continue
    const licenses = readdirSync(path)
      .filter((n) => /^licen[cs]e/i.test(n))
      .sort()
    assert(licenses.length, 'Missing license for ' + path)
    for (const name of licenses)
      texts.push(path + ' ' + meta.version + ' ' + meta.license + '\n' + read(join(path, name)).trim())
  }
  writeFileSync('release/Frontend-notices.txt', texts.join('\n\n') + '\n')
}

function checksums(dir, strict) {
  if (strict)
    assert.deepEqual(
      readdirSync(dir)
        .filter((n) => n !== 'SHA256SUMS')
        .sort(),
      expected,
      'Unexpected or missing assets',
    )
  const rows = expected.map((name) => {
    const file = join(dir, name)
    assert(statSync(file).isFile() && statSync(file).size > 0, 'Empty or invalid asset ' + name)
    const data = readFileSync(file)
    if (name.endsWith('.exe')) assert.equal(data.subarray(0, 2).toString(), 'MZ')
    if (name.endsWith('.deb')) assert.equal(data.subarray(0, 8).toString(), '!<arch>\n')
    if (name.endsWith('.AppImage')) assert.equal(data.subarray(0, 4).toString(), '\x7fELF')
    return createHash('sha256').update(data).digest('hex') + '  ' + name
  })
  writeFileSync(join(dir, 'SHA256SUMS'), rows.join('\n') + '\n')
  console.log(rows.join('\n'))
}

if (task === 'linux' || task === 'windows') {
  const dir = join('artifacts', task)
  mkdirSync(dir, { recursive: true })
  for (const file of task === 'linux' ? linux : windows) {
    const type = file.endsWith('.deb') ? 'deb' : file.endsWith('.exe') ? 'nsis' : 'appimage'
    const path = join(process.env.CARGO_TARGET_DIR || 'src-tauri/target', 'release', 'bundle', type, file)
    copyFileSync(path, join(dir, file))
  }
  if (task === 'linux') {
    notices()
    for (const name of extras)
      copyFileSync(name.endsWith('.md') ? name : join('release', name), join(dir, name))
  }
} else if (task === 'combine') {
  checksums('artifacts/combined', true)
} else if (task === 'local') {
  notices()
  for (const name of extras.filter((n) => n.endsWith('.md'))) copyFileSync(name, join('release', name))
  checksums('release', true)
} else assert.equal(task, 'check', 'Use check, linux, windows, combine or local')
