'use strict';
/* Rule (engines/rule.js; reports/*-logic-rule-NNNN.html, Lab from 20 Dec 2026): a board solved and then reopened
   keeps its counts. Until 20 Dec 2026 a reopened board's share line and note said "0 tests", whatever the player
   had scored, because restoreDone set solved without the saved tests and wrong rules. */
const {test,expect,H,goto}=require('./support');
const fs=require('fs'),path=require('path'),vm=require('vm');
const FILE='reports/2026-12-16-logic-rule-0001.html';
const P=vm.runInNewContext('('+fs.readFileSync(path.join(H.REPO,FILE),'utf8').match(/\nwindow\.DN_PUZZLE=(\{.*\});\n/)[1]+')');
test('RULE-E2E-01: GIVEN a board solved with tests and a wrong rule WHEN reopened THEN the sheet keeps its score, note and share line',async({phone})=>{
 const p=phone.p;await goto(phone,FILE);
 await H.tap(p,p.locator('#dnPlay'));await H.wait(p,300);
 for(const i of [0,1,2]){await H.tap(p,p.locator(`#tiles [data-t="${i}"]`));await H.wait(p,200);}
 await expect(p.locator('#tests')).toHaveText('3');
 const wrongOpt=P.a===0?1:0;
 await H.tap(p,p.locator(`#opts [data-o="${wrongOpt}"]`));await H.tap(p,p.locator('#lockBtn'));await H.wait(p,200);
 await expect(p.locator('#msg')).toHaveText('Not that one. +2.');
 await H.tap(p,p.locator(`#opts [data-o="${P.a}"]`));await H.tap(p,p.locator('#lockBtn'));await H.wait(p,800);
 await expect(p.locator('#modal')).toHaveClass(/fin-open/);
 const share=(await p.locator('.fin-share-text').textContent()).trim(),note=(await p.locator('.fin-note').textContent()).trim();
 expect(share).toMatch(/^💡 Rule #1 — 5 tests · par 3/);
 expect(note).toMatch(/^3 tests \+ 2 each for 1 wrong rule · par 3 · \d+:\d\d$/);
 await p.reload();await H.wait(p,1500);
 await expect(p.locator('#modal')).toHaveClass(/fin-open/);
 await expect(p.locator('#statScore')).toHaveText('5 tests');
 await expect(p.locator('#tests')).toHaveText('5');
 expect((await p.locator('.fin-share-text').textContent()).trim()).toBe(share);
 expect((await p.locator('.fin-note').textContent()).trim()).toBe(note);
});
