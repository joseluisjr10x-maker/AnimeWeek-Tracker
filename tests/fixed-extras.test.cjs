const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const EpisodeAvailability = require('../web/episode-availability.js');
const html = fs.readFileSync(require('node:path').join(__dirname, '..', 'web', 'index.html'), 'utf8');

function between(start, end) {
  const a = html.indexOf(start);
  const b = html.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `No se encontró bloque ${start}`);
  return html.slice(a, b);
}

const days = ['lunes','martes','miércoles','jueves','viernes','sábado','domingo'];
const library = {
  queued: {id:'queued',status:'planned',watched:2,episodeAvailability:{source:'AniList',totalEpisodes:12,airedEpisodes:12,availableEpisodes:12,known:true}},
  scheduled: {id:'scheduled',status:'watching',watched:4,episodeAvailability:{source:'AniList',totalEpisodes:12,airedEpisodes:12,availableEpisodes:12,known:true}},
  airing: {id:'airing',status:'airing',watched:1,episodeAvailability:{source:'AniList',totalEpisodes:12,airedEpisodes:2,availableEpisodes:2,known:true}},
  completed: {id:'completed',status:'completed',watched:12,episodes:12}
};
const data = {
  anime: Object.values(library),
  waitlist: [{id:'queued'}],
  schedule: {
    lunes: [{id:'scheduled'},{id:'airing'}],
    martes: [{id:'old'}],
    miércoles: [], jueves: [], viernes: [], sábado: [], domingo: []
  },
  doneSlots: {}
};
const stored = new Map();
const dom = new Map();
const context = {
  FIXED_DAYS: days,
  fixed: [{day:'Lunes',id:'scheduled',ep:'Episodio 5'}],
  fixedLimits: Object.fromEntries(days.map(day=>[day,1])),
  fixedExtrasDraft: null,
  data,
  anime: id => library[id] || null,
  aniListConfirmedDay: a => a?.id === 'airing' ? 'lunes' : '',
  isScheduled: id => Object.values(data.schedule).some(list=>list.some(slot=>slot?.id===id)),
  esc: value => String(value ?? ''),
  modal: () => {},
  closeModal: () => {},
  render: () => {},
  save: () => {},
  alert: message => { context.lastAlert = message; },
  console,
  document: {getElementById: id => dom.get(id) || null},
  localStorage: {getItem:key=>stored.get(key)||null,setItem:(key,value)=>stored.set(key,value)},
  queueRemovedAgendaAnime: (id,reason) => { if(!data.waitlist.some(x=>x.id===id))data.waitlist.push({id,reason}); },
  promoteWaitingQueue: () => {},
  window: {EpisodeAvailability},
  episodeAvailabilityFor: a => EpisodeAvailability.get(a),
  canScheduleEpisode: (a,episode) => EpisodeAvailability.canSchedule(a,episode)
};
vm.createContext(context);
vm.runInContext(
  between('function fixedAnimeIsAiring(a){','// Restore fixed extras and per-day caps') +
  between("function visualPickerCandidates(mode='agenda'){","function visualPickerCard(a,selectedId){") +
  between('function saveSlot(day,index,kind,chosenId){','function addSlot(day){'),
  context
);
const run = code => vm.runInContext(code, context);

// Opening the settings must create an isolated draft and leave live assignments untouched.
const before = JSON.stringify(context.fixed);
run('configureFixedExtras()');
assert.equal(JSON.stringify(context.fixed), before, 'Abrir la configuración no debe borrar ni cambiar extras guardados');
assert.equal(context.fixedExtrasDraft.items[0].day, 'lunes', 'Los días guardados deben normalizarse sin perder asignaciones');

// Only queued or scheduled anime that are not airing can be selected.
assert.equal(run('fixedAnimeEligible(anime("queued"))'), true, 'Los animes en espera son elegibles');
assert.equal(run('fixedAnimeEligible(anime("scheduled"))'), true, 'Los animes de agenda no emitidos son elegibles');
assert.equal(run('fixedAnimeEligible(anime("airing"))'), false, 'Los animes en emisión nunca son elegibles');
assert.equal(run('fixedAnimeEligible(anime("completed"))'), false, 'Un anime fuera de espera y agenda no es elegible');
assert.deepEqual(Array.from(run('visualPickerCandidates().map(a=>a.id)')), ['queued','scheduled'], 'El selector debe mostrar solo espera y agenda no emitida');

// Replacing an agenda slot with another scheduled title must move it, not duplicate it.
run('saveSlot("martes",0,"main","scheduled")');
assert.equal(data.schedule.lunes[0].id, '', 'El anime elegido debe salir de su espacio anterior');
assert.equal(data.schedule.martes[0].id, 'scheduled', 'El anime elegido debe ocupar el nuevo espacio');
assert.equal(data.schedule.lunes[1].id, 'airing', 'El anime en emisión debe permanecer intacto');
assert.ok(data.waitlist.some(x=>x.id==='old'), 'El anime reemplazado debe conservarse en espera');

// Daily cap changes must update the add control immediately.
let addButton={disabled:true,textContent:''};
dom.set('fixedAdd-lunes',addButton);
context.fixedExtrasDraft={items:[{day:'lunes',id:'queued'}],limits:Object.fromEntries(days.map(day=>[day,1]))};
run('updateFixedDraftLimit("lunes",2)');
assert.equal(addButton.disabled,false,'Aumentar el límite debe habilitar inmediatamente otro extra');
assert.equal(addButton.textContent,'＋ Añadir anime (1/2)','El contador debe actualizarse al escribir');
run('updateFixedDraftLimit("lunes",1)');
assert.equal(addButton.disabled,true,'Reducir el límite al total actual debe deshabilitar añadir');

// Confirming an extra must keep the config modal open and preserve the draft.
let closeCount=0, modalCount=0;
context.closeModal=()=>{closeCount++;};
context.modal=()=>{modalCount++;};
context.fixedExtrasDraft={items:[],limits:Object.fromEntries(days.map(day=>[day,2]))};
run('acceptFixedDraftAnime("lunes","queued")');
assert.equal(context.fixedExtrasDraft.items.length,1,'La elección confirmada debe añadirse al borrador');
assert.equal(context.fixedExtrasDraft.items[0].id,'queued','Debe guardarse el anime elegido');
assert.equal(closeCount,0,'Confirmar no debe cerrar el modal ni retroceder el historial');
assert.equal(modalCount,1,'La configuración debe volver a mostrarse directamente');

// Home daily plan must retain main agenda entries and include all configured fixed extras for that day.
context.fixed=[
  {day:'lunes',id:'scheduled',ep:'Episodio 5'},
  {day:'lunes',id:'queued',ep:'Episodio 3'},
  {day:'martes',id:'airing',ep:'Episodio 2'}
];
context.getTodayName=()=> 'lunes';
vm.runInContext(between('function getTodayPlanItems(day=getTodayName()){','function renderHome(){'),context);
const todayPlan=run('getTodayPlanItems("lunes")');
const todayFixed=todayPlan.filter(x=>x.kind==='fixed');
assert.deepEqual(Array.from(todayFixed.map(x=>x.id)),['scheduled','queued'],'El plan de hoy debe incluir todos los extras fijos configurados ese día');
assert.ok(todayFixed.every(x=>x.label==='Extra fijo'),'Los extras deben identificarse como extras fijos');
assert.equal(todayPlan.filter(x=>x.kind==='main').length,2,'El plan debe conservar los espacios normales de agenda');
const tuesdayPlan=run('getTodayPlanItems("martes")');
assert.deepEqual(Array.from(tuesdayPlan.filter(x=>x.kind==='fixed').map(x=>x.id)),['airing'],'Solo deben aparecer extras fijos del día solicitado');
console.log('OK: extras fijos, elegibilidad visual y cambio de anime sin duplicados.');
