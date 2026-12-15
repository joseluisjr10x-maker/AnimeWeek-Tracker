const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('web/index.html', 'utf8');
const java = fs.readFileSync('android/app/src/main/java/com/animeweek/tracker/MainActivity.java', 'utf8');
function script(id) {
  const start = html.indexOf('<script id="' + id + '">');
  const openEnd = html.indexOf('>', start);
  const end = html.indexOf('</script>', openEnd);
  assert.ok(start >= 0 && openEnd > start && end > openEnd, 'Falta el script ' + id);
  return html.slice(openEnd + 1, end);
}
const nativeBackScript = script('v95-18-android-back-navigation');
const unifiedBackScript = script('v95-22-overlay-back-and-floating-search');

function runBack({ modal = false, explorer = false, view = 'home', nativeBridge = true } = {}) {
  const calls = [];
  const navButtons = ['home','library','week','profile','discover'].map(name => ({
    dataset: { mobileView: name },
    classList: { toggle: (cls, active) => { if (cls === 'active' && active) calls.push('active:' + name); } }
  }));
  const nav = {
    style: { setProperty() {} },
    querySelector(selector) {
      if (selector === '[data-mobile-view="discover"]') return { remove() {} };
      if (selector === '[data-mobile-view].active') return navButtons.find(b => b.dataset.mobileView === view) || null;
      return null;
    },
    querySelectorAll() { return navButtons; }
  };
  const modalRoot = { innerHTML: modal ? '<div>modal</div>' : '', querySelector: () => null };
  const window = {
    __awBackNavigationV9518Installed: false,
    __awV9522Installed: false,
    closeModal: () => { calls.push('closeModal'); modalRoot.innerHTML = ''; },
    hideAnimeExplorer: () => calls.push('hideExplorer'),
    switchView: target => calls.push('switchView:' + target),
    AnimeWeekNavigation: nativeBridge ? { exitApp: () => calls.push('exitApp') } : undefined,
    Capacitor: undefined,
    openLibraryDetail: () => {},
    awModalHistoryOpen: false
  };
  const document = {
    getElementById(id) {
      if (id === 'mobileBottomNav') return nav;
      if (id === 'modalRoot') return modalRoot;
      if (id === 'discoverView') return { classList: { contains: name => name === 'explorer-open' && explorer } };
      return null;
    },
    createElement() {
      return { setAttribute() {}, addEventListener() {}, style: {}, classList: { add() {}, remove() {} } };
    },
    body: { appendChild() {} },
    addEventListener() {},
    querySelector() { return null; }
  };
  vm.runInNewContext(nativeBackScript, { window, document, setTimeout: fn => fn(), console });
  vm.runInNewContext(unifiedBackScript, { window, document, setTimeout: fn => fn(), console });
  window.__animeWeekHandleBack();
  return calls;
}

test('Android system back is intercepted by MainActivity and routed into app navigation', () => {
  assert.match(java, /OnBackPressedCallback/);
  assert.match(java, /getOnBackPressedDispatcher\(\)\.addCallback/);
  assert.match(java, /window\.__animeWeekHandleBack/);
  assert.match(java, /AnimeWeekNavigation/);
  assert.match(nativeBackScript, /window\.AnimeWeekNavigation\|\|/);
});

test('back closes an open anime detail/modal before leaving the screen', () => {
  assert.deepEqual(runBack({ modal: true, view: 'library' }).slice(0, 1), ['closeModal']);
});

test('back closes the discover explorer and returns to Home', () => {
  const calls = runBack({ explorer: true, view: 'discover' });
  assert.ok(calls.includes('hideExplorer'));
  assert.ok(calls.includes('switchView:home'));
});

test('back from another section returns to Home without exiting the app', () => {
  const calls = runBack({ view: 'library' });
  assert.ok(calls.includes('switchView:home'));
  assert.ok(!calls.includes('exitApp'));
});

test('only Home root requests native app exit', () => {
  assert.deepEqual(runBack({ view: 'home' }), ['exitApp']);
});

test('missing native bridge fails safe and does not exit/minimize the app', () => {
  assert.deepEqual(runBack({ view: 'home', nativeBridge: false }), []);
});
