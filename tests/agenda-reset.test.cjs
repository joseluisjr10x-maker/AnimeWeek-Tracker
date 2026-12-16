const fs=require('node:fs');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const html=fs.readFileSync(require('node:path').join(__dirname,'..','web','index.html'),'utf8');
const start=html.indexOf('async function resetAgendaToAiringOnly(){');
const end=html.indexOf("document.getElementById('editWeekRulesBtn').onclick=",start);
assert.ok(start>=0&&end>start,'Debe existir la acción de restablecer agenda');
const source=html.slice(start,end);
function setup({calendarError=''}={}){
 const library={
  airingOne:{id:'airingOne',title:'Emisión confirmada',status:'airing',watched:2,episodes:12,totalEpisodes:12,airedEpisodes:3,totalEpisodesKnown:true,airedEpisodesKnown:true,episodeMetadataSource:'AniList',anilistStatus:'RELEASING',airingDay:'miércoles'},
  airingFuture:{id:'airingFuture',title:'Próximo episodio',status:'airing',watched:3,episodes:12,totalEpisodes:12,airedEpisodes:3,totalEpisodesKnown:true,airedEpisodesKnown:true,episodeMetadataSource:'AniList',anilistStatus:'RELEASING',airingDay:'jueves'},
  completed:{id:'completed',title:'Finalizado',status:'airing',watched:5,episodes:12,totalEpisodes:12,airedEpisodes:12,totalEpisodesKnown:true,airedEpisodesKnown:true,episodeMetadataSource:'AniList',anilistStatus:'FINISHED',airingDay:''},
  planned:{id:'planned',title:'Aún no estrenado',status:'planned',watched:0,episodes:12,totalEpisodes:12,airedEpisodes:0,totalEpisodesKnown:true,airedEpisodesKnown:true,episodeMetadataSource:'AniList',anilistStatus:'NOT_YET_RELEASED',airingDay:''}
 };
 const days=['lunes','martes','miércoles','jueves','viernes','sábado','domingo'];
 const schedule=Object.fromEntries(days.map(day=>[day,[]]));
 schedule.lunes=[{id:'airingOne',ep:'Episodio 3'}];
 schedule.martes=[{id:'airingFuture',ep:'Episodio 4'}];
 schedule.jueves=[{id:'completed',ep:'Episodio 6'}];
 schedule.viernes=[{id:'planned',ep:'Episodio 1'}];
 const data={anime:Object.values(library),schedule,waitlist:[{id:'alreadyWaiting',reason:'random'}],doneSlots:{'main-lunes-0':true,'fixed-lunes-airingOne':true}};
 const button={disabled:false,textContent:'Restablecer agenda'};
 const alerts=[];
 const context={
  data,anime:id=>library[id]||null,
  confirm:()=>true,alert:m=>alerts.push(m),
  document:{getElementById:id=>id==='resetWeekBtn'?button:null},
  window:{selectedWeekDay:'martes'},
  getTodayName:()=>'lunes',
  refreshAiringCalendarForWeeklyAction:async()=>{context.airingCalendarLastError=calendarError;},
  airingCalendarLastError:calendarError,
  getAgendaCapacities:()=>({lunes:1,martes:1,miércoles:1,jueves:1,viernes:1,sábado:0,domingo:0}),
  ensureAniListEpisodeMetadata:async a=>({ok:true,meta:a}),
  aniListConfirmedDay:a=>a.airingDay||'',
  canScheduleEpisode:(a,episode)=>({ok:episode<=a.airedEpisodes&&episode<=a.totalEpisodes}),
  queueEntry:(id,reason)=>{if(!data.waitlist.some(x=>x.id===id))data.waitlist.push({id,reason});},
  save:()=>{context.saved=(context.saved||0)+1;},
  Math,Number,String,Array,Object
 };
 vm.createContext(context);vm.runInContext(source,context);
 return {context,data,library,button,alerts};
}
(async()=>{
 const {context,data,library,button,alerts}=setup();
 await context.resetAgendaToAiringOnly();
 assert.equal(data.schedule.miércoles[0].id,'airingOne','El anime confirmado debe pasar a su día real de emisión');
 assert.equal(data.schedule.miércoles[0].ep,'Episodio 3','Solo debe programar el siguiente episodio ya emitido');
 assert.equal(data.schedule.lunes.length,1);assert.equal(data.schedule.lunes[0].id,'');
 assert.equal(data.schedule.martes[0].id,'');assert.equal(data.schedule.jueves[0].id,'');assert.equal(data.schedule.viernes[0].id,'');
 assert(data.waitlist.some(x=>x.id==='airingFuture'&&x.reason==='airing'),'El episodio que aún no se emite debe quedar en espera');
 assert(data.waitlist.some(x=>x.id==='completed'),'El anime finalizado se conserva en espera sin cambiar estado local');
 assert(data.waitlist.some(x=>x.id==='planned'),'El anime aún no estrenado se conserva en espera');
 assert(data.waitlist.some(x=>x.id==='alreadyWaiting'),'La lista de espera anterior debe conservarse');
 assert.equal(library.completed.status,'airing','No debe cambiar el estado local del anime finalizado');
 assert.equal(library.planned.status,'planned');
 assert.equal(data.doneSlots['main-lunes-0'],undefined,'Las marcas de slots principales antiguos deben limpiarse');
 assert.equal(data.doneSlots['fixed-lunes-airingOne'],true,'Las marcas de extras deben conservarse');
 assert.equal(context.saved,1);assert.equal(button.disabled,false);
 assert.match(alerts[0],/No se eliminó ningún anime/);

 const failed=setup({calendarError:'network'});
 const before=JSON.stringify(failed.data.schedule);
 await failed.context.resetAgendaToAiringOnly();
 assert.equal(JSON.stringify(failed.data.schedule),before,'Si AniList falla no debe tocar la agenda');
 assert.equal(failed.context.saved||0,0,'No debe guardar un reset incompleto');
 assert.match(failed.alerts[0],/No se modificó la agenda/);
 console.log('OK: reset conserva emisiones confirmadas, espera el resto y protege datos ante fallos de AniList.');
})().catch(error=>{console.error(error);process.exitCode=1;});
