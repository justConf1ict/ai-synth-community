import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import ts from 'typescript'
import { build } from 'vite'

const frontend = new URL('../', import.meta.url)
const services = new URL('../backend/src/main/scala/services/', frontend)
const read = url => readFile(url, 'utf8')

test('the typed contract compiles and exposes all operations from the Scala decoder', async () => {
  const configFile = fileURLToPath(new URL('tsconfig.json', frontend))
  const { config } = ts.readConfigFile(configFile, ts.sys.readFile)
  const { fileNames, options } = ts.parseJsonConfigFileContent(
    { ...config, include: ['src/apis', 'src/objects'] }, ts.sys, fileURLToPath(frontend),
  )
  const program = ts.createProgram(fileNames, options)
  const diagnostics = ts.getPreEmitDiagnostics(program)
  assert.deepEqual(diagnostics.map(d => ts.flattenDiagnosticMessageText(d.messageText, '\n')), [])

  const operations = program.getSourceFiles().find(f => f.fileName.endsWith('/synth/operations.ts'))
  const alias = operations.statements.find(s => ts.isTypeAliasDeclaration(s) && s.name.text === 'PatchOp')
  const checker = program.getTypeChecker()
  const discriminant = checker.getTypeOfPropertyOfType(checker.getTypeFromTypeNode(alias.type), 'op')
  const actual = discriminant.types.map(t => t.value)
  const decoder = await read(new URL('synth/utils/PatchOpDecoder.scala', services))
  const expected = [...decoder.matchAll(/^\s*case "(\w+)" =>/gm)].map(([, name]) => name)
  assert.deepEqual(actual.sort(), expected.sort())
})

async function registeredRoutes() {
  const router = await read(new URL('system/routes/ApiRouter.scala', services))
  const dispatcher = await read(new URL('system/api/APIMessageRouter.scala', services))
  const direct = [...router.matchAll(/case\s+(\w+)\s+->\s+Root\s*\/\s*"api"\s*\/\s*"(\w+)"/g)]
  const registered = direct.map(([, method, route]) => ({ group: 'system', method, route, token: false }))
  const method = dispatcher.match(/case req @ (\w+) -> Root \/ "api" \/ apiName/)[1]

  for (const [, groupName] of router.matchAll(/(\w+)Routes\.apiMessages/g)) {
    const group = groupName.toLowerCase()
    const registry = await read(new URL(`${group}/routes/${groupName}Routes.scala`, services))
    const entries = [...registry.matchAll(/\b(apiWithToken|noRequest|api)\[(\w+)Message,/g)]
    assert.ok(entries.length, `No registered messages found for ${group}`)
    for (const [, kind, name] of entries) {
      registered.push({ group, method, route: name.toLowerCase(), token: kind === 'apiWithToken' })
    }
  }
  return registered
}

test('every public Scala route has one client in its own service with matching method and token handling', async t => {
  const expected = await registeredRoutes()
  const apiRoot = new URL('src/apis/', frontend)
  const groups = (await readdir(apiRoot, { withFileTypes: true })).filter(entry => entry.isDirectory())
  assert.deepEqual(groups.map(g => g.name).sort(), [...new Set(expected.map(r => r.group))].sort())

  // Use the minified client in memory. This also catches naming schemes that fail in production.
  const output = await build({
    configFile: false, logLevel: 'silent',
    build: { write: false, minify: true, lib: {
      entry: fileURLToPath(new URL('index.ts', apiRoot)), formats: ['es'], fileName: 'apis',
    } },
  })
  const [{ code }] = output[0].output
  const callers = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))
  const credentials = { userId: 'user-id', username: 'student', userToken: 'test-token' }
  t.mock.method(globalThis, 'fetch', async () => Response.json({}))
  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => JSON.stringify(credentials) } })
  t.after(() => {
    if (oldStorage) Object.defineProperty(globalThis, 'localStorage', oldStorage)
    else delete globalThis.localStorage
  })
  const actual = []
  const publicCallers = []
  for (const { name: group } of groups) {
    for (const file of await readdir(new URL(group + '/', apiRoot))) {
      const name = file.replace(/\.ts$/, '')
      assert.match(name, /API$/)
      publicCallers.push(name)
      await new callers[name]().send()
      const count = fetch.mock.callCount()
      const [path, init] = fetch.mock.calls[count - 1].arguments
      const body = init?.body ? JSON.parse(init.body) : {}
      assert.match(path, /^\/api\/[a-z]+$/)
      assert.equal(body.userId, undefined)
      actual.push({ group, method: init?.method ?? 'GET', route: path.slice(5), token: body.userToken === credentials.userToken })
    }
  }
  assert.deepEqual(Object.keys(callers).sort(), publicCallers.sort())
  const byName = (a, b) => a.route.localeCompare(b.route)
  assert.deepEqual(actual.sort(byName), expected.sort(byName))
})
