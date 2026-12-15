const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// Regression coverage for Android system-back navigation and isolated development builds.

const html = fs.readFileSync('web/index.html', 'utf8');
const java = fs.readFileSync('android/app/src/main/java/com/animeweek/tracker/MainActivity.java', 'utf8');
const scriptStart = html.indexOf('<script id="v95-18-android-back-navigation">');
const scriptEnd = html.indexOf('</script>', scriptStart);
const match = scriptStart >= 0 && scriptEnd > scriptStart
  ? [null, html.slice(scriptStart + '<script id="v95-18-android-back-navigation">'.length, scriptEnd)]
  : null;
assert.ok(match, 'Android back navigation script must exist');

function runBack({ modal = false, explorer = false, view = 'home', state = {}, nativeBridge = true } = {}) {
  const calls = [];
  const window = {
    __awBackNavigationV9518Installed: false,
    closeModal: () => calls.push('closeModal'),
    hideAnimeExplorer: () => calls.push('hideExplorer'),
    switchView: target => calls.push('switchView:' + target),
    AnimeWeekNavigation: nativeBridge ? { exitApp: () => calls.push('exitApp') } : undefined,
    Capacitor: undefined
  };
  const document = {
    getElementById(id) {
      if (id === 'modalRoot') return { innerHTML: modal ? '<div>modal</div>' : '' };
      if (id === 'discoverView') return { classList: { contains: name => name === 'explorer-open' && explorer } };
      return null;
    },
    querySelector() { return { dataset: { view } }; },
    addEventListener() {}
  };
  const history = { state, back: () => calls.push('history.back') };
  vm.runInNewContext(match[1], { window, document, history, setTimeout: fn => fn(), console });
  window.__animeWeekHandleBack();
  return calls;
}

test('Android native back is intercepted by the Activity and routed to JavaScript', () => {
  assert.match(java, /OnBackPressedCallback/);
  assert.match(java, /getOnBackPressedDispatcher\(\)\.addCallback/);
  assert.match(java, /window\.__animeWeekHandleBack/);
  assert.match(java, /AnimeWeekNavigation/);
});

test('back closes an open anime detail/modal before leaving the screen', () => {
  assert.deepEqual(runBack({ modal: true, view: 'library' }), ['closeModal']);
});

test('back closes the discover explorer before changing the underlying view', () => {
  assert.deepEqual(runBack({ explorer: true, view: 'library' }), ['hideExplorer']);
});

test('back restores the previous section using the browser history stack', () => {
  assert.deepEqual(runBack({ view: 'library', state: { animeWeekView: 'library' } }), ['history.back']);
});

test('only Home root requests native app exit', () => {
  assert.deepEqual(runBack({ view: 'home' }), ['exitApp']);
});

test('missing native bridge fails safe and does not exit/minimize the app', () => {
  assert.deepEqual(runBack({ view: 'home', nativeBridge: false }), []);
});
