const assert = require('node:assert/strict');
const { trackedAnime, isNewEpisode } = require('../web/airing-notifications.js');

const result = trackedAnime([
  { id: 'a', title: 'Frieren', status: 'airing', coverSourceId: '52991' },
  { id: 'b', title: 'One Piece', status: 'watching', coverSourceId: '21' },
  { id: 'c', title: 'Dandadan', status: 'airing', coverSourceId: '21776' },
  { id: 'd', title: 'Duplicate', status: 'airing', coverSourceId: '52991' },
  { id: 'e', title: 'Manual entry', status: 'airing' },
  { id: 'f', title: 'Completed', status: 'completed', coverSourceId: '100' }
]);
assert.deepEqual(result, [
  { id: 52991, title: 'Frieren' },
  { id: 21776, title: 'Dandadan' }
]);
assert.equal(isNewEpisode(4, 5), true);
assert.equal(isNewEpisode(-1, 1), true);
assert.equal(isNewEpisode(5, 5), false);
assert.equal(isNewEpisode(6, 5), false);
console.log('Airing notification selector tests passed.');
