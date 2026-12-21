'use strict';
// Feed headlines drop a puzzle number's leading zeros for every daily ("Tumbler 0065" -> "Tumbler 65").
// tools/build-feed.js keeps the names in one regex; a promotion that adds a daily to ORDER must add it there too (#301, 21 Dec 2026).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const SRC=fs.readFileSync(path.join(__dirname,'../../build-feed.js'),'utf8');

test('FEED-ZEROS: GIVEN the daily ORDER in build-feed.js WHEN headlines are cleaned THEN every daily\'s number loses its leading zeros',()=>{
 const order=JSON.parse(SRC.match(/const ORDER = (\[[^\]]*\])/)[1].replace(/'/g,'"'));
 const m=SRC.match(/\.replace\(\/\^\(([A-Za-z|]+)\)\\s\+0\*\(\\d\+\)\$\/, '\$1 \$2'\)/);
 assert.ok(m,'the zero-dropping replace is where FEED-ZEROS expects it');
 const re=new RegExp('^('+m[1]+')\\s+0*(\\d+)$');
 for(const t of order){
  const name=t[0].toUpperCase()+t.slice(1);
  assert.equal(name.concat(' 0065').replace(re,'$1 $2'),name+' 65',name+' is missing from the list');
 }
});
