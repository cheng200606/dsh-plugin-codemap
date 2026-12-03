import { strict as assert } from 'node:assert'
import { cpus, platform } from 'node:os'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// A deterministic memory provider isolates the cost of scanning, indexing and rendering.
const root = resolve('codemap-benchmark').replaceAll('\\', '/')
function fixture() {
  const files = new Map()
  const directories = new Map([[root, new Map()]])
  function put(path, body) {
    const parent = dirname(path).replaceAll('\\', '/')
    if (!directories.has(parent)) {
      put(parent, null)
      directories.set(parent, new Map())
    }
    directories.get(parent).set(path.slice(parent.length + 1), {
      name: path.slice(parent.length + 1), type: body === null ? 'directory' : 'file',
      size: body === null ? 0 : Buffer.byteLength(body),
    })
    if (body !== null) files.set(path, body)
  }
  for (let dir = 0; dir < 100; dir++) {
    for (let i = 0; i < 200; i++) put(root + '/module' + dir + '/file' + i + '.js', 'export function f' + i + '() { return ' + dir + ' }\n')
  }
  return {
    resolve: path => path, processPath: path => path,
    stat: path => directories.has(path) ? { type: 'directory' } : files.has(path) ? { type: 'file', size: Buffer.byteLength(files.get(path)) } : null,
    listDir: path => [...directories.get(path).values()],
    readText: path => files.get(path), writeText: put,
  }
}

console.log(process.version, platform(), cpus()[0].model)
for (const checkout of process.argv.slice(2)) {
  const { CodeMapService } = await import(pathToFileURL(resolve(checkout, 'index.js')))
  const times = []
  for (let i = 0; i < 6; i++) {
    const fs = fixture()
    const service = new CodeMapService({ fs }, { maxFiles: 21000 })
    const start = performance.now()
    const result = await service.generate({ root })
    const duration = Math.round(performance.now() - start)
    assert.equal(result.pagesFailed, 0)
    const meta = JSON.parse(fs.readText(root + '/.dsh/codemap/meta/codemap.json'))
    assert.equal(meta.repo.fileCount, 20000)
    if (i) times.push(duration)
  }
  const sorted = [...times].sort((a,b) => a-b)
  console.log(checkout, { samplesMs: times, p50: sorted[2], p95: sorted[4] })
}
