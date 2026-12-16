const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'index.html'), 'utf8');
const match = html.match(/function normalizePersonalRating\(value\)\s*\{([\s\S]*?)\n\}/);
assert.ok(match, 'Debe existir la función que normaliza la calificación personal.');
const normalizePersonalRating = new Function('value', match[1]);

assert.equal(normalizePersonalRating(0), 0);
assert.equal(normalizePersonalRating(1), 1);
assert.equal(normalizePersonalRating(3.6), 4);
assert.equal(normalizePersonalRating(5), 5);
assert.equal(normalizePersonalRating(9), 5);
assert.equal(normalizePersonalRating(-2), 0);
assert.equal(normalizePersonalRating('no válido'), 0);

assert.match(html, /CALIFICACIÓN DE LA COMUNIDAD/);
assert.match(html, /media\?\.averageScore\|\|media\?\.meanScore/);
assert.match(html, /setAnimePersonalRating\('\$\{safeId\}',\$\{star\}\)/);
console.log('Pruebas de calificación personal y puntuación de comunidad aprobadas.');
