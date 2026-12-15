const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const EpisodeAvailability = require('../web/episode-availability.js');

const index = fs.readFileSync(path.join(__dirname, '../web/index.html'), 'utf8');
const validateStart = index.indexOf('function validateTrackerBackup(parsed){');
const validateEnd = index.indexOf("\ndocument.getElementById('importFile').onchange", validateStart);
assert.ok(validateStart >= 0 && validateEnd > validateStart, 'backup validator exists');
const validateCode = index.slice(validateStart, validateEnd);

function validate(input) {
  const context = {
    window: { EpisodeAvailability },
    slug: value => String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    input,
    result: null,
    Math,
    Number,
    Array,
    Map,
    Set,
    Date,
    JSON
  };
  vm.runInNewContext(validateCode + '\nresult = validateTrackerBackup(input);', context);
  return context.result;
}

const metadata = {source:'AniList',status:'RELEASING',totalEpisodes:12,airedEpisodes:3,availableEpisodes:3,nextEpisode:4,syncedAt:'2026-12-15T12:00:00.000Z'};
const futureBackup = {
  anime:[{id:'a1',title:'Anime A',status:'airing',watched:2,episodes:12,episodeAvailability:metadata}],
  schedule:{lunes:[{id:'a1',ep:'Episodio 4'}],martes:[],miércoles:[],jueves:[],viernes:[],sábado:[],domingo:[]},
  waitlist:[],rankings:[],customExtras:[]
};
const cleanedFuture = validate(futureBackup);
assert.equal(cleanedFuture.schedule.lunes.length, 0, 'Un episodio aún no emitido se retira de la agenda importada');
assert.equal(cleanedFuture.blockedEpisodeAssignments.length, 1, 'La asignación original queda preservada para revisión');
assert.equal(cleanedFuture.blockedEpisodeAssignments[0].slot.ep, 'Episodio 4');
assert.ok(cleanedFuture.waitlist.some(entry => entry.id === 'a1'), 'El anime pasa a espera si no conserva otra asignación válida');

const validBackup = structuredClone(futureBackup);
validBackup.schedule.lunes = [{id:'a1',ep:'Episodio 3'}];
const cleanedValid = validate(validBackup);
assert.equal(cleanedValid.schedule.lunes[0].ep, 'Episodio 3', 'Un episodio emitido se conserva');
assert.equal(cleanedValid.blockedEpisodeAssignments.length, 0);

const legacyBackup = {
  anime:[{id:'legacy',title:'Anime antiguo',status:'watching',watched:0,episodes:12}],
  schedule:{lunes:[{id:'legacy',ep:'Episodio 1'}],martes:[],miércoles:[],jueves:[],viernes:[],sábado:[],domingo:[]}
};
assert.equal(validate(legacyBackup).schedule.lunes.length, 1, 'Respaldos antiguos sin metadatos se conservan sin inventar límites');

const malformed = structuredClone(futureBackup);
malformed.anime[0].episodeAvailability.availableEpisodes = -1;
assert.throws(() => validate(malformed), /dato inválido de disponibilidad/, 'Metadatos corruptos no deben importarse');

const invalidSchedule = {anime:[{title:'Anime'}],schedule:{lunes:[],martes:'incorrecto'}};
assert.throws(() => validate(invalidSchedule), /formato incorrecto/, 'Una agenda mal formada se rechaza');

const restoreStart = index.indexOf('async function restoreFallbackStorage(){');
const restoreEnd = index.indexOf('\nfunction anime(id)', restoreStart);
assert.ok(restoreStart >= 0 && restoreEnd > restoreStart, 'fallback restore function exists');
const restoreCode = index.slice(restoreStart, restoreEnd);

async function restore(localData, fallbackData, duringRead = null) {
  const storage = new Map();
  if (localData) storage.set('animeweek', JSON.stringify(localData));
  const context = {
    localStorage: {
      getItem: key => storage.get(key) || null,
      setItem: (key, value) => storage.set(key, value)
    },
    idbRequest: async (_mode, _value, key) => {
      if (key !== 'animeweek') return null;
      if (duringRead) duringRead(storage, context);
      return fallbackData;
    },
    STORAGE_KEY:'animeweek',
    PROFILE_KEY:'profile',
    data: localData ? structuredClone(localData) : {anime:[],schedule:{}},
    profile:{},
    showSaveStatus:()=>{},
    render:()=>{},
    renderProfile:()=>{},
    console,
    JSON,
    Number,
    Array
  };
  vm.createContext(context);
  vm.runInContext(restoreCode, context);
  await context.restoreFallbackStorage();
  return context.data;
}

(async () => {
  const localNewer = await restore(
    {updatedAt:200,anime:[{id:'local',title:'Local'}],schedule:{}},
    {updatedAt:100,anime:[{id:'old',title:'Antiguo'}],schedule:{}}
  );
  assert.equal(localNewer.anime[0].id, 'local', 'Una copia IndexedDB antigua no sobrescribe localStorage reciente');

  const fallbackNewer = await restore(
    {updatedAt:100,anime:[{id:'old',title:'Antiguo'}],schedule:{}},
    {updatedAt:200,anime:[{id:'new',title:'Nuevo'}],schedule:{}}
  );
  assert.equal(fallbackNewer.anime[0].id, 'new', 'Se recupera la copia local con fecha más reciente');

  const recovered = await restore(null,{anime:[{id:'recovered',title:'Recuperado'}],schedule:{}});
  assert.equal(recovered.anime[0].id,'recovered','IndexedDB recupera datos si localStorage no es válido');

  const concurrent = await restore(
    {updatedAt:100,anime:[{id:'initial',title:'Inicial'}],schedule:{}},
    {updatedAt:200,anime:[{id:'fallback',title:'Fallback'}],schedule:{}},
    (storage, context) => {
      const newer = {updatedAt:300,anime:[{id:'newer',title:'Guardado durante la lectura'}],schedule:{}};
      context.data = newer;
      storage.set('animeweek', JSON.stringify(newer));
    }
  );
  assert.equal(concurrent.anime[0].id,'newer','La recuperación no sobrescribe un guardado hecho mientras IndexedDB respondía');

  const memoryOnly = await restore(
    {updatedAt:100,anime:[{id:'initial',title:'Inicial'}],schedule:{}},
    {updatedAt:200,anime:[{id:'fallback',title:'Fallback'}],schedule:{}},
    (storage, context) => {
      const newer = {updatedAt:300,anime:[{id:'memory',title:'Guardado en memoria'}],schedule:{}};
      context.data = newer;
      storage.delete('animeweek');
    }
  );
  assert.equal(memoryOnly.anime[0].id,'memory','Un respaldo antiguo no reemplaza datos recientes en memoria aunque localStorage falle');

  assert.match(index, /saveQueue=saveQueue\.catch/, 'Las escrituras IndexedDB se serializan');
  assert.match(index, /data\.updatedAt=Date\.now\(\)/, 'Cada guardado registra una marca temporal');
  assert.match(index, /incomingStamp<currentStamp/, 'La importación advierte cuando el respaldo es anterior');
  console.log('Backup integrity and stale-storage checks passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
