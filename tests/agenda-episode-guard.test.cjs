const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const EpisodeAvailability = require('../web/episode-availability.js');
const index = fs.readFileSync(path.join(__dirname,'../web/index.html'),'utf8');

function extract(startMarker,endMarker){
 const start=index.indexOf(startMarker),end=index.indexOf(endMarker,start);
 assert.ok(start>=0&&end>start,`Missing source range: ${startMarker}`);
 return index.slice(start,end);
}
const placeCode=extract('function placeInDay(id,day){','function sendToAgenda(');
const detectedCode=extract('function applyDetectedAiringToAgenda(a){','function recheckAnimeAiring(');

function createContext(animeList,schedule){
 const data={anime:animeList,schedule,waitlist:[]};
 const context={
  data,
  window:{EpisodeAvailability},
  anime:id=>data.anime.find(a=>a.id===id),
  isScheduled:id=>Object.values(data.schedule).some(day=>day.some(slot=>slot?.id===id)),
  hasFreeCapacity:day=>(data.schedule[day]||[]).filter(slot=>slot?.id).length<2,
  firstEmptySlotIndex:day=>(data.schedule[day]||[]).findIndex(slot=>!slot?.id),
  canScheduleEpisode:(a,episode)=>EpisodeAvailability.canSchedule(a,episode),
  episodeAvailabilityFor:a=>EpisodeAvailability.get(a),
  slotEpisodeNumber:slot=>EpisodeAvailability.episodeNumber(slot?.ep),
  isWeeklyFixedAnime:()=>false,
  getAgendaCapacities:()=>({lunes:2,martes:2,miércoles:2,jueves:2,viernes:2,sábado:2,domingo:2}),
  queueEntry:(id,reason)=>{if(!data.waitlist.some(x=>x.id===id))data.waitlist.push({id,reason});},
  result:null
 };
 vm.createContext(context);
 return context;
}
const days={lunes:[],martes:[],miércoles:[],jueves:[],viernes:[],sábado:[],domingo:[]};
const future={id:'future',title:'En emisión',status:'airing',watched:8,nextLabel:'Episodio 9',airingDay:'viernes',episodeAvailability:{source:'AniList',totalEpisodes:null,airedEpisodes:8,availableEpisodes:8,known:true}};
let ctx=createContext([future],structuredClone(days));
vm.runInContext(placeCode,ctx);
assert.equal(vm.runInContext("placeInDay('future','viernes')",ctx),false,'No se agrega el episodio 9 si AniList solo confirma hasta el 8');
assert.equal(ctx.data.schedule.viernes.length,0);

const behind={id:'behind',title:'Con retraso',status:'airing',watched:3,nextLabel:'Episodio 9',airingDay:'viernes',episodeAvailability:{source:'AniList',totalEpisodes:24,airedEpisodes:8,availableEpisodes:8,known:true}};
ctx=createContext([behind],structuredClone(days));
vm.runInContext(placeCode,ctx);
assert.equal(vm.runInContext("placeInDay('behind','viernes')",ctx),true);
assert.equal(ctx.data.schedule.viernes[0].ep,'Episodio 4','La etiqueta futura nextLabel nunca debe saltarse el siguiente episodio no visto');

const staleSlot={id:'move',ep:'Episodio 9'};
const moving={id:'move',title:'Anime con asignación antigua',status:'airing',watched:3,airingDay:'viernes',episodeAvailability:{source:'AniList',totalEpisodes:null,airedEpisodes:8,availableEpisodes:8,known:true}};
const schedule=structuredClone(days);schedule.lunes=[staleSlot];
ctx=createContext([moving],schedule);
vm.runInNewContext(detectedCode,ctx);
const moved=vm.runInContext("applyDetectedAiringToAgenda(anime('move'))",ctx);
assert.equal(moved.moved,true);
assert.equal(ctx.data.schedule.lunes.length,0);
assert.equal(ctx.data.schedule.viernes[0].ep,'Episodio 4','La detección de emisión corrige una asignación futura a un episodio ya emitido');

const noNew={id:'no-new',title:'Sin episodio nuevo',status:'airing',watched:8,airingDay:'viernes',episodeAvailability:{source:'AniList',totalEpisodes:null,airedEpisodes:8,availableEpisodes:8,known:true}};
const noNewSchedule=structuredClone(days);noNewSchedule.lunes=[{id:'no-new',ep:'Episodio 9'}];
ctx=createContext([noNew],noNewSchedule);
vm.runInNewContext(detectedCode,ctx);
const removed=vm.runInContext("applyDetectedAiringToAgenda(anime('no-new'))",ctx);
assert.equal(removed.reason,'no-new-emitted-episode');
assert.equal(ctx.data.schedule.lunes.length,0);
assert.ok(ctx.data.waitlist.some(x=>x.id==='no-new'),'Si no hay episodio sin ver ya emitido, el anime pasa a espera');

console.log('Agenda episode guard checks passed.');
