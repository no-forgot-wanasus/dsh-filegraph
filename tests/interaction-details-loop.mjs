// 交互测试（需要 jsdom）：详情栏「输出（到哪去）」按同名节点补显示
// 组/画布里有个断头节点（同名节点在它上游、且有出线）：选中断头节点，
// 详情栏要把上游同名节点的输出信息显示出来；只显示，不建关系、不写盘。
// 用法：node tests/interaction-details-loop.mjs "<react 所在 node_modules 目录>"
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
  active: { root: 'D:\\demo', graphFile: 'D:\\demo\\graph.json', updatedAt: 1, nodeCount: 5 },
  settings: { graphFile: 'D:\\demo\\graph.json', drawioFile: 'D:\\demo\\x.drawio' },
  nodes: [],
  windows: [],
  sources: [],
  edges: [],
  flowNodes: [
    { id: 'nA', name: '逻辑判断', kind: 'node' },
    { id: 'nB', name: '使用工具', kind: 'node' },
    { id: 'nC', name: '逻辑判断', kind: 'node' },
    { id: 'nD', name: '使用工具', kind: 'node' },
    { id: 'nE', name: '组织对话', kind: 'node' },
  ],
  flows: [
    { id: 'e1', fromId: 'nA', toId: 'nB', fromPort: 0, toPort: 0, verb: '' },
    { id: 'e2', fromId: 'nB', toId: 'nC', fromPort: 0, toPort: 0, verb: '' },
    { id: 'e3', fromId: 'nC', toId: 'nD', fromPort: 0, toPort: 0, verb: '不通过' },
    { id: 'e4', fromId: 'nC', toId: 'nE', fromPort: 0, toPort: 0, verb: '通过' },
  ],
  flowPositions: {
    nA: { x: 60, y: 100 }, nB: { x: 300, y: 60 }, nC: { x: 540, y: 100 }, nD: { x: 780, y: 60 }, nE: { x: 780, y: 180 },
  },
  drags: {},
  nodeNotes: {},
  groups: {},
  positions: {},
  projects: [],
}

const posts = []
const fetchStub = (url, init) => {
  const body = init && init.body ? JSON.parse(init.body) : null
  if (init && init.method === 'POST') posts.push({ url, body })
  return Promise.resolve({ text: () => Promise.resolve(JSON.stringify(fixture)), json: () => Promise.resolve(fixture) })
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
const bodyText = () => document.body.textContent

// 选中断头节点 使用工具（第二个同名节点，nD → DOM 里是第 2 个「使用工具」）
const targets = [...document.querySelectorAll('text')].filter((el) => el.textContent === '使用工具')
check('两个同名「使用工具」都在画布上', targets.length === 2)
const deadEnd = targets[1].closest('g')
act(() => { deadEnd.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, clientX: 780, clientY: 60 })) })
act(() => { window.dispatchEvent(new window.MouseEvent('pointerup', { bubbles: true, clientX: 780, clientY: 60 })) })

const text = bodyText()
check('详情栏有输入：← 逻辑判断（不通过）', text.includes('← 逻辑判断（不通过）'))
check('详情栏输出不再是（无），补显示 → 逻辑判断', text.includes('→ 逻辑判断'))
check('没有建立任何关系/写盘', posts.length === 0)

console.log(fail.length === 0 ? 'ALL OK' : 'FAILED: ' + fail.join(' / '))
process.exit(fail.length === 0 ? 0 : 1)
