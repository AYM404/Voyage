// Package the same production assets for local file use on systems without Tauri.
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
const text = (path) => readFile('dist' + path, 'utf8')
async function uri(path, type) {
  const bytes = await readFile('dist' + path)
  return 'data:' + type + ';base64,' + bytes.toString('base64')
}
let html = await text('/index.html')
const script = html.match(/<script [^>]*src="([^"]+)"[^>]*><\/script>/)
const link = html.match(/<link rel="stylesheet" [^>]*href="([^"]+)"[^>]*>/)
assert(script && link)
const logo = await uri('/mark.svg', 'image/svg+xml')
let js = await text(script[1])
let css = await text(link[1])
const worker = js.match(/\/assets\/analyze\.worker-[\w-]+\.js/)
assert(worker)
js = js.replaceAll(worker[0], await uri(worker[0], 'text/javascript')).replaceAll('/mark.svg', logo)
css = css.replaceAll('/pass.svg', await uri('/pass.svg', 'image/svg+xml'))
for (const file of new Set(css.match(/\/assets\/[\w-]+\.woff2/g))) {
  css = css.replaceAll(file, await uri(file, 'font/woff2'))
}
html = html
  .replaceAll('/mark.svg', logo)
  .replace(
    script[0],
    () => '<script type="module">' + js.replaceAll(/<\/script/gi, '<\\/script') + '</script>',
  )
  .replace(link[0], () => '<style>' + css + '</style>')
await mkdir('release', { recursive: true })
await writeFile('release/Voyage.html', html)
