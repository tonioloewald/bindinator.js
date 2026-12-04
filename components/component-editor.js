/**
# Component Editor

<b8r-component path="../components/component-editor.js"></b8r-component>
*/

import '../web-components/code-editor.js'
import '../web-components/tabs.js'

// index just past the closing quote of the string starting at `i`
const endOfQuoted = (source, i) => {
  const quote = source[i]
  let j = i + 1
  while (j < source.length) {
    if (source[j] === '\\') {
      j += 2
    } else if (source[j] === quote) {
      return j + 1
    } else {
      j += 1
    }
  }
  return source.length
}

// index just past the closing backtick of the template starting at `i`
const endOfTemplate = (source, i) => {
  let j = i + 1
  while (j < source.length) {
    const c = source[j]
    if (c === '\\') {
      j += 2
    } else if (c === '`') {
      return j + 1
    } else if (c === '$' && source[j + 1] === '{') {
      j = endOfSubstitution(source, j + 2)
    } else {
      j += 1
    }
  }
  return source.length
}

// index just past the `}` closing a `${…}` substitution opened before `i`
function endOfSubstitution(source, i) {
  let depth = 1
  let j = i
  while (j < source.length && depth > 0) {
    const c = source[j]
    if (c === '\\') {
      j += 2
    } else if (c === '`') {
      j = endOfTemplate(source, j)
    } else if (c === "'" || c === '"') {
      j = endOfQuoted(source, j)
    } else {
      if (c === '{') depth += 1
      if (c === '}') depth -= 1
      j += 1
    }
  }
  return j
}

/*
Find the spans of the `css` and `html` template properties belonging to the
component's `export default` object.

The scoping is the whole point. A component that defines sub-components with
`makeComponentNoEval` has `css:`/`html:` properties inside those too, and they
usually come *first* in the file — so searching for the nearest match finds a
sub-component's styles, lifts them into the editor's css tab, and re-injects
them into `export default` on save, corrupting both. This walks the default
export with an awareness of strings, templates and comments, and only accepts a
property sitting at the object's own top level.

Each span runs from the start of its line through the trailing comma and any
blank lines, which is what lets `loadSource` invert `getSource` exactly rather
than accumulating whitespace on every round trip.
*/
const findTemplateProps = (source) => {
  const start = source.match(/\bexport\s+default\s*\{/)
  if (!start) return {}
  const found = {}
  let i = start.index + start[0].length
  let depth = 1
  while (i < source.length && depth > 0) {
    const c = source[i]
    const next = source[i + 1]
    if (c === '/' && next === '/') {
      const nl = source.indexOf('\n', i)
      i = nl === -1 ? source.length : nl
    } else if (c === '/' && next === '*') {
      const end = source.indexOf('*/', i + 2)
      i = end === -1 ? source.length : end + 2
    } else if (c === "'" || c === '"') {
      i = endOfQuoted(source, i)
    } else if (c === '`') {
      i = endOfTemplate(source, i)
    } else if (c === '{' || c === '[' || c === '(') {
      depth += 1
      i += 1
    } else if (c === '}' || c === ']' || c === ')') {
      depth -= 1
      i += 1
    } else {
      const prop =
        depth === 1 && !/[\w$]/.test(source[i - 1] || '')
          ? source.slice(i).match(/^(css|html)[ \t]*:[ \t]*`/)
          : null
      if (prop && !found[prop[1]]) {
        const open = i + prop[0].length - 1
        const close = endOfTemplate(source, open)
        const tail = source.slice(close).match(/^[ \t]*,?[ \t]*\n(?:[ \t]*\n)*/)
        found[prop[1]] = {
          value: source.slice(open + 1, close - 1),
          from: source.lastIndexOf('\n', i) + 1,
          to: close + (tail ? tail[0].length : 0),
        }
        i = close
      } else {
        i += 1
      }
    }
  }
  return found
}

/*
Split a modern (pure-js) component into the editor's four tabs. A component
that builds its markup with `view()` instead of an `html` string simply leaves
those tabs empty and keeps everything in `code` — `getSource` then puts it back
untouched rather than injecting empty `css`/`html` properties that would
override the `view`.
*/
const parseJsComponent = (source) => {
  let remains = source
  let docs = ''
  const docsMatch = remains.match(/^\s*\/\*\*([\s\S]*?)\*\//)
  if (docsMatch) {
    // kept verbatim, including its leading and trailing blank lines, so that
    // opening a component and saving it without edits leaves the file byte
    // for byte as it was
    docs = docsMatch[1]
    remains = remains.slice(docsMatch[0].length)
  }
  // the blank lines between the doc block and the code are preserved too:
  // prettier keeps whatever is there and never adds one, so normalising this
  // would make every save fight `npm run format`
  const docsGap = (remains.match(/^\n*/) || [''])[0] || '\n\n'
  const parts = findTemplateProps(remains)
  // back to front, so the earlier span's offsets stay valid
  for (const part of Object.values(parts).sort((a, b) => b.from - a.from)) {
    remains = remains.slice(0, part.from) + remains.slice(part.to)
  }
  return {
    docs: docs || '# untitled',
    docsGap,
    css: parts.css ? parts.css.value : '',
    html: parts.html ? parts.html.value : '',
    js: remains.replace(/^\n+|\n+$/g, ''),
  }
}

export default {
  css: `
    ._component_ {
      display: block;
      background: var(--black-10);
      max-height: 100vh;
      max-width: 100vw;
    }
    ._component_ .view,
    ._component_ b8r-code-editor {
      height: 100%;
    }

    ._component_ .bodies {
      display: flex;
      flex-direction: row; 
      min-height: 400px;
      position: relative;
    }

    ._component_ .bodies > * {
      position: relative;
      min-width: 20%;
      flex: 1 1 auto;
    }

    ._component_ .view {
      width: 50%;
    }

    ._component_ b8r-tab-selector {
      width: 50%;
    }
  `,
  view({ _comp, li, span, ul, div, input, b8rTabSelector, b8rCodeEditor }) {
    return [
      _comp(
        { path: '../components/menubar.js' },
        li(
          span({ class: 'icon-home' }),
          ul(
            li('About the Component Editor', {
              onMenuclick: '_component_.about',
            })
          )
        ),
        li(
          'File',
          ul(
            li('New', { dataShortcut: 'ctrl-N' }),
            li('Open…', { dataShortcut: 'ctrl-O' }),
            li('Save', { dataShortcut: 'ctrl-S' }),
            li('Save As…', { dataShortcut: 'ctrl-shift-S' }),
            li('Close', { dataShortcut: 'ctrl-W' })
          )
        ),
        li(
          'Edit',
          ul(
            li('Undo', { dataShortcut: 'ctrl-Z' }),
            li({ class: 'separator' }),
            li('Cut', { dataShortcut: 'ctrl-X' }),
            li('Copy', { dataShortcut: 'ctrl-C' }),
            li('Paste', { dataShortcut: 'ctrl-V' })
          )
        ),
        li(
          'View',
          ul(
            li('Reload', {
              dataShortcut: 'ctrl-R',
              onMenuclick: '_component_.reload',
            }),
            li({ class: 'separator' }),
            li('Toggle Views', {
              dataShortcut: 'ctrl-T',
              onMenuclick: '_component_.toggleCodeViews',
            }),
            li({ class: 'separator' }),
            li('Layout', {
              dataShortcut: 'ctrl-1',
              onMenuclick: '_component_.showTab',
              dataCommand: 0,
            }),
            li('Styles', {
              dataShortcut: 'ctrl-2',
              onMenuclick: '_component_.showTab',
              dataCommand: 1,
            }),
            li('Code', {
              dataShortcut: 'ctrl-3',
              onMenuclick: '_component_.showTab',
              dataCommand: 2,
            }),
            li('Preview', {
              dataShortcut: 'ctrl-4',
              onMenuclick: '_component_.showTab',
              dataCommand: 3,
            }),
            li('State', {
              dataShortcut: 'ctrl-5',
              onMenuclick: '_component_.showTab',
              dataCommand: 4,
            })
          )
        ),
        li(
          'Help',
          ul(
            li(
              input({
                class: 'menu-search',
                onMousenter: '_component_.focusSearch',
                type: 'search',
                placeholder: 'Search menus',
              })
            )
          )
        )
      ),
      div(
        { class: 'bodies' },
        _comp({ class: 'view' }),
        _comp({ path: '../components/sizer' }),
        b8rTabSelector(
          b8rCodeEditor({
            name: 'docs',
            mode: 'markdown',
            bindValue: '_component_.docs',
          }),
          b8rCodeEditor({
            name: 'css',
            mode: 'css',
            bindValue: '_component_.css',
          }),
          b8rCodeEditor({
            name: 'html',
            mode: 'html',
            bindValue: '_component_.html',
          }),
          b8rCodeEditor({
            name: 'code',
            node: 'javascript',
            bindValue: '_component_.js',
          }),
          b8rCodeEditor({
            name: 'state',
            node: 'javascript',
            bindValue: '_component_.state',
          })
        )
      ),
    ]
  },
  async initialValue({ b8r, component, findOne, find, set }) {
    await import('../vfs.js')
    await Promise.all(find('b8r-code-editor').map((editor) => editor.ready))
    const { id } = await import('../source/uuid.js')
    const vfsRoot =
      window.location.hostname === 'tonioloewald.github.io'
        ? 'bindinator.js/vfs'
        : 'vfs'
    const view = findOne('.view')
    const tabSelector = findOne('b8r-tab-selector')

    return {
      docs: '# Untitled',
      docsGap: '\n\n',
      css: `._component_ { color: var(--accent-color); }
`,
      html: '<div>hello <span data-bind="text=_component_.who"></span></div>',
      js: `export default {
  async initialValue({component}) { return { who: 'world' } },

  async load({component}) {}
}
`,
      state: '{}',
      about() {
        window.alert('Rapid app development like it’s the 90s!')
        return true
      },
      showTab(evt) {
        tabSelector.value = evt.target.dataset.command
        return true
      },
      showState() {
        if (tabSelector.value === 4) {
          // TODO unimplemented: show component state in the state tab
        }
      },
      toggleCodeViews() {
        if (tabSelector.style.display === 'none') {
          tabSelector.style.display = ''
          view.style.display = 'none'
        } else if (view.style.display === 'none') {
          view.style.display = ''
        } else {
          tabSelector.style.display = 'none'
        }
        return true
      },
      focusSearch() {
        findOne('.menu-search').focus()
      },
      loadSource(source, type = 'auto') {
        if (type === 'auto') {
          type = source.match(/^\s*</) ? 'html' : 'js'
        }
        if (type === 'js') {
          set(parseJsComponent(source))
          component.data.reload()
        } else {
          // adapted from b8r.makeComponent but actually more robust!
          let parts
          let remains
          let docs = 'untitled'
          let css = '/* no styles found */'
          let html
          let js = 'export default {}'

          parts = source.split(/-->/)
          if (parts.length === 2) {
            ;[docs, remains] = parts
          }
          docs = docs.split(/<!--/)[1]

          parts = remains
            .split(/<style>|<\/style>/)
            .map((s) => s.replace(/^\n+|\n+$/, ''))
          if (parts.length === 3) {
            ;[, css, remains] = parts
          }

          parts = remains.split(/<script[^>\n]*>|<\/script>/)
          if (parts.length >= 3) {
            ;[html, js] = parts
            html = html.trim('\n')

            const funcs = [
              'component',
              'b8r',
              'find',
              'findOne',
              'data',
              'register',
              'get',
              'set',
              'on',
              'touch',
            ].filter((func) => js.includes(func))
            js = js.replace(/'use strict';?\n|"use strict";?\n/g, '').trim('\n')
            // TODO set up warnings, e.g. for register
            js = `export default {
  async load({${funcs.join(', ')}}) {
    ${js
      .split('\n')
      .map((line) => `      ${line}`)
      .join('\n')
      .replace(/\s*("use strict"|'use strict');?\s*\n/, '')}
  }
}`
          } else {
            html = remains.trim('\n')
          }

          // extract docs
          if (docs) {
            docs = docs.replace(/<!--/, '')
            docs = docs.replace(/-->/, '')
            docs = docs.trim('\n')
          } else {
            docs = '# untitled'
          }

          // rewrite inline template variables to be safer
          html = html.replace(/\$\{([^}]+)\}/g, '{{$1}}')

          set({ docs, css, html, js })
          console.log('setting', { docs, css, html, js })
          component.data.reload()
        }
      },
      getSource() {
        const { docs, docsGap, css, html, js } = component.data
        // only re-inject the properties that have content: a `view()`-based
        // component has no css/html strings, and adding empty ones would
        // override the view it builds
        const injected =
          (css.trim() ? `  css: \`${css}\`,\n` : '') +
          (html.trim() ? `  html: \`${html}\`,\n` : '')
        // a parsed docs block already carries its own surrounding newlines;
        // a hand-typed one (the new-component default) may not
        const docsBlock = `/**${docs.startsWith('\n') ? '' : '\n'}${docs}${
          docs.endsWith('\n') ? '' : '\n'
        }*/`
        return (
          `${docsBlock}${docsGap}` +
          (injected
            ? js.replace(
                /\bexport default \{\n?/,
                `export default {\n${injected}`
              )
            : js)
        )
      },
      async reload() {
        const js = component.data.getSource()
        const cid = `ce-${id()}`
        const vfsPath = `/${vfsRoot}/${cid}.js`
        await b8r.ajax(vfsPath, 'POST', js)
        import(vfsPath).then((exports) => {
          view.empty()
          if (exports.default) {
            b8r.makeComponent(cid, exports.default)
            view.name = cid
            return
          }
          // some components register themselves at import time with
          // makeComponentNoEval and export no default (color-picker does).
          // That module has just re-registered them under their own names, so
          // preview the one it defined rather than failing on `undefined`.
          const registered = Object.values(exports).find(
            (e) => e && e.name && e.view
          )
          if (registered) {
            view.name = registered.name
          } else {
            console.debug(
              'b8r-error',
              'nothing to preview: this module exports no component definition as default, and registers none'
            )
          }
        })
      },
    }
  },
}
