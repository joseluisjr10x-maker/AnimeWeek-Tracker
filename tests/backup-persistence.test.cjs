const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const html = fs.readFileSync(require('path').join(__dirname, '..', 'web', 'index.html'), 'utf8');
const start = html.indexOf('let storageWarningShown=false, saveSequence=0, saveQueue=Promise.resolve();');
const end = html.indexOf('function anime(id)', start);
assert(start >= 0 && end > start, 'No se encontró el módulo de persistencia');
const code = html.slice(start, end);
function makeContext(localValue, dbValue, failures = {}) {
  const local = new Map();
  if (localValue !== undefined) local.set('animeweek-tracker-v1', localValue);
  const db = new Map();
  if (dbValue !== undefined) db.set('animeweek-tracker-v1', dbValue);
  const ctx = {
    STORAGE_KEY: 'animeweek-tracker-v1', PROFILE_KEY: 'animeweek-profile-v1',
    data: {}, profile: {}, saveSequence: 0, storageWarningShown: false,
    localStorage: {
      getItem: key => { if (!local.has(key)) return null; return local.get(key); },
      setItem: (key, value) => { if (failures.localWrite) throw new Error('local quota'); local.set(key, String(value)); }
    },
    idbRequest: async (mode, value, key='animeweek-tracker-v1') => {
      if (mode === 'readwrite') { if (failures.dbWrite) throw new Error('IndexedDB unavailable'); db.set(key, value); return; }
      return db.get(key);
    },
    render: () => {}, renderProfile: () => {},
    showSaveStatus: () => {}, console, Date, Math, JSON, Promise, Number,
    isValidStoredTracker: undefined
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  ctx.local = local; ctx.db = db;
  return ctx;
}
const makeData = (title, revision) => JSON.stringify({
  anime: [{id:title,title}], schedule: {lunes:[]}, _persistenceRevision: revision
});
(async () => {
  // Import/save path writes both stores and confirms exact read-back.
  const ctx = makeContext();
  const fresh = makeData('Nuevo', 100);
  const result = await ctx.persistTrackerSnapshot(fresh);
  assert.strictEqual(result.localVerified, true);
  assert.strictEqual(result.idbVerified, true);
  assert.strictEqual(ctx.local.get('animeweek-tracker-v1'), fresh);
  assert.strictEqual(ctx.db.get('animeweek-tracker-v1'), fresh);

  // If both storage systems fail, persistence must reject rather than report success.
  const failing = makeContext(undefined, undefined, {localWrite:true, dbWrite:true});
  await assert.rejects(() => failing.persistTrackerSnapshot(fresh), /No se pudo verificar ninguna copia local/);

  // A stale secondary copy must not replace a newer primary copy.
  const newer = makeData('Actual', 200);
  const older = makeData('Antiguo', 100);
  const recovery = makeContext(newer, older);
  await recovery.restoreFallbackStorage();
  assert.strictEqual(recovery.data.anime[0].title, 'Actual');

  // A newer secondary copy can recover an invalid/older primary copy.
  const recoverable = makeContext('invalid-json', newer);
  await recoverable.restoreFallbackStorage();
  assert.strictEqual(recoverable.data.anime[0].title, 'Actual');

  // Legacy backups without revision stay compatible; valid primary wins ties.
  const legacy = JSON.stringify({anime:[{title:'Legado'}],schedule:{lunes:[]}});
  const legacyCtx = makeContext(legacy, makeData('Secondary', 0));
  await legacyCtx.restoreFallbackStorage();
  assert.strictEqual(legacyCtx.data.anime[0].title, 'Legado');

  console.log('OK: pruebas de persistencia de respaldos completadas.');
})().catch(error => { console.error(error); process.exitCode = 1; });
