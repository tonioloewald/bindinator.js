/**
# Keystroke

Leverages the modern browser's `event.code` to identify keystrokes,
and uses a normalized representation of modifier keys (in alphabetical)
order.

* **alt** represents the alt or option keys
* **ctrl** represents the control key
* **meta** represents the windows, command, or meta keys
* **shift** represents the shift keys

To get a normalized representation of a keystroke:

    keystroke(event) // => produces normalized keystroke of the form alt-X

`b8r`'s keyboard event handling provides a convenient feature to specify
one or more specified keystrokes for an event to handle, e.g.

    <body data-event="
      keyup(meta-Q):app.quit;
      keyup(Tab,ctrl-Space):app.togglePalettes
    ">

```
<label>
  Type in here
  <input style="width: 60px;" data-event="keydown:_component_.key">
</label>
<div data-bind="text=_component_.keystroke"></div>
<script>
  const {keystroke} = await import('../source/keystroke.js');
  const key = evt => {
    set('keystroke', keystroke(evt));
    return true; // process keystroke normally
  };
  set ({key});
</script>
```
## Modifier Keys

Also provides `modifierKeys`, a map from the modifier strings (e.g. alt) to
the relevant unicode glyphs (e.g. '⌥').
*/

import { isMacOS } from './constants.js'

const keycode = (evt) => {
  if (evt.code) {
    return evt.code.replace(/Key|Digit/, '')
  } else {
    let syntheticCode = evt.key
    if (syntheticCode.substr(0, 2) === 'U+') {
      syntheticCode = String.fromCharCode(parseInt(evt.key.substr(2), 16))
    }
    return syntheticCode
  }
}

const keystroke = (evt) => {
  const code = []
  if (evt.altKey) {
    code.push('alt')
  }
  if (evt.ctrlKey) {
    code.push('ctrl')
  }
  if (evt.metaKey) {
    code.push('meta')
  }
  if (evt.shiftKey) {
    code.push('shift')
  }
  code.push(keycode(evt))
  return code.join('-')
}

const modifierKeys = isMacOS
  ? {
      meta: '⌘',
      ctrl: '⌃',
      alt: '⌥',
      escape: '⎋',
      shift: '⇧',
    }
  : {
      meta: 'Meta',
      ctrl: 'Ctrl',
      alt: 'Alt',
      escape: 'Esc',
      shift: 'Shift',
    }

export { keystroke, keycode, modifierKeys }

/**
~~~~
// title: dispatch tests

// `KeyboardEvent`'s first argument is the event *type*; passing the options
// object in its place gives the event the type "[object Object]", which b8r
// has no listener for, so the original version of this block dispatched eight
// events that reached nothing and then asserted nothing about it.
function dispatch(target, eventType, key) {
  target.dispatchEvent(new KeyboardEvent(eventType, { key, bubbles: true }))
}
const input = document.createElement('input')
document.body.append(input)
const results = []
// each handler returns true so that b8r keeps offering the event to the
// handlers after it -- otherwise the first one to match ends the dispatch and
// the later bindings could never be observed at all
b8r.register('_keystroke_test_', {
  first(){ results.push('first'); return true },
  second(){ results.push('second'); return true },
  third(){ results.push('third'); return true },
})
b8r.on(input, 'keydown(A)', '_keystroke_test_.first')
b8r.on(input, 'keydown(0,1)', '_keystroke_test_.second')
b8r.on(input, 'keydown(C,D,E)', '_keystroke_test_.third')

const fired = key => {
  results.splice(0)
  dispatch(input, 'keydown', key)
  return [...results]
}

// a single-key binding
await Test(() => fired('A'), 'keydown(A) matches A').shouldBeJSON(['first'])
await Test(() => fired('B'), 'keydown(A) ignores B').shouldBeJSON([])
// a multi-key binding matches each of its keys and nothing else. These are the
// assertions that catch the type-list comma split described in events.js: when
// `keydown(0,1)` parses with no keystroke filter it fires on every key, so
// 'B' above comes back as ['second'] instead of empty.
await Test(() => fired('0'), 'keydown(0,1) matches 0').shouldBeJSON(['second'])
await Test(() => fired('1'), 'keydown(0,1) matches 1').shouldBeJSON(['second'])
await Test(() => fired('C'), 'keydown(C,D,E) matches C').shouldBeJSON(['third'])
await Test(() => fired('D'), 'keydown(C,D,E) matches D').shouldBeJSON(['third'])
await Test(() => fired('E'), 'keydown(C,D,E) matches E').shouldBeJSON(['third'])
await Test(() => fired('Tab'), 'no binding matches Tab').shouldBeJSON([])

input.remove()
b8r.remove('_keystroke_test_')
~~~~
*/
