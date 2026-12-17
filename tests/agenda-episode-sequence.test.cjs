const assert=require('node:assert/strict');
const sequence=require('../web/agenda-episode-sequence.js');
const tokens=[
 {id:'new-anime',ep:3},
 {id:'other-anime',ep:2},
 {id:'new-anime',ep:1},
 {id:'new-anime',ep:2},
 {id:'other-anime',ep:1}
];
assert.equal(sequence.nextPendingEpisode(tokens,'new-anime'),1);
assert.equal(sequence.isNextPendingEpisode(tokens,tokens[0]),false,'Episode 3 cannot be selected before episode 1.');
assert.equal(sequence.isNextPendingEpisode(tokens,tokens[2]),true,'Episode 1 must be selected first.');
assert.equal(sequence.nextPendingEpisode(tokens,'other-anime'),1);
const afterFirst=tokens.filter(t=>!(t.id==='new-anime'&&t.ep===1));
assert.equal(sequence.nextPendingEpisode(afterFirst,'new-anime'),2,'After episode 1 is assigned, episode 2 becomes eligible.');
const afterSecond=afterFirst.filter(t=>!(t.id==='new-anime'&&t.ep===2));
assert.equal(sequence.nextPendingEpisode(afterSecond,'new-anime'),3,'Episode 3 becomes eligible only after episode 2.');
assert.equal(sequence.nextPendingEpisode([], 'missing'),null);
console.log('OK: episodes are assigned in strict ascending order for both weekly renewal and current-week reorganization.');
