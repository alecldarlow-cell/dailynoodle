'use strict';
// XMAS: Santa hats on Christmas Day (21 Dec 2026, Alec's pick of mock B; SITE.md › Christmas Day hats).
// On 25 December, London time, the masthead's noodle tile and every daily puzzle card wear a hat; no other day.
const {test,expect,goto}=require('./support');
async function at(phone,instant,file){await phone.p.clock.setSystemTime(new Date(instant));await goto(phone,file||'puzzles.html');}
const hat=(phone,sel)=>phone.p.locator(sel).first().evaluate(el=>getComputedStyle(el,'::before').backgroundImage);
const on=phone=>phone.p.evaluate(()=>document.documentElement.classList.contains('dn-xmas'));

for(const page of ['puzzles.html','index.html'])
test('XMAS-01: GIVEN it is just after midnight on 25 Dec in London WHEN '+page+' opens THEN the noodle tile and every puzzle card wear a Santa hat',async({phone})=>{
 await at(phone,'2026-12-25T00:05:00Z',page);
 expect(await on(phone)).toBe(true);
 expect(await hat(phone,'.mast .mono')).toContain('santa-hat.svg');
 const cards=phone.p.locator('#feed > li.puzzle-card:not([hidden])');
 expect(await cards.count()).toBeGreaterThanOrEqual(9);
 const all=await cards.evaluateAll(li=>li.map(x=>getComputedStyle(x,'::before').backgroundImage));
 for(const b of all)expect(b).toContain('santa-hat.svg');
 const svg=await phone.p.evaluate(()=>fetch('assets/santa-hat.svg').then(r=>r.ok));
 expect(svg).toBe(true);
 expect(phone.errors).toEqual([]);expect(phone.missing).toEqual([]);
});

for(const instant of ['2026-12-24T23:55:00Z','2026-12-26T00:05:00Z','2026-12-21T12:00:00Z'])
test('XMAS-02: GIVEN it is '+instant+' (not 25 Dec in London) WHEN Puzzles opens THEN there are no hats',async({phone})=>{
 await at(phone,instant);
 expect(await on(phone)).toBe(false);
 expect(await hat(phone,'.mast .mono')).toBe('none');
 expect(phone.errors).toEqual([]);
});

test('XMAS-03: GIVEN any other day WHEN Puzzles opens with ?xmas THEN the hats show, for a preview',async({phone})=>{
 await at(phone,'2026-12-21T12:00:00Z','puzzles.html?xmas');
 expect(await on(phone)).toBe(true);
 expect(await hat(phone,'.mast .mono')).toContain('santa-hat.svg');
});
