const assert = require('node:assert/strict');
const availability = require('../web/episode-availability.js');

const now = Date.parse('2026-12-15T12:00:00Z');
const airing = availability.fromAniList({
  status: 'RELEASING',
  episodes: null,
  nextAiringEpisode: { episode: 9, airingAt: Math.floor(now / 1000) + 86400 },
  airedSchedule: { nodes: [{ episode: 8, airingAt: Math.floor(now / 1000) - 86400 }] }
}, now);
assert.equal(airing.totalEpisodes, null, 'El total no anunciado debe permanecer desconocido');
assert.equal(airing.airedEpisodes, 8, 'El episodio previo al siguiente estreno cuenta como emitido');
assert.equal(airing.availableEpisodes, 8, 'Solo los episodios emitidos son programables');
assert.equal(availability.canSchedule({episodeAvailability: airing}, 8), true);
assert.equal(availability.canSchedule({episodeAvailability: airing}, 9), false, 'No debe permitir el siguiente episodio futuro');

const upcoming = availability.fromAniList({status:'NOT_YET_RELEASED',episodes:12}, now);
assert.equal(upcoming.totalEpisodes, 12);
assert.equal(upcoming.airedEpisodes, 0);
assert.equal(upcoming.availableEpisodes, 0);
assert.equal(availability.canSchedule({episodeAvailability:upcoming}, 1), false);

const finished = availability.fromAniList({status:'FINISHED',episodes:12}, now);
assert.equal(finished.totalEpisodes, 12);
assert.equal(finished.airedEpisodes, 12);
assert.equal(finished.availableEpisodes, 12);
assert.equal(availability.canSchedule({episodeAvailability:finished}, 12), true);
assert.equal(availability.canSchedule({episodeAvailability:finished}, 13), false);

const capped = availability.fromAniList({
  status:'RELEASING',
  episodes:12,
  nextAiringEpisode:{episode:14,airingAt:Math.floor(now/1000)+3600}
}, now);
assert.equal(capped.airedEpisodes, 12, 'El total anunciado también limita el contador emitido');

const unknown = availability.fromAniList({status:'RELEASING',episodes:null}, now);
assert.equal(unknown.availableEpisodes, null, 'Sin horario ni próximo episodio no se inventa un contador');
assert.equal(availability.canSchedule({episodeAvailability:unknown}, 1), false);
assert.equal(availability.get({id:'new',status:'planned',episodes:24}).known, false,
  'Un total local antiguo no sustituye la confirmación AniList');

const completedLocal = availability.get({status:'completed',episodes:12});
assert.equal(completedLocal.availableEpisodes, 12, 'Un anime ya completado conserva un límite local conocido');

assert.equal(availability.episodeNumber('Episodio 17'), 17);
assert.equal(availability.episodeNumber('ep. 4'), 4);
assert.equal(availability.nextEpisode({watched:4}, ['Episodio 7']), 8);

const cached = {status:'airing',episodes:24,episodeAvailability:{source:'AniList',status:'RELEASING',totalEpisodes:24,airedEpisodes:8,availableEpisodes:8,known:true}};
const merged = availability.merge(cached,{status:'RELEASING',episodes:null},now);
assert.equal(merged.totalEpisodes,null,'Si AniList deja de anunciar el total, la ficha debe mostrarlo por confirmar');
assert.equal(merged.availableEpisodes,8,'Una respuesta incompleta no debe borrar el último contador emitido confirmado');

const anime = {episodes:24,status:'airing'};
const applied = availability.apply(anime,{status:'RELEASING',episodes:null,nextAiringEpisode:{episode:6,airingAt:Math.floor(now/1000)+500}},now);
assert.equal(anime.episodes,0,'No se conserva un total local desactualizado cuando AniList lo desconoce');
assert.equal(anime.episodeAvailability.availableEpisodes,5);
assert.equal(applied.availableEpisodes,5);

console.log('OK: disponibilidad de episodios AniList y límites de programación.');
