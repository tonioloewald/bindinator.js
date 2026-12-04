# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Two projects live here

- **Repo root** — `b8r`, published to npm as `b8rjs`. Plain ES modules, no
  build step required to develop, browser-first.
- **`b8r-tjs/`** — a separate port of b8r onto tosijs/tjs, with its own bun
  toolchain, its own `package.json`, and **its own `CLAUDE.md` — read that one
  before touching anything in there.**

`b8r-tjs/` is excluded from every root-level tool (prettier, eslint, the
`files` list) and is not part of the published package. Don't lint, format, or
bundle it from the root.

## Commands

```
npm start          # dev server on :8017, serves the repo as the doc site
npm run build      # format -> lint html/css -> rollup -> uglify into dist/
npm run format     # eslint --fix, then prettier --write
npm run lint       # eslint --fix only
```

**There is no `npm test`.** Tests are browser-based:

- `npm start`, then open `http://localhost:8017/test/unit-tests.html` — 58
  assertions, should be 58 `.success` / 0 `.failure`. To check programmatically:
  `document.querySelectorAll('.failure').length`.
- `http://localhost:8017/test/literate-tests.html` — the `~~~~` blocks embedded
  throughout `source/` and `lib/`, run one at a time: 51 blocks, 530
  assertions, ~16s. Expect `0 of 51 blocks failed`. It names the file, the
  block and the assertion, and exposes `window.literateTests` for programmatic
  checks. `?mode=concurrent` runs them all at once the way the doc site does,
  which is the ordering that shakes out races.
- The doc site runs that same suite in the background on localhost and reports
  it as a badge top-right (`0 / 51 tests failed`). The badge is only a count,
  so anything that fails also names itself in the console as
  `literate test …`. Use `test/literate-tests.html` to diagnose; the badge is
  just the ambient signal.

Both suites should be clean. The literate suite was flaky for a long time and
is not any more; if the badge goes non-zero, that is a regression, not noise.
What was actually wrong, since all four are easy to reintroduce:

- `source/byExample.js` and `source/monadic.js` imported themselves as
  `./byExample.js`. A block's `import()` resolves against the **doc site's**
  base url, not the file's own directory, so that reached `/byExample.js` and
  404ed. Always write `../source/x.js` or `../lib/x.js`, as every other block
  does; `test/literate-tests.html` carries a `<base href="/">` so it agrees.
- A block is an async function, so a bad `import()` rejected a promise nobody
  held: the block died at its first `await` and the ~123 assertions after that
  point silently never ran. The runner now reports a rejection.
- `vfs.js` left its assertions unawaited, so a GET of the test directory was
  still in flight when the next line POSTed into it. **`shouldBe` and friends
  return a promise** — await it before mutating anything the assertion reads.
- `source/keystroke.js` dispatched `new KeyboardEvent({key})`, where the first
  argument is the event _type_, and then asserted nothing at all. A block with
  no `Test()` call in it still counts toward the 51 while proving nothing.

Two more mistakes to avoid, both once live in `source/functions.js`: **never
hand `Test()` a value that is still being mutated** (`Test.run` ends in
`setTimeout(() => this.grade(result))`, so it grades a macrotask later — pass a
snapshot, `[...arr]`), and don't assert against wall-clock checkpoints, since
background tabs clamp timers to ≥1s.

To run a single test, edit `test/unit-tests.html`; neither suite has filtering.

## The one hard constraint: no runtime dependencies

`package.json` has no `dependencies`, only `devDependencies`, and that is a
feature the README advertises. Never add a runtime dependency. A practical
consequence: every `npm audit` finding here is dev-only and reaches no
consumer of the published package.

### Don't run `npm audit fix --force` here

As of 2026-10, 8 high advisories remain and **all 8 are unfixable, not
neglected.** They are one chain — `braces` → `micromatch` → `fast-glob` →
`globby` — reaching the tree through **stylelint**, which is already at its
latest release (17.16.0), which is why npm reports `fixAvailable: false` for
it. `braces`' advisory range is `*` and its newest published version _is_ the
installed 3.0.3, so there is nothing to upgrade to.

`npm audit fix --force` nonetheless offers a fix, and it oscillates: on
linthtml 0.10.2 it proposes downgrading to 0.9.6, and on 0.9.6 it proposes
upgrading back to 0.10.2, calling each a breaking change. The apparent 8 → 7
improvement from the downgrade is pure bookkeeping — 0.10.2 ships
`@linthtml/core` as a separate package, so it occupies its own line in the
chain; 0.9.6 has no such package. Same exposure, one fewer name. Taking it
would cost two major versions of the linter that owns the `.component.html`
files for zero security benefit. Measured both ways: 87 files / 0 problems and
an identical 7-violation probe on each.

So leave the 8 standing and re-check when stylelint ships a `micromatch` bump.
Plain `npm audit fix` (no `--force`) is still fine and is how the lockfile-only
bumps land.

## Architecture

`source/b8r.js` is the entry point and assembles ~25 sibling modules into one
object. The pieces that matter:

- **`registry.js`** — the state store. Paths are strings (`'app.user.name'`,
  `'list[id=17].value'`), parsed by `byPath.js`. `b8r.reg` is a proxy over it,
  so `b8r.reg.model.text = 'x'` triggers updates.
- **`toTargets.js` / `fromTargets.js`** — the binding engine, and the clearest
  thing to read to understand b8r. `data-bind="value=path.to.data"` maps a
  _target_ (an element property/attribute) to a registry path. `toTargets`
  writes data into the DOM; `fromTargets` reads user changes back out. A few
  targets (notably `value`) appear in both, which is what makes bindings
  two-way.
- **`component.js`** — loads and instantiates components; `load` ends up either
  an `AsyncFunction` built from the component's script or the literal `false`
  sentinel, which `b8r.js` guards with `if (component.load)`.
- **`update.js` / `dispatch.js` / `events.js`** — async update queue and event
  delegation. b8r binds one listener per event type at the document level and
  routes via `data-event`, rather than attaching listeners per element.

Bindings are declared in HTML attributes (`data-bind`, `data-event`,
`data-list`, `data-component`), so **grep the HTML, not just the JS**, when
tracing how a value reaches the screen.

### Components come in two formats

85 `.html` components (markup + `<style>` + `<script>` in one fragment) and 21
`.js` components (an exported object with `css`/`html`/`view`/`load` keys). The
`.js` form is current; the `.html` form is legacy but fully supported and still
the majority. Both are loaded by `component.js`.

A `.js` component is _imported_, not fetched, so `b8r.component()` never keeps
its text — `component._source` is undefined for one. Read the file directly if
you need the source.

In the doc site, `file-viewer` routes a `.js` file under `components/` to the
**component editor** and everything else `.js` to `literate-js-viewer`. The
editor round-trips a component through four tabs (docs / css / html / code) and
back, and that round-trip is exact: opening a component and saving it without
edits reproduces the file byte for byte. Two things make that work and are easy
to break —

- `findTemplateProps` only accepts `css`/`html` at the **top level of the
  `export default` object**. Sub-components defined with `makeComponentNoEval`
  have their own, usually earlier in the file; lifting one of those into the
  css tab and re-injecting it into `export default` on save corrupts both.
- the doc block and the gap after it are preserved verbatim. Prettier keeps
  whatever blank lines are there and never adds any, so normalising them makes
  every save fight `npm run format`.

A component that builds markup with `view()` leaves the css/html tabs empty,
and `getSource` must not inject empty `css`/`html` properties — they would
override the `view`.

Component `load`/`initialValue` receive a fixed destructured signature —
`{component, b8r, data, get, set, on, find, findOne, touch, register}` — and
most components use only a few of those. That is why eslint runs with
`no-unused-vars: {args: 'none'}`; a destructured property can't take an `_`
prefix without aliasing it.

### Literate source

~70 files in `source/` and `lib/` open with a `/** ... */` block that _is_ the
published documentation — the doc site renders it directly. Inside those
blocks, `~~~~`-fenced code is executed as a test. So:

- Editing a doc comment can change documentation **and** test results.
- Prettier does not reformat comment interiors, and `.md` files are configured
  with `embeddedLanguageFormatting: off`, so reformatting leaves all 51 test
  blocks byte-identical. Keep it that way.

### The doc site runs on a service worker

`vfs.js` installs a service worker providing a virtual filesystem at `/vfs/`,
which the fiddle/editor components need in order to `import()` code written at
runtime. Consequences when testing in a browser:

- A **blank doc site** usually means the service worker isn't controlling the
  page yet. Load it twice.
- Unregistering the worker breaks the doc site until it re-registers.
- Two copies served on different ports will each register their own worker and
  interfere with each other. Compare builds sequentially, not side by side.

`test/unit-tests.html` does **not** depend on the worker, so prefer it for
verifying library changes.

## Toolchain conventions

Formatting is prettier using **the same `.prettierrc.json` as tosijs**, so the
two projects agree on style (no semicolons, single quotes, 2-space, 80 cols).
eslint covers correctness only and is configured never to fight prettier.

**Both tools are currently silent, and the maintainer wants them kept that
way** — zero warnings, not just zero errors. When a rule fires, fix the code
rather than deleting the token that trips it: a dead store usually means the
control flow wants restructuring, and a default value that is never read is
often a type contract being silently defeated.

Two deliberate config choices worth not "fixing":

- `no-redeclare` runs with `builtinGlobals: false`. Files carry
  `/* global console, requestAnimationFrame */` comments from before flat
  config; they now duplicate `globals.browser` but are harmless.
- **Prettier ignores `*.html`.** Its parser outright rejects four
  `.component.html` files, and these fragments are injected into the live DOM
  where reflowing whitespace inside bound inline content changes what renders.
  `linthtml` owns HTML instead.

Be wary of adding paths to ignore lists. `standard` had `web-component-test.js`
ignored, and that concealed an always-false `if (! x instanceof Y)` guard for
years.

## Build output

`dist/` is committed. `rollup.config.mjs` emits cjs (`b8r.js`), esm (`b8r.mjs`),
and iife (`b8r.iife.js`) from `source/b8r.js`, and `utils/build.command`
minifies each. Rebuild and commit `dist/` whenever you change `source/`.

`dist/b8r.js` throws `window is not defined` under node. That is expected —
it's a browser library, and bundlers resolve it fine.

## Dev server

`utils/server.js` is a small static server with one extra: `/screencap/<path>`
renders a page via puppeteer. **Puppeteer is deliberately not a dependency**
(chromium download, large transitive tree); the require is lazy and the
endpoint returns 501 with an install hint when it's absent. `npm i puppeteer`
yourself if you want it. The snapshot-testing feature it was meant to serve is
documented but was never implemented.
