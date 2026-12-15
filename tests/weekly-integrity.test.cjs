const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const EpisodeAvailability = require('../web/episode-availability.js');
const html = fs.readFileSync(require('path').join(__dirname, '..', 'web', 'index.html'), 'utf8');
function sliceBetween(start, end) {
  const a = html.indexOf(start); const b = html.indexOf(end, a);
  assert(a >= 0 && b > a, `No se encontró bloque ${start}`);
  return html.slice(a, b);
}
const helperCode = sliceBetween('function aniListConfirmedDay(a){', 'async function previewWeeklyRenewal(manual=false){');
const continuityCode = sliceBetween('function isEmptyAgendaSlot(slot){', 'function aniListConfirmedDay(a){');
const scheduledCode = sliceBetween('function isScheduled(id){', 'function queueEntry(id,reason){');
const applyCode = sliceBetween('function applyWeeklyRenewal(){', '// Reorganización manual de la semana ACTUAL.');
const library = {
  existing: {id:'existing', title:'Anime existente', status:'airing', watched:2, nextLabel:'Episodio 3', episodeAvailability:{source:'AniList',totalEpisodes:12,airedEpisodes:3,availableEpisodes:3,known:true}},
  blocker: {id:'blocker', title:'Anime que ocupa el día', status:'watching', watched:1, episodeAvailability:{source:'AniList',totalEpisodes:12,airedEpisodes:12,availableEpisodes:12,known:true}},
  waiting: {id:'waiting', title:'Anime en espera', status:'planned', watched:0, episodeAvailability:{source:'AniList',totalEpisodes:12,airedEpisodes:12,availableEpisodes:12,known:true}},
  airingWait: {id:'airingWait', title:'Emisión en espera', status:'airing', watched:0, episodeAvailability:{source:'AniList',totalEpisodes:12,airedEpisodes:1,availableEpisodes:1,known:true}}
};
const context = {
  data: {},
  anime: id => library[id],
  calendarEntryForAnime: a => (a && (a.id === 'existing' || a.id === 'airingWait')) ? {airingAt: 99} : null,
  airingDayFromTimestamp: () => 'miércoles',
  getAgendaCapacities: () => ({lunes:1,martes:1,miércoles:1,jueves:0,viernes:0,sábado:0,domingo:0}),
  isoWeekKey: () => '2026-W45',
  shuffleNonAiringSlots: schedule => ({schedule,moves:[]}),
  isWeeklyFixedAnime: () => false,
  isSpecialExtra: () => false,
  scheduleCount: (schedule, day) => (schedule[day] || []).length,
  structuredClone: value => structuredClone(value),
  WEEK_DAYS: ['lunes','martes','miércoles','jueves','viernes','sábado','domingo'],
  console,
  window: {AgendaPriorityEngine: {calculateAllocationScore: () => ({allocationScore:0,priorityScore:0}),calculatePriorityScore: () => ({score:50})}, EpisodeAvailability},
  episodeAvailabilityFor: (a,p) => p?.animeUpdates?.[a?.id]?.episodeAvailability || EpisodeAvailability.get(a),
  canScheduleEpisode: (a,episode,p) => EpisodeAvailability.canSchedule(a,episode,p?.animeUpdates?.[a?.id]?.episodeAvailability || EpisodeAvailability.get(a)),
  alert: message => { context.lastAlert = message; },
  confirm: () => true,
  closeModal: () => {},
  save: () => { context.saved = true; },
  document: {getElementById: () => null}
};
vm.createContext(context);
vm.runInContext(helperCode + '\n' + continuityCode + '\n' + scheduledCode + '\n' + applyCode, context);
const run = (code) => vm.runInContext(code, context);
const days = ['lunes','martes','miércoles','jueves','viernes','sábado','domingo'];
const capacities = {lunes:1,martes:1,miércoles:1,jueves:0,viernes:0,sábado:0,domingo:0};

// Continuidad: si el episodio 1 ya está asignado al miércoles, los episodios 2 y 3
// no pueden adelantarse al lunes o martes durante el relleno automático de la semana.
library.newSeries = {id:'newSeries',title:'Serie nueva',status:'planned',watched:0,episodes:12,episodeAvailability:{source:'AniList',totalEpisodes:12,airedEpisodes:12,availableEpisodes:12,known:true}};
context.getAgendaCapacities = () => ({lunes:1,martes:1,miércoles:1,jueves:1,viernes:1,sábado:0,domingo:0});
const continuityProposal = {
  schedule:{lunes:[],martes:[],miércoles:[{id:'newSeries',ep:'Episodio 1'}],jueves:[],viernes:[],sábado:[],domingo:[]},
  animeUpdates:{},airingInfo:{},doneEpisodeKeys:{},filledSlots:[],duplicateSlotsRemoved:[],waitlist:[]
};
context.fillEveryAvailableSlot(continuityProposal,['newSeries'],[]);
assert.deepStrictEqual(Array.from(continuityProposal.schedule.lunes),[], 'No debe adelantar el episodio 2 al lunes');
assert.deepStrictEqual(Array.from(continuityProposal.schedule.martes),[], 'No debe adelantar el episodio 2 al martes');
assert.strictEqual(continuityProposal.schedule.miércoles[0].ep,'Episodio 1');
assert.strictEqual(continuityProposal.schedule.jueves[0].ep,'Episodio 2');
assert.strictEqual(continuityProposal.schedule.viernes[0].ep,'Episodio 3');
assert.deepStrictEqual(Array.from(context.validateWeeklyProposal(continuityProposal,[])),[], 'La secuencia cronológica válida debe pasar la validación');

// La validación debe detectar explícitamente una secuencia invertida en días distintos.
const reversedEpisodes = {schedule:{lunes:[{id:'newSeries',ep:'Episodio 3'}],martes:[],miércoles:[{id:'newSeries',ep:'Episodio 1'}]},waitlist:[]};
assert(context.validateWeeklyProposal(reversedEpisodes,[]).some(x=>x.includes('secuencia de episodios inválida')), 'Debe bloquear episodio 3 antes del episodio 1');

// A09/A10: queued title must not take the old slot while an airing anchor is recalculated.
context.data = {
  schedule: {lunes:[{id:'existing',ep:'Episodio 3'}], martes:[{id:'existing',ep:'Episodio 4'}], miércoles:[{id:'blocker',ep:'Episodio 2'}]},
  doneSlots: {}, waitlist: [{id:'waiting',reason:'random'}], settings: {}
};
let proposal = context.makeWeeklyProposal();
assert.strictEqual(proposal.promoted.length, 0, 'La promoción debe diferirse durante la preparación');
context.prepareAiringAnchor(proposal, 'existing', 'miércoles', 4, 3, capacities, days);
context.restoreMissingWeeklyAssignments(proposal, proposal.protectedAssignments);
context.promoteWaitlistIntoProposal(proposal, context.data.waitlist, capacities);
assert((proposal.schedule.lunes||[]).some(x=>x.id==='existing'), 'El anime existente debe conservar el lunes');
assert(!(proposal.schedule.martes||[]).some(x=>x.id==='existing'), 'El episodio futuro E4 debe retirarse cuando AniList solo confirma hasta E3');
assert(!(proposal.schedule.lunes||[]).some(x=>x.id==='waiting'), 'El anime en espera no puede reemplazar al existente');
assert((proposal.schedule.martes||[]).some(x=>x.id==='waiting'), 'La lista de espera puede ocupar el hueco liberado al retirar un episodio futuro no disponible');
assert.strictEqual(proposal.waitlist.length, 0, 'El título sale de espera al ocupar un espacio realmente libre');
assert.deepStrictEqual(Array.from(context.validateWeeklyProposal(proposal, proposal.protectedAssignments)), []);

// Si hay un hueco real, la promoción se hace en el hueco y no desplaza la agenda previa.
context.getAgendaCapacities = () => ({lunes:1,martes:1,miércoles:1,jueves:1,viernes:0,sábado:0,domingo:0});
proposal = context.makeWeeklyProposal();
context.prepareAiringAnchor(proposal, 'existing', 'miércoles', 4, 3, {lunes:1,martes:1,miércoles:1,jueves:0,viernes:0,sábado:0,domingo:0}, days);
context.restoreMissingWeeklyAssignments(proposal, proposal.protectedAssignments);
context.promoteWaitlistIntoProposal(proposal, context.data.waitlist, {lunes:1,martes:1,miércoles:1,jueves:1,viernes:0,sábado:0,domingo:0});
assert((proposal.schedule.lunes||[]).some(x=>x.id==='existing'), 'La asignación previa se conserva');
assert((proposal.schedule.martes||[]).some(x=>x.id==='waiting'), 'La lista de espera puede ocupar el día liberado por el episodio futuro');
assert.strictEqual(proposal.waitlist.length, 0);
assert.deepStrictEqual(Array.from(context.validateWeeklyProposal(proposal, proposal.protectedAssignments)), []);

// Regresión domingo: una emisión que ya estaba asignada el domingo debe seguir ese día
// aunque la renovación recalcule su episodio y la lista de espera tenga títulos pendientes.
context.data = {
  schedule: {domingo:[{id:'existing',ep:'Episodio 3'}],lunes:[]},
  doneSlots: {},
  waitlist: [{id:'waiting',reason:'random'},{id:'airingWait',reason:'airing'}],
  settings: {}
};
context.getAgendaCapacities = () => ({lunes:1,martes:0,miércoles:0,jueves:0,viernes:0,sábado:0,domingo:1});
proposal = context.makeWeeklyProposal();
context.prepareAiringAnchor(proposal, 'existing', 'domingo', 4, 3, context.getAgendaCapacities(), days);
proposal.airingInfo.airingWait = {latestAired:1,nextEpisode:2,targetDay:'domingo'};
proposal.animeUpdates = {airingWait:{status:'airing',airingDay:'domingo'}};
context.restoreMissingWeeklyAssignments(proposal, proposal.protectedAssignments);
context.promoteWaitlistIntoProposal(proposal, context.data.waitlist, context.getAgendaCapacities());
assert((proposal.schedule.domingo||[]).some(x=>x.id==='existing'), 'La emisión del domingo no debe desaparecer al renovar');
assert((proposal.schedule.domingo||[]).some(x=>x.id==='existing' && x.ep==='Episodio 3'), 'El episodio de emisión debe anclar el último capítulo ya emitido, no el próximo');
assert((proposal.schedule.lunes||[]).some(x=>x.id==='waiting'), 'Un título normal puede usar un día libre');
assert(!(proposal.schedule.lunes||[]).some(x=>x.id==='airingWait'), 'Una emisión confirmada del domingo nunca debe enviarse al lunes');
assert(proposal.waitlist.some(x=>x.id==='airingWait'), 'La emisión sin capacidad en su día permanece en espera');
assert.deepStrictEqual(Array.from(context.validateWeeklyProposal(proposal, proposal.protectedAssignments)), []);

// La validación debe detectar si el anime sigue en la agenda, pero perdió su día original.
const lostSunday = {schedule:{domingo:[],lunes:[{id:'existing',ep:'Episodio 4'}]},waitlist:[]};
assert(context.validateWeeklyProposal(lostSunday,[{id:'existing',day:'domingo',slot:{id:'existing',ep:'Episodio 3'}}]).some(x=>x.includes('domingo')));

// Capacidad estricta jueves-domingo: mover una emisión al jueves no debe duplicarla
// al restaurar su ubicación anterior del domingo.
const weekendCaps = {lunes:0,martes:0,miércoles:0,jueves:1,viernes:1,sábado:1,domingo:1};
context.getAgendaCapacities = () => weekendCaps;
context.data = {
  schedule: {lunes:[],martes:[],miércoles:[],jueves:[],viernes:[],sábado:[],domingo:[{id:'existing',ep:'Episodio 3'}]},
  doneSlots: {}, waitlist: [], settings: {}
};
proposal = context.makeWeeklyProposal();
context.prepareAiringAnchor(proposal, 'existing', 'jueves', 4, 3, weekendCaps, days);
context.restoreMissingWeeklyAssignments(proposal, proposal.protectedAssignments);
assert.equal((proposal.schedule.jueves||[]).filter(x=>x?.id).length,1,'Jueves no debe superar su límite de 1');
assert.equal((proposal.schedule.domingo||[]).filter(x=>x?.id).length,0,'El slot anterior del domingo debe sustituirse al anclar el anime al jueves');
assert.deepStrictEqual(Array.from(context.validateWeeklyProposal(proposal,proposal.protectedAssignments,weekendCaps)),[]);

// Si un día ya está lleno, restaurar una asignación antigua debe conservar el anime
// en la lista de espera en lugar de añadir un segundo slot.
context.data = {schedule:{lunes:[],martes:[],miércoles:[],jueves:[],viernes:[],sábado:[],domingo:[{id:'blocker',ep:'Episodio 2'}]},doneSlots:{},waitlist:[],settings:{}};
proposal = {schedule:structuredClone(context.data.schedule),waitlist:[],dayConflicts:[],airingInfo:{}};
context.restoreMissingWeeklyAssignments(proposal,[{id:'existing',day:'domingo',slot:{id:'existing',ep:'Episodio 3'}}]);
assert.equal((proposal.schedule.domingo||[]).filter(x=>x?.id).length,1,'La restauración no puede exceder el límite del domingo');
assert(proposal.waitlist.some(x=>x.id==='existing'),'El anime desplazado por capacidad debe conservarse en espera');
assert.deepStrictEqual(Array.from(context.validateWeeklyProposal(proposal,[{id:'existing',day:'domingo',slot:{id:'existing',ep:'Episodio 3'}}],weekendCaps)),[]);

// La validación final también debe bloquear cualquier día que exceda su configuración.
const overCapacity = {schedule:{lunes:[],martes:[],miércoles:[],jueves:[],viernes:[],sábado:[],domingo:[{id:'existing'},{id:'blocker'}]},waitlist:[]};
assert(context.validateWeeklyProposal(overCapacity,[],weekendCaps).some(x=>x.includes('domingo supera la capacidad')));

// A12: recuperar una asignación desaparecida y bloquear una propuesta inconsistente.
context.getAgendaCapacities = () => ({...weekendCaps,lunes:1});
const missing = {schedule:{lunes:[]}, waitlist:[], protectedAssignments:[{id:'existing',day:'lunes',slot:{id:'existing',ep:'Episodio 3'}}]};
context.restoreMissingWeeklyAssignments(missing, missing.protectedAssignments);
assert((missing.schedule.lunes||[]).some(x=>x.id==='existing'));
const invalid = {schedule:{lunes:[]},waitlist:[]};
assert(context.validateWeeklyProposal(invalid,[{id:'existing'}]).length > 0);
context.window.__weeklyProposal = {...invalid, weekKey:'2026-W45', protectedAssignments:[{id:'existing'}]};
context.saved = false;
context.applyWeeklyRenewal();
assert.strictEqual(context.saved, false, 'La renovación inválida debe abortarse sin guardar datos');
assert(String(context.lastAlert||'').includes('No se modificó ningún dato'), 'Debe explicar que no se modificaron datos');

// A09: la etiqueta "En agenda" solo se deriva de los siete días visibles, no de claves obsoletas.
context.data = {schedule:{legacy:[{id:'existing'}], lunes:[]}};
assert.strictEqual(context.isScheduled('existing'), false);
context.data.schedule.lunes=[{id:'existing'}];
assert.strictEqual(context.isScheduled('existing'), true);

console.log('OK: pruebas de regresión de integridad semanal aprobadas (incluye bloqueo transaccional).');
