import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../backend/src/main/scala/services/', import.meta.url))
const files = (await readdir(root, { recursive: true }))
  .filter(path => path.endsWith('.scala'))
  .map(path => join(root, path))

test('each public response type owns both JSON directions', async () => {
  let checked = 0
  for (const file of files) {
    const path = relative(root, file)
    const [, folder, group, name] = path.split(sep)
    if (folder !== 'objects' || group !== 'apiTypes') continue
    const type = name.replace(/\.scala$/, '')
    const source = await readFile(file, 'utf8')
    assert.ok(source.includes('object ' + type + ':'), path)
    for (const kind of ['Encoder', 'Decoder']) {
      assert.ok(source.includes('given ' + kind + '[' + type + ']') ||
        source.includes('given Codec.AsObject[' + type + ']'), path + ' is missing ' + kind)
    }
    checked++
  }
  assert.ok(checked > 0)
})

test('each business message has its own plan and service-local helpers', async () => {
  let messages = 0
  for (const file of files) {
    const path = relative(root, file)
    const [service, folder, name] = path.split(sep)
    const source = await readFile(file, 'utf8')
    for (const [, owner] of source.matchAll(/\bservices\.(\w+)\.utils\./g)) {
      assert.equal(owner, service, `${path} uses another service's helper`)
    }
    if (folder === 'utils') {
      assert.doesNotMatch(source, /^  def /m, `${path} must scope its helper methods to ${service}`)
    }
    if (folder === 'objects') {
      assert.doesNotMatch(source, /import (?:java\.sql|services\.\w+\.(?:tables|api|routes))\./, path)
    }
    if (service === 'system') continue
    assert.ok(['api', 'objects', 'routes', 'tables', 'utils'].includes(folder), path)
    if (folder !== 'api') continue
    messages++
    const declarations = [...source.matchAll(/^final case class (\w+Message)\(/gm)]
    assert.equal(declarations.length, 1, path)
    assert.equal(name, declarations[0][1] + '.scala')
    assert.match(source, /extends (?:API|APIWithToken|NoRequest)Message\[/, path)
    assert.match(source, /def plan\(connection: Connection\): IO\[/, path)
    assert.doesNotMatch(source, /def execute\(|\.prepareStatement\(/, path)
    if (source.includes('APIWithTokenMessage[')) {
      assert.match(source, /userId: UserId/, path)
      assert.doesNotMatch(source, /userToken:/, path)
    }
  }
  assert.ok(messages > 0)
})

test('table code owns statement execution, private SQL and its initializer', async () => {
  let tables = 0
  for (const file of files) {
    const path = relative(root, file)
    const [, folder, table, name] = path.split(sep)
    const source = await readFile(file, 'utf8')
    if (folder !== 'tables') {
      assert.doesNotMatch(source, /\.prepareStatement\(|\.createStatement\(/, path)
      continue
    }
    assert.ok([table + '.scala', table + 'Initializer.scala'].includes(name), path)
    if (name.endsWith('Initializer.scala')) continue
    tables++
    assert.ok(files.includes(file.replace(/\.scala$/, 'Initializer.scala')), path)
    assert.doesNotMatch(source, /^  val \w+Sql\b/m, path)
    for (const match of source.matchAll(/^  def (\w+)\(connection: Connection[^)]*\): IO\[/gm)) {
      const sql = source.slice(0, match.index).match(/private val (\w+)Sql\b/g)
      assert.ok(sql?.length, `${path} must define private SQL before ${match[1]}`)
    }
  }
  assert.ok(tables > 0)
})
