'use strict';
const assert=require('node:assert/strict');
const sequence=require('../web/agenda-episode-sequence.js');
const tokens=[
 {id:'anime-a',ep:1},{id:'anime-a',ep:2},{id:'anime-a',ep:3},
 {id:'anime-b',ep:4},{id:'anime-b',ep:5}
];
assert.equal(sequence.nextPendingEpisode(tokens,'anime-a'),1);
assert.equal(sequence.isNextPendingEpisode(tokens,{id:'anime-a',ep:1}),true);
assert.equal(sequence.isNextPendingEpisode(tokens,{id:'anime-a',ep:2}),false);
assert.equal(sequence.nextPendingEpisode(tokens.filter(t=>t.ep!==1),'anime-a'),2);
assert.equal(sequence.nextPendingEpisode(tokens.filter(t=>t.ep!==1&&t.ep!==2),'anime-a'),3);
assert.equal(sequence.nextPendingEpisode(tokens,'anime-b'),4);
assert.equal(sequence.nextPendingEpisode([], 'anime-a'),null);
assert.equal(sequence.isNextPendingEpisode(tokens,{id:'anime-a',ep:3}),false);
console.log('✓ episode sequence tests passed');
