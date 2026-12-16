const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const html = fs.readFileSync(require('path').join(__dirname, '..', 'web', 'index.html'), 'utf8');
function sliceBetween(start, end) {
  const a = html.indexOf(start); const b = html.indexOf(end, a);
  assert(a >= 0 && b > a, `No se encontró bloque ${start}`);
  return html.slice(a, b);
}
const helperCode = sliceBetween('function aniListConfirmedDay(a){', 'async function previewWeeklyRenewal(manual=false){');
const anchorCode = sliceBetween('function prepareAiringAnchor(proposal,id,targetDay,nextEpisode,latestAired,capacities,days){', 'function normalizeNonAiringSlots(proposal, sourceIds, days){');
const scheduledCode = sliceBetween('function isScheduled(id){', 'function queueEntry(id,reason){');
const applyCode = sliceBetween('function applyWeeklyRenewal(){', '// Reorganización manual de la semana ACTUAL.');
const library = {
  existing: {id:'existing', title:'Anime existente', status:'airing', watched:2, nextLabel:'Episodio 3'},
  blocker: {id:'blocker', title:'Anime que ocupa el día', status:'watching', watched:1},
  waiting: {id:'waiting', title:'Anime en espera', status:'planned', watched:0},
  airingWait: {id:'airingWait', title:'Emisión en espera', status:'airing', watched:0}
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
  window: {},
  alert: message => { context.lastAlert = message; },
  confirm: () => true,
  closeModal: () => {},
  save: () => { context.saved = true; },
  document: {getElementById: () => null}
};
vm.createContext(context);
vm.runInContext(helperCode + '\n' + anchorCode + '\n' + scheduledCode + '\n' + applyCode, context);
const run = (code) => vm.runInContext(code, context);
const days = ['lunes','martes','miércoles','jueves','viernes','sábado','domingo'];
const capacities = {lunes:1,martes:0,miércoles:1,jueves:0,viernes:0,sábado:0,domingo:0};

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
assert((proposal.schedule.miércoles||[]).some(x=>x.id==='existing'&&x.ep==='Episodio 4'), 'La emisión confirmada debe conservar su día AniList aunque esté lleno');
assert((proposal.schedule.lunes||[]).some(x=>x.id==='existing'&&x.ep==='Episodio 3'), 'El episodio atrasado debe conservarse antes del día de emisión');
assert(!(proposal.schedule.martes||[]).some(x=>x.id==='existing'), 'No se debe conservar una asignación duplicada del episodio anclado');
assert((proposal.waitlist||[]).some(x=>x.id==='blocker'), 'El anime sin emisión desplazado debe conservarse en lista de espera');
assert((proposal.waitlist||[]).some(x=>x.id==='waiting'), 'La lista de espera previa debe conservarse cuando no hay otro hueco');
assert.deepStrictEqual(Array.from(context.validateWeeklyProposal(proposal, proposal.protectedAssignments)), []);

// Si hay un hueco real, la promoción se hace en el hueco y no desplaza la agenda previa.
context.getAgendaCapacities = () => ({lunes:1,martes:1,miércoles:1,jueves:1,viernes:0,sábado:0,domingo:0});
proposal = context.makeWeeklyProposal();
context.prepareAiringAnchor(proposal, 'existing', 'miércoles', 4, 3, {lunes:1,martes:1,miércoles:1,jueves:0,viernes:0,sábado:0,domingo:0}, days);
context.restoreMissingWeeklyAssignments(proposal, proposal.protectedAssignments);
context.promoteWaitlistIntoProposal(proposal, context.data.waitlist, {lunes:1,martes:1,miércoles:1,jueves:1,viernes:0,sábado:0,domingo:0});
assert((proposal.schedule.lunes||[]).some(x=>x.id==='existing'), 'La asignación previa se conserva');
assert((proposal.schedule.martes||[]).some(x=>x.id==='waiting'), 'La lista de espera original usa el primer hueco libre');
assert((proposal.schedule.jueves||[]).some(x=>x.id==='blocker'), 'El anime desplazado se conserva y ocupa el siguiente hueco libre');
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
