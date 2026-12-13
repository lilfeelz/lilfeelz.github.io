import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'

const reposScript = readFileSync(`${import.meta.dirname}/../assets/repos.js`, 'utf8')
const keyboardScript = readFileSync(`${import.meta.dirname}/../assets/keyboard-nav.js`, 'utf8')
const user = 'example'
const docs = 'https://docs.example.org'
const cacheKey = `repos:${user}`
const now = 10_000_000
const hour = 60 * 60 * 1000
const repoUrl = (page) =>
  `https://api.github.com/users/${user}/repos?sort=full_name&per_page=100&type=owner&page=${page}`

class Element {
  constructor(tag, children = [], classNames = []) {
    this.tag = tag
    this.classes = new Set(classNames)
    this.classList = {
      add: (name) => this.classes.add(name),
      remove: (name) => this.classes.delete(name),
    }
    this.listeners = new Map()
    this.replaceChildren(...children)
  }

  replaceChildren(...children) {
    this.children = children
    for (const child of children) child.parent = this
    this.innerHTML = ''
  }

  matches(selector) {
    return selector.startsWith('.') ? this.classes.has(selector.slice(1)) : this.tag === selector
  }

  querySelectorAll(selector) {
    return this.children.flatMap((child) => [
      ...(child.matches(selector) ? [child] : []),
      ...child.querySelectorAll(selector),
    ])
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null
  }

  closest(selector) {
    for (let node = this; node; node = node.parent) {
      if (node.matches(selector)) return node
    }
    return null
  }

  addEventListener(type, cb) {
    this.listeners.set(type, cb)
  }

  scrollIntoView() {}
}

class HTMLTableRowElement extends Element {
  constructor() {
    super('tr', [
      new Element('td', [new Element('a', [new Element('img')])]),
      new Element('td', [new Element('a')]),
      new Element('td', [], ['col-desc']),
    ])
  }

  cloneNode(deep) {
    assert.equal(deep, true)
    return new HTMLTableRowElement()
  }
}

class TextControl extends Element {
  constructor(tag, document) {
    super(tag)
    this.document = document
    this.value = ''
  }

  focus() {
    this.document.activeElement = this
  }

  blur() {
    this.document.activeElement = this.document.body
  }
}

class HTMLInputElement extends TextControl {}
class HTMLTextAreaElement extends TextControl {}

function repo(name, fields = {}) {
  return {
    name,
    description: null,
    has_pages: false,
    fork: false,
    archived: false,
    private: false,
    ...fields,
  }
}

function page(repos) {
  return { ok: true, json: async () => repos }
}

function cache(at, repos) {
  return JSON.stringify({ at, repos })
}

function site({ saved, responses = [] } = {}) {
  const body = new Element('body')
  body.dataset = { user, docs, skip: 'hidden also-hidden' }
  const list = new Element('tbody')
  const template = { content: { firstElementChild: new HTMLTableRowElement() } }
  const document = {
    body,
    activeElement: body,
    getElementById: (id) => ({ filter, repos: list, row: template })[id],
    querySelectorAll: (selector) =>
      list.querySelectorAll(selector === 'tbody tr' ? 'tr' : selector),
    addEventListener: (type, cb) => body.addEventListener(type, cb),
  }
  const filter = new HTMLInputElement('input', document)
  const textarea = new HTMLTextAreaElement('textarea', document)
  const requests = []
  const opened = []
  const storage = new Map(saved === undefined ? [] : [[cacheKey, saved]])
  const ready = runInNewContext(
    reposScript,
    {
      document,
      Date: { now: () => now },
      AbortSignal: { timeout: () => ({}) },
      fetch: async (url) => {
        requests.push(url)
        const response = responses[requests.length - 1]
        assert.ok(response, `Unexpected fetch of ${url}`)
        return response
      },
      localStorage: {
        getItem: (key) => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, value),
      },
    },
    { filename: 'assets/repos.js' },
  )

  runInNewContext(
    keyboardScript,
    {
      document,
      Element,
      HTMLTableRowElement,
      HTMLInputElement,
      HTMLTextAreaElement,
      window: { open: (...args) => opened.push(args) },
    },
    { filename: 'assets/keyboard-nav.js' },
  )

  return {
    document,
    filter,
    textarea,
    list,
    requests,
    opened,
    storage,
    // The repo script evaluates to its fetch chain when it starts a refresh.
    ready,
    names: () => list.children.map((row) => row.querySelectorAll('a')[1].textContent),
    search(value) {
      filter.value = value
      filter.listeners.get('input')()
    },
    key(key, modifiers = {}) {
      let prevented = false
      body.listeners.get('keydown')({
        key,
        target: document.activeElement,
        preventDefault: () => {
          prevented = true
        },
        ...modifiers,
      })
      return prevented
    },
    click(target) {
      body.listeners.get('click')({ target })
    },
  }
}

test('filter input matches case-insensitive subsequences of repository names', async () => {
  const app = site({
    responses: [
      page([repo('zmk'), repo('.config'), repo('.tool'), repo('other', { description: 'cfg' })]),
    ],
  })
  await app.ready

  app.search('CFg')
  assert.deepEqual(app.names(), ['.config'])
  app.search('f')
  assert.deepEqual(app.names(), ['.config'])
  for (const query of ['gfc', 'zmt']) {
    app.search(query)
    assert.deepEqual(app.names(), [])
  }
  app.search('')
  assert.equal(app.names().length, 4)
})

test('excludes forks, archived, private and skipped repos, then sorts by name', async () => {
  const app = site({
    responses: [
      page([
        repo('zeta'),
        repo('fork', { fork: true }),
        repo('hidden'),
        repo('alpha'),
        repo('archived', { archived: true }),
        repo('also-hidden'),
        repo('private', { private: true }),
        repo('beta'),
      ]),
    ],
  })
  await app.ready
  assert.deepEqual(app.names(), ['alpha', 'beta', 'zeta'])
})

test('links the icon to GitHub and the name to GitHub, a docs path or the docs root', async () => {
  const repos = [
    repo('code only'),
    repo('docs and tools', { has_pages: true }),
    repo('Example.github.io', { has_pages: true }),
  ]
  const app = site({ responses: [page(repos)] })
  await app.ready
  const links = app.list.children.map((row) => row.querySelectorAll('a').map((link) => link.href))
  const github = `https://github.com/${user}`
  assert.deepEqual(links, [
    [`${github}/code%20only`, `${github}/code%20only`],
    [`${github}/docs%20and%20tools`, `${docs}/docs%20and%20tools`],
    [`${github}/Example.github.io`, `${docs}/`],
  ])
})

test('renders a fresh cache immediately and skips fetching within an hour', async () => {
  const app = site({ saved: cache(now - hour + 1, [repo('cached')]) })
  assert.deepEqual(app.names(), ['cached'])
  await app.ready
  assert.deepEqual(app.requests, [])
})

test('renders an expired cache immediately, then replaces it and updates storage', async () => {
  const fresh = [repo('fresh')]
  const app = site({
    saved: cache(now - hour - 1, [repo('cached')]),
    responses: [page(fresh)],
  })
  assert.deepEqual(app.names(), ['cached'])
  await app.ready
  assert.deepEqual(app.requests, [repoUrl(1)])
  assert.deepEqual(app.names(), ['fresh'])
  assert.deepEqual(JSON.parse(app.storage.get(cacheKey)), { at: now, repos: fresh })
})

test('ignores corrupt cached JSON and fetches the repository list', async () => {
  const app = site({ saved: '{invalid JSON', responses: [page([repo('fresh')])] })
  await app.ready
  assert.deepEqual(app.requests, [repoUrl(1)])
  assert.deepEqual(app.names(), ['fresh'])
})

test('fetches a second page after 100 repos and stops at a short page', async () => {
  const full = Array.from({ length: 100 }, (_, i) => repo(`project-${String(i).padStart(2, '0')}`))
  const last = repo('another-project')
  const app = site({ responses: [page(full), page([last])] })
  await app.ready
  assert.deepEqual(app.requests, [repoUrl(1), repoUrl(2)])
  assert.deepEqual(app.names(), [last.name, ...full.map(({ name }) => name)])
})

test('renders distinct messages for rate limits and generic fetch failures', async () => {
  for (const [status, message] of [
    [403, 'GitHub rate limit reached, try again later'],
    [500, 'failed to load repos'],
  ]) {
    const app = site({ responses: [{ ok: false, status }] })
    await app.ready
    assert.deepEqual(app.requests, [repoUrl(1)])
    assert.equal(app.list.innerHTML, `<tr><td colspan="3">${message}</td></tr>`)
  }
})

test('leaves the cached list visible when a refresh fails', async () => {
  const app = site({
    saved: cache(now - hour - 1, [repo('cached')]),
    responses: [{ ok: false, status: 403 }],
  })
  assert.deepEqual(app.names(), ['cached'])
  await app.ready
  assert.deepEqual(app.requests, [repoUrl(1)])
  assert.deepEqual(app.names(), ['cached'])
  assert.equal(app.list.innerHTML, '')
})

function keyboardSite() {
  return site({
    saved: cache(
      now,
      ['alpha', 'beta', 'gamma'].map((name) => repo(name)),
    ),
  })
}

function assertActive(app, row, col) {
  const expected = row === undefined ? [] : [app.list.children[row].children[col]]
  assert.deepEqual(app.document.querySelectorAll('.nav-active'), expected)
}

test('j, k and vertical arrows move the highlight and wrap in both directions', () => {
  const app = keyboardSite()
  assertActive(app)
  for (const [key, row] of [
    ['j', 0],
    ['ArrowDown', 1],
    ['k', 0],
    ['ArrowUp', 2],
    ['j', 0],
  ]) {
    assert.equal(app.key(key), true)
    assertActive(app, row, 1)
  }
})

test('h, l and horizontal arrows move between the two link columns and stop at either end', () => {
  const app = keyboardSite()
  app.key('j')
  for (const [key, col] of [
    ['h', 0],
    ['ArrowLeft', 0],
    ['l', 1],
    ['ArrowRight', 1],
    ['ArrowLeft', 0],
    ['ArrowRight', 1],
  ]) {
    assert.equal(app.key(key), true)
    assertActive(app, 0, col)
  }
})

test('/ focuses the filter and Escape first blurs the input, then clears the highlight', () => {
  const app = keyboardSite()
  app.key('j')
  assert.equal(app.key('/'), true)
  assert.equal(app.document.activeElement, app.filter)
  app.key('Escape')
  assert.equal(app.document.activeElement, app.document.body)
  assertActive(app, 0, 1)
  app.key('Escape')
  assertActive(app)
  app.key('Enter')
  assert.deepEqual(app.opened, [])
})

test('clicking inside a row link highlights its cell and Enter opens that link in a new tab', () => {
  const app = keyboardSite()
  const icon = app.list.children[1].querySelector('img')
  app.key('j')
  app.click(icon)
  assertActive(app, 1, 0)
  assert.equal(app.key('Enter'), true)
  assert.deepEqual(app.opened, [[`https://github.com/${user}/beta`, '_blank']])
})

test('ignores shortcuts while an input or textarea is focused', () => {
  const app = keyboardSite()
  app.key('j')
  for (const control of [app.filter, app.textarea]) {
    control.focus()
    for (const key of [
      '/',
      'j',
      'ArrowDown',
      'k',
      'ArrowUp',
      'h',
      'ArrowLeft',
      'l',
      'ArrowRight',
      'Enter',
    ]) {
      assert.equal(app.key(key), false, key)
      assertActive(app, 0, 1)
    }
    assert.equal(app.document.activeElement, control)
    assert.deepEqual(app.opened, [])
    app.key('Escape')
    assert.equal(app.document.activeElement, app.document.body)
  }
})

test('ignores meta- and ctrl-modified shortcuts', () => {
  const app = keyboardSite()
  app.key('j')
  for (const modifiers of [{ metaKey: true }, { ctrlKey: true }]) {
    for (const key of [
      '/',
      'j',
      'ArrowDown',
      'k',
      'ArrowUp',
      'h',
      'ArrowLeft',
      'l',
      'ArrowRight',
      'Enter',
      'Escape',
    ]) {
      assert.equal(app.key(key, modifiers), false, key)
      assertActive(app, 0, 1)
    }
    assert.equal(app.document.activeElement, app.document.body)
    assert.deepEqual(app.opened, [])
  }
})
