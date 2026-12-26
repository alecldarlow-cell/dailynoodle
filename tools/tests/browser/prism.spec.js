'use strict';
/* Prism (engines/prism.js; reports/*-logic-prism-NNNN.html, Lab). Rules from 22 Dec 2026 (Alec, after playing a test
   page): the time is the score, beams are only counted, red rings wait for a wrong check and then stay as they were
   until the next one, few beams earn a word of praise, and results from before keep the points they were given. */
const {test,expect,H,goto}=require('./support');
const fs=require('fs'),path=require('path'),vm=require('vm');
const read=f=>vm.runInNewContext('('+fs.readFileSync(path.join(H.REPO,f),'utf8').match(/\nwindow\.DN_PUZZLE=(\{.*\});\n/)[1]+')');
const OLD='reports/2026-12-16-logic-prism-0001.html',NEW='reports/2026-12-23-logic-prism-0006.html';
const cell=async(p,c,n)=>{for(let i=0;i<n;i++){await H.tap(p,p.locator(`#box [data-cell="${c}"]`));await H.wait(p,60);}};
const beam=async(p,port)=>{await H.tap(p,p.locator(`#box [data-port="${port}"]`));await H.wait(p,60);};
const rings=p=>p.locator('#box .ring').count();
const start=async p=>{await H.tap(p,p.locator('#dnPlay'));await H.wait(p,300);};

test('PRISM-E2E-01: GIVEN a wrong prism WHEN placed THEN nothing is ringed until Check, and the rings then hold until the next check',async({phone})=>{
 const p=phone.p,P=read(NEW);await goto(phone,NEW);await start(p);
 await expect(p.locator('#msg')).toHaveText('Four prisms are hidden. None of them touch.');
 await expect(p.locator('#placed')).toHaveText('0/4');
 for(const port of ['T0','T1','T2','T3','T4','T5','L0','L1','L2','L3','L4','L5'])if(await p.locator(`#box [data-port="${port}"]`).count())await beam(p,port);
 const shone=+(await p.locator('#beams').textContent());expect(shone).toBeGreaterThan(5);
 const [first,...rest]=P.p;
 await cell(p,first[0],((first[1]+1)%4)+1);                        // right square, wrong way round
 for(const [c,o] of rest)await cell(p,c,o+1);
 expect(await rings(p)).toBe(0);
 await expect(p.locator('#msg')).toHaveText('All 4 placed. Check when you’re ready.');
 await H.tap(p,p.locator('#checkBtn'));await H.wait(p,150);
 await expect(p.locator('#msg')).toContainText('3 of 4 right.');
 await expect(p.locator('#beams')).toHaveText(String(shone));       // a wrong check costs nothing
 const n=await rings(p);expect(n).toBeGreaterThan(0);
 await p.reload();await H.wait(p,1200);if(await p.locator('#dnPlay').isVisible().catch(()=>false))await start(p);
 expect(await rings(p)).toBe(n);                                    // the round keeps them
 for(let cur=(first[1]+1)%4;cur!==first[1];cur=(cur+1)%5){await cell(p,first[0],1);expect(await rings(p)).toBe(n);}   // turned right (0–3, then empty): no ring moves
 await H.tap(p,p.locator('#checkBtn'));await H.wait(p,900);
 await expect(p.locator('#modal')).toHaveClass(/fin-open/);
 await expect(p.locator('.fin-hero')).toHaveText(/^\d+:\d\d$/);
 expect((await p.locator('.fin-share-text').textContent()).trim()).toMatch(/^🌈 Prism #6 — \d+:\d\d/);
 expect((await p.locator('.fin-share-text').textContent())).not.toMatch(/point/);
 const rec=await p.evaluate(()=>Object.values(JSON.parse(localStorage.getItem('digi-prism-v1')).done)[0]);
 expect(rec.sc).toBeUndefined();expect(rec.b).toBe(shone);expect(rec.w).toBe(1);
});

test('PRISM-E2E-02: GIVEN few beams WHEN solved THEN the note praises them, and reopening shows the same result',async({phone})=>{
 const p=phone.p,P=read(OLD);await goto(phone,OLD);await start(p);
 await expect(p.locator('.tools #revealBtn')).toHaveText('Reveal');  // an older page gets the button beside Check too
 await beam(p,'T0');
 for(const [c,o] of P.p)await cell(p,c,o+1);
 await H.tap(p,p.locator('#checkBtn'));await H.wait(p,900);
 await expect(p.locator('.fin-note')).toHaveText('Just 1 beam, fewer than our solver needed.');
 const hero=(await p.locator('.fin-hero').textContent()).trim(),share=(await p.locator('.fin-share-text').textContent()).trim();
 await p.reload();await H.wait(p,1500);
 await expect(p.locator('.fin-hero')).toHaveText(hero);
 expect((await p.locator('.fin-share-text').textContent()).trim()).toBe(share);
});

test('PRISM-E2E-03: GIVEN a result scored in points before 22 Dec WHEN reopened THEN it keeps its points',async({phone})=>{
 const p=phone.p,P=read(OLD);
 await goto(phone,OLD);
 await p.evaluate(id=>localStorage.setItem('digi-prism-v1',JSON.stringify({v:1,done:{[id]:{t:'1:20',s:80,b:7,w:1,h:0,sc:12,f:['T0','L1'],d:'2026-12-21'}}})),P.id);
 await p.reload();await H.wait(p,1500);
 await expect(p.locator('.fin-hero')).toHaveText('12 points');
 await expect(p.locator('.fin-note')).toHaveText(/^7 beams \+ 5 each for 1 wrong check\./);
 expect((await p.locator('.fin-share-text').textContent()).trim()).toMatch(/^🌈 Prism #1 — 12 points · 1:20/);
});

test('PRISM-E2E-04: GIVEN Reveal beside Check WHEN tapped twice THEN the answer shows with no score',async({phone})=>{
 const p=phone.p;await goto(phone,NEW);await start(p);
 await H.tap(p,p.locator('#revealBtn'));await expect(p.locator('#revealBtn')).toHaveText('Tap again');
 await H.tap(p,p.locator('#revealBtn'));await H.wait(p,900);
 await expect(p.locator('.fin-hero')).toHaveText('Revealed');
});
