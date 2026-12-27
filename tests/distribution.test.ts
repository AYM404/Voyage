import { it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { version } from '../package.json'

const tool = resolve('scripts/distribution.mjs')
const tag = 'refs/tags/v' + version
function run(task: string, ref = tag, cwd = process.cwd()) {
  return spawnSync(process.execPath, [tool, task, ref], { cwd, encoding: 'utf8' })
}

it('accepts the current release and rejects mismatched tags', () => {
  expect(run('check').status).toBe(0)
  const mismatch = run('check', tag + '-unreviewed')
  expect(mismatch.status).not.toBe(0)
  expect(mismatch.stderr).toMatch(/Release tag must match/)
})

it('refuses an incomplete, malformed or unexpected asset set and hashes valid inputs', () => {
  mkdirSync('.test', { recursive: true })
  const root = mkdtempSync('.test/distribution-')
  for (const dir of ['src', 'src-tauri', 'artifacts/combined'])
    mkdirSync(join(root, dir), { recursive: true })
  for (const file of [
    'package.json',
    'package-lock.json',
    'src/setup.tsx',
    'src-tauri/tauri.conf.json',
    'src-tauri/Cargo.toml',
    'src-tauri/Cargo.lock',
  ])
    copyFileSync(file, join(root, file))
  const output = join(root, 'artifacts/combined')
  const file = (name: string, content: string) => writeFileSync(join(output, name), content)
  const check = () => run('combine', tag, root)
  const base = 'Voyage_' + version
  file(base + '_amd64.deb', '!<arch>\n')
  file(base + '_amd64.AppImage', '\x7fELF')
  for (const name of ['Voyage.html', 'Frontend-notices.txt', 'THIRD_PARTY_NOTICES.md', 'INSTALL.md'])
    file(name, 'abc')
  expect(check().stderr).toContain('Unexpected or missing assets')
  const exe = base + '_x64-setup.exe'
  file(exe, 'bad')
  expect(check().status).not.toBe(0)
  file(exe, 'MZ')
  expect(check().status).toBe(0)
  expect(readFileSync(join(output, 'SHA256SUMS'), 'utf8')).toContain(
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad  Voyage.html',
  )
  file('stale.exe', 'abc')
  expect(check().stderr).toContain('Unexpected or missing assets')
})
