const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8');
const match = html.match(/function normalizePersonalRating\(value\)\s*\{([\s\S]*?)\n\}/);
assert.ok(match, 'Debe existir la función que normaliza la calificación personal.');
const normalizePersonalRating = new Function('value', match[1]);

assert.equal(normalizePersonalRating(0), 0);
assert.equal(normalizePersonalRating(1), 1);
assert.equal(normalizePersonalRating(3.6), 3.5);
assert.equal(normalizePersonalRating(3.75), 4);
assert.equal(normalizePersonalRating(4.25), 4.5);
assert.equal(normalizePersonalRating(4.5), 4.5);
assert.equal(normalizePersonalRating(5), 5);
assert.equal(normalizePersonalRating(9), 5);
assert.equal(normalizePersonalRating(-2), 0);
assert.equal(normalizePersonalRating('no válido'), 0);

assert.match(html, /CALIFICACIÓN DE LA COMUNIDAD/);
assert.match(html, /media\?\.averageScore\|\|media\?\.meanScore/);
assert.match(html, /event\.offsetX < this\.clientWidth\/2/);
assert.match(html, /a\.episodesManual=true/);
assert.match(html, /async function refreshAnimeEpisodeTotal/);
assert.match(html, /Total no disponible/);
assert.match(html, /id="aEpisodes"/);
console.log('Pruebas de calificación en medias estrellas y recuperación del total de episodios aprobadas.');

assert.match(html, /function openAnimeRankingPicker\(animeId\)/);
assert.match(html, /function assignAnimeToRanking\(animeId,rankingId\)/);
assert.match(html, /a\.status!=='completed'/);
assert.match(html, /const ownerOf=a=>/);
assert.match(html, /return aAssigned-bAssigned\|\|a\.title\.localeCompare/);
assert.match(html, /Sin lista asignada/);
assert.match(html, /Añadir a una lista personalizada/);
console.log('Pruebas de acceso a listas desde la ficha y priorización de animes sin lista aprobadas.');
