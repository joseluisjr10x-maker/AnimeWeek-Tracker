const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const index = fs.readFileSync(path.join(root, 'web/index.html'), 'utf8');

assert.match(index, /data\.fixedExtras\s*=\s*fixed\.map/, 'main save snapshot includes fixed extras');
assert.match(index, /localStorage\.setItem\('animeweek-fixed-extras-v1'/, 'legacy fixed-extras key stays synchronized');
assert.match(index, /data\.__awSavedAt\s*=\s*Date\.now\(\)/, 'saved state has a freshness timestamp');
assert.match(index, /fallbackTime\s*>\s*localTime/, 'startup restores a newer IndexedDB backup over stale localStorage');
assert.match(index, /localLooksFreshEmpty/, 'startup recovers a populated IndexedDB backup over an empty first-install state');
assert.match(index, /fixedExtras:\\(Array\\.isArray\\(parsed\\.fixedExtras\\)\\?Array\\.isArray\\(parsed\\.fixedExtras\\):fixed\\)/, 'backup validation restores fixed extras safely and keeps legacy backups compatible');
assert.match(index, /fixed\.splice\(0,fixed\.length,\.\.\.safeBackup\.fixedExtras/, 'backup import applies fixed extras to runtime state');
assert.match(index, /fixedExtras:fixed\.map/, 'exported JSON includes fixed extras');
assert.match(index, /objectStore\('state'\)\.delete\(STORAGE_KEY\)/, 'clear-data removes stale IndexedDB state');
console.log('Storage persistence regression checks passed.');
