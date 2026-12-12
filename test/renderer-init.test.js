const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')
const vm = require('node:vm')

const libDir = path.join(__dirname, '..', 'lib')
const source = fs.readFileSync(path.join(libDir, 'service', 'renderer.js'), 'utf8')
const exported = {}
vm.runInNewContext('(function(require, exports) {' + source + '\n})', {
  console,
  Buffer,
  // init() locates resources/ relative to __dirname
  __dirname: path.join(libDir, 'service'),
})(
  (module) => {
    if (module === 'koishi') return { Service: class {} }
    if (module === 'fs') return fs
    if (module === 'path') return path
    if (module === 'nunjucks' || module === '../utils' || module === '../skins') return {}
    throw new Error(`Unexpected module: ${module}`)
  },
  exported,
)
const { RendererService } = exported

// Mimics a Koishi baseDir that has never run the plugin before.
function createService(t, skin) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'group-analysis-renderer-'))
  t.after(() => fs.rmSync(baseDir, { recursive: true, force: true }))
  const pages = []
  const service = Object.create(RendererService.prototype)
  service.config = { skin }
  service.templateDir = path.join(baseDir, 'data', 'group_analysis')
  service.ctx = {
    logger: { info() {}, warn() {}, error() {} },
    puppeteer: {
      async page() {
        return { async goto(url) { pages.push(url) }, close() {} }
      },
    },
    setTimeout() {},
  }
  return { service, dataDir: service.templateDir, pages }
}

test('init succeeds on a fresh install and copies the skin templates', async (t) => {
  const { service, dataDir, pages } = createService(t, 'md3')

  await service.init()

  assert.deepEqual(
    fs.readdirSync(path.join(dataDir, 'md3')).sort(),
    ['css', 'template_group.html', 'template_user.html'],
  )
  assert.ok(fs.existsSync(path.join(dataDir, 'original')))
  assert.equal(pages.length, 1)
})

test('init succeeds for an original skin on a fresh install', async (t) => {
  const { service, dataDir } = createService(t, 'atri')

  await service.init()

  assert.ok(fs.existsSync(path.join(dataDir, 'original', 'atri', 'html_template.html')))
  assert.ok(fs.existsSync(path.join(dataDir, 'original', 'atri', 'emptyHtml.html')))
})

test('init keeps working when the skin directory already exists', async (t) => {
  const { service, dataDir } = createService(t, 'md3')
  fs.mkdirSync(path.join(dataDir, 'md3'), { recursive: true })

  await service.init()

  assert.ok(fs.existsSync(path.join(dataDir, 'md3', 'template_group.html')))
})
