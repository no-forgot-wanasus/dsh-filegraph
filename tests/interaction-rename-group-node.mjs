// 交互测试（需要 jsdom）：进节点组 → 右键组内节点 → 重命名 → 回车
// 期望：POST /filegraph/group {action:'save'}，且组数据里该节点 name 已更新。
// 用法：node tests/interaction-rename-group-node.mjs "<react 所在 node_modules 目录>"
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

const groupId = 'n3'
const fixture = {
  ok: true,
  active: { root: 'D:\\demo', graphFile: 'D:\\demo\\graph.json', updatedAt: 1, nodeCount: 3 },
  settings: { graphFile: 'D:\\demo\\graph.json', drawioFile: 'D:\\demo\\x.drawio' },
  nodes: [],
  windows: [],
  sources: [],
  edges: [],
  flowNodes: [
    { id: 'n1', name: '看', kind: 'node' },
    { id: 'n2', name: '打开 .drawio', kind: 'node' },
    { id: groupId, name: '节点组 1', kind: 'group' },
  ],
  flows: [{ id: 'fe1', fromId: 'n1', toId: 'n2', fromPort: 0, toPort: 0, verb: '' }],
  flowPositions: { n1: { x: 60, y: 194 }, n2: { x: 290, y: 40 }, [groupId]: { x: 290, y: 160 } },
  drags: {},
  nodeNotes: {},
  groups: {
    [groupId]: {
      id: groupId,
      name: '节点组 1',
      note: '',
      inputs: ['输入'],
      outputs: ['输出'],
      nodes: [
        { id: 'gin', name: '组输入', kind: 'input', x: 0, y: 120, inputs: [], outputs: ['输入'] },
        { id: 'gn1', name: '旧名字', kind: 'node', x: 240, y: 120, inputs: [''], outputs: [''] },
        { id: 'gout', name: '组输出', kind: 'output', x: 620, y: 120, inputs: ['输出'], outputs: [] },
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
  return Promise.resolve({ json: () => Promise.resolve(fixture) })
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

const text = () => document.body.textContent
const click = (el) => act(() => { el.dispatchEvent(new window.MouseEvent('click', { bubbles: true })) })
const rightClick = (el) => act(() => { el.dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true, clientX: 300, clientY: 200 })) })

// 进入节点组
const groupText = [...document.querySelectorAll('text')].find((el) => el.textContent === '节点组 1')
rightClick(groupText.closest('g'))
const openBtn = [...document.querySelectorAll('button')].find((el) => el.textContent === '打开节点组')
if (openBtn) click(openBtn)
console.log('进入节点组:', text().includes('旧名字'))

// 右键组内节点 → 重命名
const innerText = [...document.querySelectorAll('text')].find((el) => el.textContent === '旧名字')
if (!innerText) { console.log('FAILED: 组内节点没渲染'); process.exit(2) }
rightClick(innerText.closest('g'))
const renameBtn = [...document.querySelectorAll('button')].find((el) => el.textContent === '重命名')
console.log('菜单有重命名:', !!renameBtn)
if (renameBtn) click(renameBtn)
const bar = document.querySelector('input')
console.log('出现改名条:', !!bar)
if (bar) {
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    setter.call(bar, '新名字')
    bar.dispatchEvent(new window.Event('input', { bubbles: true }))
  })
  act(() => { bar.dispatchEvent(new window.KeyboardEvent('keydown', { bubbles: true, key: 'Enter' })) })
}
await new Promise((r) => setTimeout(r, 80))

const save = posts.filter((p) => p.url === '/filegraph/group' && p.body && p.body.action === 'save').pop()
const renamed = save && (save.body.data.nodes || []).find((n) => n.id === 'gn1')
console.log('组保存 POST:', save ? JSON.stringify({ id: save.body.id, gn1: renamed && renamed.name }) : '无')
console.log('组内节点改名成功:', !!renamed && renamed.name === '新名字')
console.log('改名后界面显示新名字:', text().includes('新名字'))
process.exit(0)
