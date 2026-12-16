const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const html = fs.readFileSync(require('node:path').join(__dirname, '..', 'web', 'index.html'), 'utf8');
assert.match(html,/day==='domingo'\?5:1/,'El límite por defecto del domingo para extras fijos se conserva');
assert.doesNotMatch(html,/<h2>Extras opcionales · Domingo<\/h2>/,'La sección independiente de extras opcionales del domingo debe retirarse');
assert.doesNotMatch(html,/id="optionalGrid"/,'No debe quedar el contenedor visual de extras opcionales del domingo');
assert.match(html,/key\.startsWith\('fixed-'\)\|\|key\.startsWith\('optional-'\)/,'Reorganizar la semana debe preservar las marcas de extras fijos y opcionales');
function between(start, end) {
  const a = html.indexOf(start), b = html.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `No se encontró bloque ${start}`);
  return html.slice(a, b);
}
// Exercise the home plan against the persisted Extras fijos configuration.
async function main() {
  const days=['lunes','martes','miércoles','jueves','viernes','sábado','domingo'];
  const library={
    queued:{id:'queued',title:'En espera',status:'planned',watched:2,episodes:12,episodeMetadataSource:'AniList',totalEpisodesKnown:true,airedEpisodesKnown:true,airedEpisodes:12},
    scheduled:{id:'scheduled',title:'En agenda',status:'watching',watched:4,episodes:12,episodeMetadataSource:'AniList',totalEpisodesKnown:true,airedEpisodesKnown:true,airedEpisodes:12},
    watching:{id:'watching',title:'Viendo sin asignar',status:'watching',watched:3,episodes:12,episodeMetadataSource:'AniList',totalEpisodesKnown:true,airedEpisodesKnown:true,airedEpisodes:12},
    pending:{id:'pending',title:'Pendiente sin asignar',status:'planned',watched:0,episodes:12,episodeMetadataSource:'AniList',totalEpisodesKnown:true,airedEpisodesKnown:true,airedEpisodes:12},
    airing:{id:'airing',title:'En emisión',status:'airing',watched:1},
    completed:{id:'completed',title:'Terminado',status:'completed',watched:12}
  };
  const data={anime:Object.values(library),waitlist:[{id:'queued'}],schedule:{lunes:[{id:'scheduled',ep:'Episodio 5'},{id:'airing',ep:'Episodio 2'}],martes:[{id:'old',ep:'Episodio 1'}],miércoles:[],jueves:[],viernes:[],sábado:[],domingo:[]},doneSlots:{}};
  const stored=new Map(),dom=new Map();
  const context={
    FIXED_DAYS:days,optional:[],fixed:[{day:'lunes',id:'scheduled',ep:'Episodio 5'}],fixedLimits:Object.fromEntries(days.map(d=>[d,1])),fixedExtrasDraft:null,
    data,anime:id=>library[id]||null,aniListConfirmedDay:a=>a?.id==='airing'?'lunes':'',
    isScheduled:id=>Object.values(data.schedule).some(list=>list.some(slot=>slot?.id===id)),
    esc:v=>String(v??''),modal:()=>{},closeModal:()=>{},render:()=>{},save:()=>{},
    alert:m=>{context.lastAlert=m;},showSaveStatus:message=>{context.lastSaveStatus=message;},console,document:{getElementById:id=>dom.get(id)||null},
    localStorage:{getItem:k=>stored.get(k)||null,setItem:(k,v)=>stored.set(k,v)},
    queueRemovedAgendaAnime:(id,reason)=>{if(!data.waitlist.some(x=>x.id===id))data.waitlist.push({id,reason});},
    promoteWaitingQueue:()=>{},ensureAniListEpisodeMetadata:async()=>({ok:true}),
    slotEpisodeNumber:slot=>Number(String(slot?.ep||'').match(/[0-9]+/)?.[0]||0),
    canScheduleEpisode:()=>({ok:true}),window:{}
  };
  vm.createContext(context);
  vm.runInContext(
    between('function fixedAnimeIsAiring(a){','// Restore fixed extras and per-day caps')+
    between("function visualPickerCandidates(mode='agenda'){",'function visualPickerCard(a,selectedId){')+
    between('async function saveSlot(day,index,kind,chosenId){','function addSlot(day){')+
    between('function getCurrentFixedExtras(){','function renderHome(){'),
    context
  );
  const run=code=>vm.runInContext(code,context);
  const before=JSON.stringify(context.fixed);run('configureFixedExtras()');
  assert.equal(JSON.stringify(context.fixed),before,'Abrir configuración no modifica extras guardados');
  assert.equal(context.fixedExtrasDraft.items[0].day,'lunes');
  assert.equal(run('fixedAnimeEligible(anime("queued"))'),true);
  assert.equal(run('fixedAnimeEligible(anime("scheduled"))'),true);
  assert.equal(run('fixedAnimeEligible(anime("watching"))'),true,'Todo anime En progreso debe ser elegible');
  assert.equal(run('fixedAnimeEligible(anime("pending"))'),true,'Todo anime Pendiente debe ser elegible aunque no esté asignado ni en espera');
  assert.equal(run('fixedAnimeEligible(anime("airing"))'),false);
  assert.equal(run('fixedAnimeEligible(anime("completed"))'),false);
  assert.equal(run('fixedAnimeIsAiring({id:"stale",status:"airing",anilistStatus:"FINISHED"})'),false,'AniList finalizado prevalece sobre el estado local antiguo');
  assert.equal(run('fixedAnimeIsAiring({id:"future",status:"planned",anilistStatus:"NOT_YET_RELEASED"})'),true,'Un anime aún no estrenado no puede ser extra fijo');
  assert.deepEqual(Array.from(run('visualPickerCandidates("fixed").map(a=>a.id)')),['queued','scheduled','watching','pending']);
  assert.equal(run('fixedAnimeEligible(anime("airing"))'),false,'Los animes en emisión deben quedar excluidos incluso si están en la agenda');
  await run('saveSlot("martes",0,"main","scheduled")');
  assert.equal(data.schedule.lunes[0].id,'','El anime elegido sale de su espacio anterior');
  assert.equal(data.schedule.martes[0].id,'scheduled','El anime se mueve al nuevo espacio sin duplicarse');
  assert.equal(data.schedule.lunes[1].id,'airing','La emisión se conserva');
  assert.ok(data.waitlist.some(x=>x.id==='old'),'El anime reemplazado se conserva en espera');

  let addButton={disabled:true,textContent:''};dom.set('fixedAdd-lunes',addButton);
  context.fixedExtrasDraft={items:[{day:'lunes',id:'queued'}],limits:Object.fromEntries(days.map(d=>[d,1]))};
  run('updateFixedDraftLimit("lunes",2)');
  assert.equal(addButton.disabled,false);assert.equal(addButton.textContent,'＋ Añadir anime (1/2)');
  run('updateFixedDraftLimit("lunes",1)');assert.equal(addButton.disabled,true);

  let closed=0,shown=0;context.closeModal=()=>closed++;context.modal=()=>shown++;
  context.fixedExtrasDraft={items:[],limits:Object.fromEntries(days.map(d=>[d,2]))};
  run('acceptFixedDraftAnime("lunes","queued")');
  assert.equal(context.fixedExtrasDraft.items.length,1);assert.equal(context.fixedExtrasDraft.items[0].id,'queued');
  assert.equal(closed,0);assert.equal(shown,1);

  // Guardar extras asignados al martes debe persistir exactamente el día y el anime seleccionado.
  context.fixedExtrasDraft={items:[{day:'martes',id:'watching',ep:'Episodio 4'}],limits:Object.fromEntries(days.map(d=>[d,2]))};
  for(const day of days)dom.set('fixedLimit-'+day,{value:'2'});
  run('saveFixedExtrasConfig()');
  assert.ok(context.fixed.some(x=>x.day==='martes'&&x.id==='watching'),'El extra del martes debe guardarse');
  assert.ok(JSON.parse(stored.get('animeweek-fixed-extras-v1')).some(x=>x.day==='martes'&&x.id==='watching'),'El extra del martes debe persistirse en almacenamiento');
  assert.ok(data.fixedExtras.some(x=>x.day==='martes'&&x.id==='watching'),'La configuración también debe guardarse en el estado principal con respaldo IndexedDB');
  assert.deepEqual(data.fixedLimits,context.fixedLimits,'Los límites diarios deben persistirse junto con los extras');

  context.fixed=[{day:'lunes',id:'scheduled',ep:'Episodio 5'},{day:'lunes',id:'queued',ep:'Episodio 3'},{day:'martes',id:'airing',ep:'Episodio 2'},{day:'domingo',id:'queued',ep:'Episodio 4'}];
  data.fixedExtras=context.fixed.map(x=>({...x}));
  // Mantener sincronizado el almacenamiento simulado con la configuración restaurada para el siguiente caso.
  stored.set('animeweek-fixed-extras-v1',JSON.stringify(context.fixed));
  context.getTodayName=()=>'lunes';
  const today=run('getTodayPlanItems("lunes")');
  assert.deepEqual(Array.from(today.filter(x=>x.kind==='fixed').map(x=>x.id)),['scheduled','queued']);
  assert.equal(today.filter(x=>x.kind==='main').length,2);
  const sunday=run('getTodayPlanItems("domingo")');
  assert.ok(sunday.some(x=>x.kind==='fixed'&&x.id==='queued'),'Los extras fijos del domingo deben aparecer en el plan del día');
  // Plan de hoy debe reflejar la herramienta nueva, incluso si cambió desde otra vista.
  // Una clave auxiliar antigua no debe sobrescribir el estado principal más reciente.
  stored.set('animeweek-fixed-extras-v1',JSON.stringify([{day:'domingo',id:'queued',ep:'Episodio 3'}]));
  data.fixedExtras=[{day:'domingo',id:'queued',ep:'Episodio 3'}];
  const updatedSunday=run('getTodayPlanItems("domingo")');
  assert.ok(updatedSunday.some(x=>x.kind==='fixed'&&x.id==='queued'&&x.ep==='Episodio 3'));
  assert.ok(!updatedSunday.some(x=>x.kind==='fixed'&&x.id==='scheduled'),'No debe conservar extras antiguos fuera de la configuración actual');
  assert.ok(sunday.every(x=>x.kind==='main'||x.kind==='fixed'),'El plan del domingo ya no debe insertar extras opcionales');
  console.log('OK: extras fijos limitados a En progreso/En agenda/Pendientes, exclusión de emisión y retirada de extras opcionales del domingo.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
