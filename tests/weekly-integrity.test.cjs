const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
// Keep the weekly-integrity guard aligned with the current agenda persistence shape.
const html = fs.readFileSync(require('path').join(__dirname, '..', 'web', 'index.html'), 'utf8');
function sliceBetween(start, end) {
  const a = html.indexOf(start); const b = html.indexOf(end, a);
  assert(a >= 0 && b > a, `No se encontró bloque ${start}`);
  return html.slice(a, b);
}
const metadataCode = sliceBetween('function episodeMetadataFromAniList(media,checkedAt=', 'async function ensureAniListEpisodeMetadata(a,force=false){');
const continuityCode = sliceBetween('function isEmptyAgendaSlot(slot){', 'function aniListConfirmedDay(a){');
const helperCode = sliceBetween('function aniListConfirmedDay(a){', 'async function previewWeeklyRenewal(manual=false){');
assert.match(html,/Si quedan huecos, considerar también animes compatibles de la lista de espera/,'La reorganización debe poder usar animes compatibles en espera para cubrir huecos');
assert.match(html,/data\.waitlist=\(data\.waitlist\|\|\[\]\)\.filter\(entry=>!assignedIds\.has\(entry\.id\)\)/,'Al promover un anime a la agenda debe retirarse de la lista de espera');
const anchorCode = sliceBetween('function prepareAiringAnchor(proposal,id,targetDay,nextEpisode,latestAired,capacities,days){', 'function normalizeNonAiringSlots(proposal, sourceIds, days){');
const scheduledCode = sliceBetween('function isScheduled(id){', 'function queueEntry(id,reason){');
const applyCode = sliceBetween('function applyWeeklyRenewal(){', '// Reorganización manual de la semana ACTUAL.');
const library = {
  existing: {id:'existing', title:'Anime existente', status:'airing', watched:2, nextLabel:'Episodio 3', episodes:12, totalEpisodesKnown:true, airedEpisodes:3, airedEpisodesKnown:true, anilistStatus:'RELEASING'},
  blocker: {id:'blocker', title:'Anime que ocupa el día', status:'watching', watched:1},
  waiting: {id:'waiting', title:'Anime en espera', status:'planned', watched:0, episodes:12, totalEpisodesKnown:true, airedEpisodes:12, airedEpisodesKnown:true, anilistStatus:'FINISHED'},
  airingWait: {id:'airingWait', title:'Emisión en espera', status:'airing', watched:0, episodes:12, totalEpisodesKnown:true, airedEpisodes:3, airedEpisodesKnown:true, anilistStatus:'RELEASING'}
};
const context = {
  data: {},
  anime: id => library[id],
  calendarEntryForAnime: a => (a && (a.id === 'existing' || a.id === 'airingWait')) ? {airingAt: 99} : null,
  airingDayFromTimestamp: () => 'miércoles',
  getAgendaCapacities: () => ({lunes:1,martes:1,miércoles:1,jueves:0,viernes:0,sábado:0,domingo:0}),
  isoWeekKey: () => '2026-W45',
  shuffleNonAiringSlots: schedule => ({schedule,moves:[]}),
  canScheduleEpisode: () => ({ok:true}),
  isWeeklyFixedAnime: () => false,
  isSpecialExtra: () => false,
  scheduleCount: (schedule, day) => (schedule[day] || []).length,
  structuredClone: value => structuredClone(value),
  WEEK_DAYS: ['lunes','martes','miércoles','jueves','viernes','sábado','domingo'],
  console,
  window: {AgendaPriorityEngine: {calculateAllocationScore: () => ({allocationScore:0,priorityScore:0}),calculatePriorityScore: () => ({score:50})}},
  alert: message => { context.lastAlert = message; },
  confirm: () => true,
  closeModal: () => {},
  save: () => { context.saved = true; },
  document: {getElementById: () => null}
};
vm.createContext(context);
context.slotEpisodeNumber = slot => Number(String(slot?.ep||'').match(/[0-9]+/)?.[0]||0);
vm.runInContext(metadataCode + '\n' + helperCode + '\n' + continuityCode + '\n' + anchorCode + '\n' + scheduledCode + '\n' + applyCode, context);
const run = (code) => vm.runInContext(code, context);
const days = ['lunes','martes','miércoles','jueves','viernes','sábado','domingo'];
const capacities = {lunes:1,martes:0,miércoles:1,jueves:0,viernes:0,sábado:0,domingo:0};
let proposal;

// Continuidad: no adelantar episodios antes del primer día asignado.
library.newSeries = {id:'newSeries',title:'Serie nueva',status:'planned',watched:0,episodes:12,totalEpisodes:12,totalEpisodesKnown:true,airedEpisodes:12,airedEpisodesKnown:true,episodeMetadataSource:'AniList',anilistStatus:'FINISHED'};
context.getAgendaCapacities = () => ({lunes:1,martes:1,miércoles:1,jueves:1,viernes:1,sábado:0,domingo:0});
const continuityProposal = {
  schedule:{lunes:[],martes:[],miércoles:[{id:'newSeries',ep:'Episodio 1'}],jueves:[],viernes:[],sábado:[],domingo:[]},
  animeUpdates:{},airingInfo:{},doneEpisodeKeys:{},filledSlots:[],duplicateSlotsRemoved:[],waitlist:[]
};
context.fillEveryAvailableSlot(continuityProposal,['newSeries'],[]);
assert.deepStrictEqual(Array.from(continuityProposal.schedule.lunes),[]);
assert.deepStrictEqual(Array.from(continuityProposal.schedule.martes),[]);
assert.strictEqual(continuityProposal.schedule.jueves[0].ep,'Episodio 2');
assert.strictEqual(continuityProposal.schedule.viernes[0].ep,'Episodio 3');
assert.deepStrictEqual(Array.from(context.validateWeeklyProposal(continuityProposal,[])),[]);
const reversedEpisodes = {schedule:{lunes:[{id:'newSeries',ep:'Episodio 3'}],martes:[],miércoles:[{id:'newSeries',ep:'Episodio 1'}]},waitlist:[]};
assert(context.validateWeeklyProposal(reversedEpisodes,[]).some(x=>x.includes('secuencia de episodios inválida')));
const reversedAiringEpisodes = {schedule:{lunes:[{id:'existing',ep:'Episodio 3'}],martes:[{id:'existing',ep:'Episodio 2'}]},waitlist:[]};
assert(context.validateWeeklyProposal(reversedAiringEpisodes,[]).some(x=>x.includes('secuencia de episodios inválida')),'La emisión también debe respetar el orden cronológico de capítulos');

// Regresión domingo: conservar solo el episodio que ya se emitió; nunca adelantar el siguiente estreno.
context.data = {schedule:{lunes:[],martes:[],miércoles:[],jueves:[],viernes:[],sábado:[],domingo:[{id:'existing',ep:'Episodio 3'}]},doneSlots:{},waitlist:[{id:'waiting',reason:'random'},{id:'airingWait',reason:'airing'}],settings:{}};
context.getAgendaCapacities = () => ({lunes:1,martes:0,miércoles:0,jueves:0,viernes:0,sábado:0,domingo:1});
proposal = context.makeWeeklyProposal();
context.prepareAiringAnchor(proposal,'existing','domingo',4,3,context.getAgendaCapacities(),days);
proposal.airingInfo.airingWait={latestAired:1,nextEpisode:2,targetDay:'domingo'};
proposal.animeUpdates={airingWait:{status:'airing',airingDay:'domingo'}};
context.restoreMissingWeeklyAssignments(proposal,proposal.protectedAssignments);
context.promoteWaitlistIntoProposal(proposal,context.data.waitlist,context.getAgendaCapacities());
assert((proposal.schedule.domingo||[]).some(x=>x.id==='existing'&&x.ep==='Episodio 3'),'La asignación emitida del domingo debe conservarse');
assert(!(proposal.schedule.lunes||[]).some(x=>x.id==='existing'),'La emisión del domingo no debe moverse al lunes');
assert(!(proposal.schedule.domingo||[]).some(x=>x.id==='existing'&&x.ep==='Episodio 4'),'El próximo estreno no debe entrar en agenda');
assert(proposal.waitlist.some(x=>x.id==='airingWait'),'La emisión sin espacio confirmado debe permanecer en espera');
assert.deepStrictEqual(Array.from(context.validateWeeklyProposal(proposal,proposal.protectedAssignments)),[]);

// Capacidad: restaurar una asignación no debe superar el límite ni perder el anime.
const oneSlotPerDay={lunes:0,martes:0,miércoles:0,jueves:0,viernes:0,sábado:0,domingo:1};
context.getAgendaCapacities=()=>oneSlotPerDay;
context.data={schedule:{lunes:[],martes:[],miércoles:[],jueves:[],viernes:[],sábado:[],domingo:[{id:'blocker',ep:'Episodio 2'}]},doneSlots:{},waitlist:[],settings:{}};
const capacityProposal={schedule:structuredClone(context.data.schedule),waitlist:[],dayConflicts:[],airingInfo:{}};
context.restoreMissingWeeklyAssignments(capacityProposal,[{id:'existing',day:'domingo',slot:{id:'existing',ep:'Episodio 3'}}]);
assert.equal((capacityProposal.schedule.domingo||[]).filter(x=>x?.id).length,1);
assert(capacityProposal.waitlist.some(x=>x.id==='existing'),'El anime desplazado por capacidad debe permanecer en espera');

// A09/A10: queued title must not take the old slot while an airing anchor is recalculated.
context.getAgendaCapacities = () => capacities;
context.data = {
  schedule: {lunes:[{id:'existing',ep:'Episodio 3'}], martes:[{id:'existing',ep:'Episodio 4'}], miércoles:[{id:'blocker',ep:'Episodio 2'}]},
  doneSlots: {}, waitlist: [{id:'waiting',reason:'random'}], settings: {}
};
proposal = context.makeWeeklyProposal();
assert.strictEqual(proposal.promoted.length, 0, 'La promoción debe diferirse durante la preparación');
context.prepareAiringAnchor(proposal, 'existing', 'miércoles', 4, 3, capacities, days);
context.restoreMissingWeeklyAssignments(proposal, proposal.protectedAssignments);
context.promoteWaitlistIntoProposal(proposal, context.data.waitlist, capacities);
assert((proposal.schedule.lunes||[]).some(x=>x.id==='existing'), 'El anime existente debe conservar el lunes');
assert(!(proposal.schedule.martes||[]).some(x=>x.id==='existing'), 'El episodio 4 no puede permanecer programado porque todavía no está emitido');
assert(!(proposal.schedule.miércoles||[]).some(x=>x.id==='existing'), 'El próximo episodio no debe asignarse antes de estrenarse');
assert(!(proposal.schedule.lunes||[]).some(x=>x.id==='waiting'), 'El anime en espera no puede reemplazar al existente');
assert.strictEqual(proposal.waitlist.length, 1, 'Si no hay espacio libre, el título permanece en espera');
assert.deepStrictEqual(Array.from(context.validateWeeklyProposal(proposal, proposal.protectedAssignments)), []);

// Si hay un hueco real, la promoción se hace en el hueco y no desplaza la agenda previa.
context.getAgendaCapacities = () => ({lunes:1,martes:1,miércoles:1,jueves:1,viernes:0,sábado:0,domingo:0});
proposal = context.makeWeeklyProposal();
context.prepareAiringAnchor(proposal, 'existing', 'miércoles', 4, 3, {lunes:1,martes:0,miércoles:1,jueves:0,viernes:0,sábado:0,domingo:0}, days);
context.restoreMissingWeeklyAssignments(proposal, proposal.protectedAssignments);
context.promoteWaitlistIntoProposal(proposal, context.data.waitlist, {lunes:1,martes:0,miércoles:1,jueves:1,viernes:0,sábado:0,domingo:0});
assert((proposal.schedule.lunes||[]).some(x=>x.id==='existing'), 'La asignación previa se conserva');
assert((proposal.schedule.jueves||[]).some(x=>x.id==='waiting'), 'La lista de espera solo usa el día libre');
assert.strictEqual(proposal.waitlist.length, 0);
assert.deepStrictEqual(Array.from(context.validateWeeklyProposal(proposal, proposal.protectedAssignments)), []);

// A12: recuperar una asignación desaparecida y bloquear una propuesta inconsistente.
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
