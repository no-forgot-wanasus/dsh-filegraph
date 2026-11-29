// 交互测试（需要 jsdom）：输入 / 输出 节点（只有一侧接口的端点节点）
//   1) 空白右键菜单有「添加输入节点 / 添加输出节点」，点了 POST /filegraph/node 带 kind
//   2) 输入/输出节点能右键重命名（不再被当成组输入/组输出保留节点跳过）
// 用法：node tests/interaction-io-nodes.mjs "<react 所在 node_modules 目录>"
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const reactDir = process.argv[2]
const requireFrom = createRequire(path.join(reactDir, 'noop.js'))
const { JSDOM } = requireFrom('jsdom')

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { pretendToBeVisual: true })
const { window } = dom
global.window = window
global.document = window.document
Object.defineProperty(global, 'navigator', { value: window.navigator, configurable: true })
global.HTMLElement = window.HTMLElement
global.Element = window.Element
global.Node = window.Node
global.SVGElement = window.SVGElement
global.Event = window.Event
global.MouseEvent = window.MouseEvent
global.KeyboardEvent = window.KeyboardEvent

const React = requireFrom('react')
const { createRoot } = requireFrom('react-dom/client')
const { act } = requireFrom('react-dom/test-utils')

const fixture = {
  ok: true,
  active: { root: 'D:\\demo', graphFile: 'D:\\demo\\graph.json', updatedAt: 1, nodeCount: 3 },
  settings: { graphFile: 'D:\\demo\\graph.json', drawioFile: 'D:\\demo\\x.drawio' },
  nodes: [],
  windows: [],
  sources: [],
  edges: [],
  flowNodes: [
    { id: 'n1', name: '输入', kind: 'input' },
    { id: 'n2', name: '预处理', kind: 'node' },
    { id: 'n3', name: '输出', kind: 'output' },
    { id: 'nG', name: '节点组 1', kind: 'group' },
  ],
  flows: [
    { id: 'fe1', fromId: 'n1', toId: 'n2', fromPort: 0, toPort: 0, verb: '文本' },
    { id: 'fe2', fromId: 'n2', toId: 'n3', fromPort: 0, toPort: 0, verb: '文本' },
  ],
  flowPositions: { n1: { x: 60, y: 100 }, n2: { x: 300, y: 100 }, n3: { x: 540, y: 100 }, nG: { x: 300, y: 300 } },
  drags: {},
  nodeNotes: {},
  groups: {
    nG: {
      id: 'nG',
      name: '节点组 1',
      note: '',
      inputs: ['输入'],
      outputs: ['输出'],
      nodes: [
        { id: 'gin', name: '组输入', kind: 'input', x: 0, y: 60, inputs: [], outputs: ['输入'] },
        { id: 'gA', name: 'A', kind: 'node', x: 240, y: 40, inputs: ['输入'], outputs: ['输出'] },
        { id: 'gout', name: '组输出', kind: 'output', x: 620, y: 60, inputs: ['输出'], outputs: [] },
      ],
      flows: [],
      notes: {},
      view: {},
    },
  },
  positions: {},
  projects: [],
}

const posts = []
const fetchStub = (url, init) => {
  const body = init && init.body ? JSON.parse(init.body) : null
  if (init && init.method === 'POST') posts.push({ url, body })
  // 模拟「已经重载过的新宿主」：/filegraph/node 会按 kind 建出单侧接口的节点
  let payload = fixture
  if (url === '/filegraph/node' && body && body.kind) {
    payload = {
      ...fixture,
      added: 'nAuto',
      flowNodes: [...fixture.flowNodes, { id: 'nAuto', name: body.kind === 'input' ? '输入' : '输出', kind: body.kind }],
    }
  }
  return Promise.resolve({
    text: () => Promise.resolve(JSON.stringify(payload)),
    json: () => Promise.resolve(payload),
  })
}
window.fetch = fetchStub
global.fetch = fetchStub
window.__FIXTURE__ = fixture

const src = fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  .replace('      open: false,', '      open: true,')
  .replace('      data: null,', '      data: window.__FIXTURE__ || null,')
const factoryStore = {}
window.__ModuleLoader__ = { load: (def) => { factoryStore.def = def } }
new Function('window', 'fetch', src)(window, fetchStub)
const mod = factoryStore.def.factory((n) => {
  if (n === 'react') return React
  throw new Error('require ' + n)
})
const comps = {}
mod.apply({ effect: (f) => f(), slots: { inject: (n, f) => f(), register: (spec, c) => { comps[spec.id] = c } } })

const root = createRoot(document.getElementById('root'))
act(() => { root.render(React.createElement(comps['dsh-filegraph:panel'], {})) })

const fail = []
const check = (name, ok) => { console.log((ok ? 'OK   ' : 'FAIL ') + name); if (!ok) fail.push(name) }
const byText = (tag, text) => [...document.querySelectorAll(tag)].find((el) => el.textContent === text)
const menuTexts = () => [...document.querySelectorAll('button')].map((el) => el.textContent)
const canvasSvg = () => document.querySelector('svg[viewBox]')

check('输入/输出 节点渲染出来了', !!byText('text', '输入') && !!byText('text', '输出'))

// 空白右键 → 两个新入口
act(() => { canvasSvg().dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 500, clientY: 320 })) })
check('空白菜单有「添加输入节点」', menuTexts().includes('添加输入节点'))
check('空白菜单有「添加输出节点」', menuTexts().includes('添加输出节点'))
const addOut = [...document.querySelectorAll('button')].find((el) => el.textContent === '添加输出节点')
if (addOut) act(() => { addOut.dispatchEvent(new window.MouseEvent('click', { bubbles: true })) })
await new Promise((r) => setTimeout(r, 40))
const nodePost = posts.filter((p) => p.url === '/filegraph/node').pop()
check('点「添加输出节点」POST 带 kind=output', !!(nodePost && nodePost.body && nodePost.body.kind === 'output'))
check('新宿主认 kind 时不会回滚删除', !posts.some((p) => p.url === '/filegraph/remove-node'))

// 输入节点右键：能重命名，不出现「打开节点组」
act(() => { byText('text', '输入').closest('g').dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true, clientX: 200, clientY: 150 })) })
check('输入节点右键有「重命名」', menuTexts().includes('重命名'))
check('输入节点不被当成节点组', !menuTexts().includes('打开节点组'))
const rename = [...document.querySelectorAll('button')].find((el) => el.textContent === '重命名')
if (rename) act(() => { rename.dispatchEvent(new window.MouseEvent('click', { bubbles: true })) })
check('改名条针对输入节点', document.body.textContent.includes('节点「输入」改名为'))

// 节点组里面也能加：进组 → 空白右键 → 添加输入节点 → 组数据里多一个 kind=input 的节点
act(() => { byText('text', '节点组 1').closest('g').dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true, clientX: 200, clientY: 150 })) })
const enterGroup = [...document.querySelectorAll('button')].find((el) => el.textContent === '打开节点组')
check('组节点右键有「打开节点组」', !!enterGroup)
if (enterGroup) act(() => { enterGroup.dispatchEvent(new window.MouseEvent('click', { bubbles: true })) })
check('已进组', !!byText('text', '组输入'))

posts.length = 0
act(() => { canvasSvg().dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 520, clientY: 320 })) })
check('组内空白菜单有「添加输入节点」', menuTexts().includes('添加输入节点'))
check('组内空白菜单有「添加输出节点」', menuTexts().includes('添加输出节点'))
const addIn = [...document.querySelectorAll('button')].find((el) => el.textContent === '添加输入节点')
if (addIn) act(() => { addIn.dispatchEvent(new window.MouseEvent('click', { bubbles: true })) })
await new Promise((r) => setTimeout(r, 40))
const groupSave = posts.filter((p) => p.url === '/filegraph/group' && p.body && p.body.action === 'save').pop()
const added = groupSave ? (groupSave.body.data.nodes || []).find((node) => node.kind === 'input' && node.id !== 'gin') : null
check('组内加输入节点写进了组数据', !!added)
check('组内输入节点只有输出口', !!(added && added.inputs.length === 0 && added.outputs.length > 0))

console.log(fail.length === 0 ? 'ALL OK' : 'FAILED: ' + fail.join(' / '))
process.exit(fail.length === 0 ? 0 : 1)
