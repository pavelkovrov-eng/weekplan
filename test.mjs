// Run: node --test test.mjs   ·   one test: node --test --test-name-pattern="dates" test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const html=readFileSync(new URL("./index.html",import.meta.url),'utf8');
const src=html.match(/<script id="core">([\s\S]*?)<\/script>/)?.[1];
if(!src)throw new Error('no <script id="core"> in page');
const names=[...src.matchAll(/^(?:const|function)\s+([\w$]+)/gm)].map(m=>m[1]);
const core=new Function(src+`\nreturn{${names.join(',')}}`)();

test('dates',()=>{
  assert.equal(core.addDays('2026-10-25',7),'2026-11-01');
  assert.equal(core.addDays('2026-12-28',7),'2027-01-04');
  assert.equal(core.dow('2026-10-18'),0);
  assert.equal(core.sunOf('2026-10-24'),'2026-10-18');
  assert.equal(core.sunOf('2026-10-25'),'2026-10-25');
  assert.equal(core.dm('2027-01-17'),'17.01');
  assert.equal(core.wkDiff('2026-10-18','2026-11-01'),2);
  assert.equal(core.wkDiff('2026-11-01','2026-10-18'),-2);
  assert.ok(core.isoOk('2026-02-28'));assert.ok(!core.isoOk('2026-02-30'));assert.ok(!core.isoOk('x'));assert.ok(!core.isoOk(undefined));
  assert.match(core.todayIso(),/^\d{4}-\d\d-\d\d$/);
});
test('existing helpers survive the split',()=>{
  assert.deepEqual(core.span('22:00','02:00'),[1320,1560]);
  assert.equal(core.tr(1320,1560),'22:00–02:00 (למחרת)');
  assert.equal(core.esc('<a>'),'&lt;a&gt;');
});
const A='2026-10-18';
test('the week-A/B rotation is gone',()=>{
  assert.equal(core.rot,undefined);assert.equal(core.anchorOf,undefined);
  assert.equal(core.WKN.A,'כל שבוע');assert.equal(core.WKN.both,'כל שבוע');
});
test('clampSun',()=>{
  assert.equal(core.clampSun('2026-10-04'),'2026-10-04'); // no semester bounds any more (2026-11-19)
  assert.equal(core.clampSun('2027-05-02'),'2027-05-02');assert.equal(core.clampSun('2010-01-03'),core.sunOf(core.ERA.start));assert.equal(core.clampSun('2050-01-02'),core.lastSun);
  assert.equal(core.clampSun('2026-11-08'),'2026-11-08');
});
test('baseDay',()=>{
  assert.equal(core.baseDay('2026-10-26',[]),1);
  assert.equal(core.baseDay('2026-10-27',[]),null);   // elections
  assert.equal(core.baseDay('2027-01-17',[]),2);      // make-up day runs Tuesday
  assert.equal(core.baseDay('2027-01-18',[]),null);   // after semester
  assert.equal(core.baseDay('2026-10-17',[]),null);   // before semester
  assert.equal(core.baseDay('2026-11-02',[{kind:'off',date:'2026-11-02'}]),null);
  assert.equal(core.baseDay('2027-01-17',[{kind:'off',date:'2027-01-17'}]),null);
});
test('evsForWeek',()=>{
  const items=[{id:'a',kind:'anchor',date:A,updated:1},
    {id:'r1',kind:'open',day:4,start:'07:00',end:'15:00',week:'A'},
    {id:'r2',kind:'close',day:4,start:'15:00',end:'23:00',week:'B'},
    {id:'r3',kind:'study',day:5,start:'10:00',end:'12:00',week:'both',skip:['2026-10-23']},
    {id:'o1',kind:'gm',date:'2026-10-24',start:'18:00',end:'20:00'},
    {id:'d1',kind:'due',date:'2026-10-22',start:'23:59'}];
  const w1=core.evsForWeek('2026-10-18',items);
  assert.deepEqual(w1.filter(e=>e.src==='user').map(e=>e.id).sort(),['o1','r1','r2']);   // A/B docs of the retired rotation are weekly; r3 skips 23.10
  assert.equal(w1.find(e=>e.id==='o1').date,'2026-10-24');
  assert.equal(w1.find(e=>e.id==='o1').week,'date');
  assert.equal(w1.find(e=>e.id==='o1').kind,'other'); // retired kind:'gm' falls back to other
  assert.equal(w1.filter(e=>e.src==='base').length,11);assert.ok(!w1.some(e=>e.key==='b10')); // BASE[10] OB lecture is self:1 (self-paced on Zoom), never drawn; indices stay put
  const w2=core.evsForWeek('2026-10-25',items);
  assert.deepEqual(w2.filter(e=>e.src==='user').map(e=>e.id).sort(),['r1','r2','r3']);
  assert.equal(w2.filter(e=>e.src==='base'&&e.d===2).length,0);
  const mk=core.evsForWeek('2027-01-17',items);
  assert.deepEqual(mk.filter(e=>e.src==='base').map(e=>e.d),[0,0,0]);
  const ex=core.evsForWeek('2027-01-17',[]).filter(e=>e.src==='exam');
  assert.equal(ex.length,1);const mi=ex.find(e=>e.date==='2027-01-22');assert.equal(mi.e-mi.s,180);assert.equal(mi.room,"מועד א'"); // no English exams in the base: micro 22.01 only
});
test('tolerates old and malformed docs',()=>{
  const w=core.evsForWeek('2026-10-18',[{id:'old',kind:'weird',day:1,start:'10:00',end:'11:00',week:'both'},
    {id:'bad',kind:'open',date:'2026-13-01',start:'10:00',end:'11:00'},{id:'nod',kind:'open',start:'10:00',end:'11:00'},
    {id:'a',kind:'anchor',date:'garbage'}]);
  assert.deepEqual(w.filter(e=>e.src==='user').map(e=>[e.id,e.kind]),[['old','other']]);
});
test('A/B docs of the retired rotation show every week, with or without an anchor doc',()=>{
  const L=[{id:'a',kind:'open',day:4,start:'07:00',end:'15:00',week:'A'},{id:'b',kind:'study',day:5,start:'10:00',end:'12:00',week:'both'},{id:'c',kind:'close',day:2,start:'18:00',end:'23:00',week:'B'}];
  for(const sun of ['2026-10-18','2026-10-25'])for(const extra of [[],[{id:'x',kind:'anchor',date:'2026-10-18',updated:1}]])
    assert.deepEqual(core.evsForWeek(sun,[...L,...extra]).filter(e=>e.src==='user').map(e=>e.id).sort(),['a','b','c']);
  assert.equal(core.lineTxt(core.evsForWeek('2026-10-18',L).find(e=>e.id==='a')).meta,'כל שבוע');
});
test('upcoming',()=>{
  const items=[{id:'d1',kind:'due',date:'2027-01-20',start:'23:59',title:'מטלה 3'},{id:'d2',kind:'due',date:'2027-01-21',title:'x',done:true}];
  const L=core.upcoming('2027-01-19',items,3);
  assert.deepEqual(L.map(x=>x.title),['מטלה 3','מבוא למיקרו','הסתברות וסטטיסטיקה']);
  assert.equal(L[0].daysLeft,1);assert.equal(L[1].tag,"מועד א'");assert.equal(L[0].id,'d1');
  assert.equal(core.upcoming('2027-03-09',[]).length,0);
});
test('stats + analyze with exams',()=>{
  const s=core.stats(core.evsForWeek('2027-01-17',[]));
  assert.equal(s.cls,330);assert.equal(s.ex,180);assert.equal(s.total,510);assert.equal(s.studyDays,1);
  const an=core.analyze(core.evsForWeek('2027-01-17',[{id:'s',kind:'open',date:'2027-01-22',start:'08:00',end:'12:00'}]));
  assert.equal(an.bad.length,1);assert.ok(an.bad[0].includes("מועד א'"));assert.ok(an.clash.has('x0'));
});
test('toDoc',()=>{
  const f={kind:'open',title:'',day:2,start:'07:00',end:'15:00',week:'date',note:'',updated:5};
  const one=core.toDoc(f,'2026-10-25');
  assert.deepEqual(Object.keys(one).sort(),['date','end','kind','note','start','title','updated']);
  assert.equal(one.date,'2026-10-27');
  const r=core.toDoc({...f,week:'A',skip:['2026-11-01']},'2026-10-25');
  assert.equal(r.week,'A');assert.equal(r.day,2);assert.deepEqual(r.skip,['2026-11-01']);assert.equal(r.date,undefined);
  assert.deepEqual(core.toDoc({...f,week:'both'},'2026-10-25').skip,[]);
});
test('toDoc due',()=>{
  const d=core.toDoc({kind:'due',title:'מטלה',day:4,start:'',end:'',week:'A',note:'',updated:1},'2026-10-25');
  assert.deepEqual(d,{kind:'due',title:'מטלה',note:'',updated:1,date:'2026-10-29',start:'23:59',done:false});
  assert.equal(core.toDoc({kind:'due',title:'מטלה',day:4,start:'23:59',week:'A',note:'',updated:1,done:true},'2026-10-25').done,true);
  assert.equal(core.KINDS.due.label,'הגשה');
  assert.equal(core.evsForWeek('2026-10-25',[{id:'x',kind:'due',date:'2026-10-29',start:'12:00',end:'13:00'}]).filter(e=>e.src==='user').length,0);
});
test('ics',()=>{
  assert.equal(core.icsEsc('a,b;c\\d\ne'),'a\\,b\\;c\\\\d\\ne');
  const long='SUMMARY:'+'א'.repeat(60),f=core.icsFold(long);
  f.split('\r\n').forEach(l=>assert.ok(new TextEncoder().encode(l).length<=75));
  assert.equal(f.split('\r\n').map((l,i)=>i?l.slice(1):l).join(''),long);
  assert.equal(core.icsDT('2026-10-22',1560),'20261023T020000');
  assert.equal(core.icsDT('2026-10-24',1560),'20261025T020000'); // Sat-night shift on the DST-end night
  const items=[{id:'a',kind:'anchor',date:'2026-10-18',updated:1},{id:'n',kind:'close',day:4,start:'18:00',end:'02:00',week:'both'},{id:'d',kind:'due',date:'2026-11-05',start:'23:59',title:'מטלה, 1'}];
  const ics=core.buildIcs(items,'20261008T000000Z');
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.ok(ics.includes('BEGIN:VTIMEZONE'));assert.ok(!/[^\r]\n/.test(ics));
  assert.ok(ics.includes('DTSTART;TZID=Asia/Jerusalem:20261022T180000\r\nDTEND;TZID=Asia/Jerusalem:20261023T020000'));
  assert.ok(ics.includes('SUMMARY:הגשה: מטלה\\, 1'));
  assert.ok(ics.includes('DTSTART;TZID=Asia/Jerusalem:20261105T232900'));
  assert.ok(!ics.includes('DTSTART;TZID=Asia/Jerusalem:20261027T'),'no classes on election day');
  assert.equal(ics.match(/BEGIN:VEVENT/g).length,143+12+18+1); // the weekly Thursday shift: 22.10–18.02 (from 21.02 it belongs to semester ב's export)
  const early=core.semEvents([{id:'e',kind:'due',date:'2026-11-05',start:'00:15'}]).find(x=>x.uid==='ue-2026-11-05');
  assert.ok(early.s>=0&&early.e>early.s);
});
test('untitled deadline summary',()=>{
  assert.equal(core.semEvents([{id:'q',kind:'due',date:'2026-11-05',start:'12:00'}]).find(x=>x.uid==='uq-2026-11-05').summary,'הגשה');
  assert.equal(core.semEvents([{id:'q',kind:'due',date:'2026-11-05',start:'12:00',title:'מטלה'}]).find(x=>x.uid==='uq-2026-11-05').summary,'הגשה: מטלה');
});
test('zip',()=>{
  assert.equal(core.crc32(new TextEncoder().encode('123456789')),0xCBF43926);
  const dir=mkdtempSync(join(tmpdir(),'wp-')),p=join(dir,'t.zip'),text='BEGIN:VCALENDAR\r\nשלום\r\nEND:VCALENDAR\r\n';
  writeFileSync(p,core.zip1('weekplan-semA.ics',text));
  assert.equal(execFileSync('unzip',['-p',p,'weekplan-semA.ics']).toString('utf8'),text);
});
test('csv',()=>{
  const csv=core.buildCsv([{id:'n',kind:'close',day:4,start:'18:00',end:'02:00',week:'both',title:'סגירה "ערב"'}]);
  const lines=csv.trim().split('\r\n');
  assert.equal(lines[0],'Subject,Start Date,Start Time,End Date,End Time,Description,Location');
  assert.ok(lines.includes('"סגירה ""ערב""","10/22/2026","6:00 PM","10/23/2026","2:00 AM","",""'));
  assert.ok(lines.includes('"מבחן: מבוא למיקרו · מועד א\'","01/22/2027","9:00 AM","01/22/2027","12:00 PM","",""'));
  assert.equal(lines.length,1+143+12+18);
  assert.equal(core.ampm(0),'12:00 AM');assert.equal(core.ampm(720),'12:00 PM');
});
test('detach',()=>{
  const prev={id:'r1',kind:'close',title:'סגירה',day:4,start:'15:00',end:'23:00',week:'A',note:'n',skip:['2026-10-22'],updated:1};
  const f={kind:'close',title:'סגירה',day:4,start:'16:00',end:'23:00',week:'date',note:'n',updated:9};
  const{one,series}=core.detach(prev,f,'2026-11-01','2026-11-05');
  assert.deepEqual(series,{kind:'close',title:'סגירה',day:4,start:'15:00',end:'23:00',week:'A',note:'n',skip:['2026-10-22','2026-11-05'],updated:9});
  assert.equal(series.id,undefined);assert.equal(series.date,undefined);
  assert.deepEqual(Object.keys(one).sort(),['date','end','kind','note','start','title','updated']);
  assert.equal(one.date,'2026-11-05');assert.equal(one.start,'16:00');
  assert.equal(core.detach({...prev,skip:undefined},f,'2026-11-01','2026-11-05').series.skip.join(),'2026-11-05');
  const due=core.detach(prev,{...f,kind:'due',week:'A',done:false},'2026-11-01','2026-11-05');
  assert.deepEqual(due.one,{kind:'due',title:'סגירה',note:'n',updated:9,date:'2026-11-05',start:'16:00',done:false});
  assert.equal(due.series.week,'A');assert.deepEqual(due.series.skip,['2026-10-22','2026-11-05']);
});
test('late-night rule looks at the next Sunday',()=>{
  const run=(sun,date)=>{const items=[{id:'s',kind:'close',date,start:'18:00',end:'01:00'}];
    return core.analyze(core.evsForWeek(sun,items),core.evsForWeek(core.addDays(sun,7),items).filter(e=>e.d===0)).soft};
  assert.equal(run('2027-01-17','2027-01-23').length,0); // next Sunday 24.01 is empty; 17.01 (6 days earlier) must not count
  const w=run('2027-01-10','2027-01-16');                // next Sunday 17.01 is the make-up day, first class 10:15
  assert.equal(w.length,1);assert.ok(w[0].includes('מבוא למיקרו')&&w[0].includes('10:15')&&w[0].includes(core.DAYS[0]));
});
test('every course maps to a color class',()=>{
  const ids=new Set(Object.values(core.COURSE));
  assert.equal(ids.size,12);
  [...core.TERMS.flatMap(t=>[...t.tracks.a,...t.tracks.b]).map(b=>b.t),...core.EXAMS.map(x=>x.c)].forEach(t=>assert.ok(core.COURSE[t],'no COURSE entry for '+t));
  const evs=core.evsForWeek('2027-01-17',[]);
  assert.ok(evs.filter(e=>e.src==='base'||e.src==='exam').every(e=>e.course===core.COURSE[e.title]));
  assert.equal(evs.find(e=>e.src==='exam'&&e.date==='2027-01-22').course,'micro');
  assert.ok(core.evsForWeek('2026-10-18',[]).filter(e=>e.src==='base').every(e=>ids.has(e.course)));
});
const cx=(date,base)=>({id:'c'+date+base,kind:'cancel',date,base,updated:1});
test('cancel flags only that date and base index',()=>{
  const items=[cx('2026-10-19',5)];
  const w=core.evsForWeek('2026-10-18',items);
  assert.deepEqual(w.filter(e=>e.cancelled).map(e=>e.key),['b5']);
  assert.equal(w.filter(e=>e.src==='base').length,11);
  assert.equal(core.evsForWeek('2026-10-25',items).filter(e=>e.cancelled).length,0);
  assert.equal(core.evsForWeek('2026-10-18',[cx('2026-10-19',4)]).filter(e=>e.cancelled).map(e=>e.key).join(),'b4');
  assert.equal(core.cancelOf('2026-10-19',5,items).id,items[0].id);
  assert.equal(core.cancelOf('2026-10-19',6,items),undefined);
  assert.equal(core.cancelOf('2026-10-26',5,items),undefined);
});
test('a cancel doc never renders as a user event',()=>{
  const d={...cx('2026-10-19',5),start:'10:00',end:'11:00',week:'both',day:1};
  assert.equal(core.evsForWeek('2026-10-18',[d]).filter(e=>e.src==='user').length,0);
});
test('stats skips cancelled classes',()=>{
  const all=core.stats(core.evsForWeek('2026-10-18',[]));
  const one=core.stats(core.evsForWeek('2026-10-18',[cx('2026-10-19',5)]));
  assert.equal(all.cls-one.cls,90);assert.equal(one.total,all.total-90);assert.equal(one.studyDays,all.studyDays);
  const wed=core.stats(core.evsForWeek('2026-10-18',[10,11,12].map(i=>cx('2026-10-21',i))));
  assert.equal(wed.studyDays,all.studyDays-1);assert.ok(wed.freeNames.includes(core.DAYS[3]));
});
test('cancelled class does not clash or crowd a shift',()=>{
  const run=(from,to,cancel)=>{const items=[{id:'s',kind:'open',date:'2026-10-19',start:from,end:to}].concat(cancel?[cx('2026-10-19',5)]:[]);
    return core.analyze(core.evsForWeek('2026-10-18',items))};
  assert.equal(run('10:30','12:00',false).bad.length,1);
  const a=run('10:30','12:00',true);assert.equal(a.bad.length,0);assert.equal(a.soft.length,0);assert.equal(a.clash.size,0);
  assert.equal(run('12:10','13:30',false).soft.length,1);                 // 10 min after the micro lecture
  assert.equal(run('12:10','13:30',true).soft.length,0);
});
test('cancelled Sunday class does not feed the Saturday late-night rule',()=>{
  const sat={id:'s',kind:'close',date:'2026-10-24',start:'18:00',end:'01:00'};
  const run=items=>core.analyze(core.evsForWeek('2026-10-18',items),core.evsForWeek('2026-10-25',items).filter(e=>e.d===0)).soft.length;
  assert.equal(run([sat]),1);                              // 10:15 class, 9h15 after midnight shift end
  assert.equal(run([sat,cx('2026-10-25',0)]),0);           // next class is 12:00
});
test('export omits a cancelled class',()=>{
  const items=[cx('2026-10-19',5)];
  assert.equal(core.semEvents(items).length,core.semEvents([]).length-1);
  assert.ok(!core.semEvents(items).some(x=>x.uid==='b5-2026-10-19'));assert.ok(core.semEvents([]).some(x=>x.uid==='b5-2026-10-19'));
  assert.equal(core.buildIcs(items,'20261008T000000Z').match(/BEGIN:VEVENT/g).length,143+12-1);
  assert.equal(core.buildCsv(items).trim().split('\r\n').length,1+143+12-1);
});
test('cancel works on the make-up day with the base index',()=>{
  const items=[cx('2027-01-17',7)];                         // BASE[7] = Tuesday micro tutorial
  const w=core.evsForWeek('2027-01-17',items);
  assert.deepEqual(w.filter(e=>e.cancelled).map(e=>e.key),['b7']);
  assert.equal(core.stats(w).cls,330-90);
  assert.equal(core.semEvents(items).length,core.semEvents([]).length-1);
  assert.equal(core.evsForWeek('2026-10-20',items).filter(e=>e.cancelled).length,0);
});
test('month helpers',()=>{
  assert.equal(core.MONTHS.length,12);assert.equal(core.MONTHS[9],'אוקטובר');
  assert.equal(core.ymOf('2026-10-18'),'2026-10');
  assert.equal(core.addMonths('2026-12',1),'2027-01');assert.equal(core.addMonths('2027-01',-1),'2026-12');
  assert.equal(core.addMonths('2026-10',0),'2026-10');assert.equal(core.addMonths('2026-10',-10),'2025-12');assert.equal(core.addMonths('2026-10',17),'2028-03');
  assert.deepEqual(core.monthSuns('2026-10'),['2026-09-27','2026-10-04','2026-10-11','2026-10-18','2026-10-25']);
  assert.deepEqual(core.monthSuns('2027-02'),['2027-01-31','2027-02-07','2027-02-14','2027-02-21','2027-02-28']);
  assert.equal(core.monthSuns('2027-01').length,6);assert.equal(core.monthSuns('2027-01')[0],'2026-12-27');assert.equal(core.monthSuns('2027-01')[5],'2027-01-31');
  assert.deepEqual(core.monthSuns('2027-03').slice(-1),['2027-03-28']);
});
test('clampYm',()=>{
  assert.equal(core.clampYm('2026-09'),'2026-09');assert.equal(core.clampYm('2027-05'),'2027-05');assert.equal(core.clampYm('2019-01'),'2020-01');
  assert.equal(core.clampYm('2026-10'),'2026-10');assert.equal(core.clampYm('2027-03'),'2027-03');assert.equal(core.clampYm('2026-12'),'2026-12');
});
test('every course has a short month-view name',()=>{
  for(const id of Object.values(core.COURSE))assert.ok(core.CSHORT[id],id);
  assert.equal(core.CSHORT.data,'נתונים ו-AI');
});
test('b64enc/b64dec: UTF-8 safe, tolerate GitHub newlines',()=>{
  const he='שלום עולם — ✓ 😀 "x"\n';
  assert.equal(core.b64enc('abc'),'YWJj');assert.equal(core.b64enc(''),'');
  assert.equal(core.b64enc(he),Buffer.from(he).toString('base64'));
  assert.equal(core.b64dec(core.b64enc(he)),he);
  const wrapped=Buffer.from(he.repeat(8)).toString('base64').replace(/(.{60})/g,'$1\n'); // GitHub wraps content at 60 chars
  assert.ok(wrapped.includes('\n'));assert.equal(core.b64dec(wrapped),he.repeat(8));
  const big='א'.repeat(20000);assert.equal(core.b64dec(core.b64enc(big)),big); // past the chunk size
});
test('storeToItems/itemsToStore',()=>{
  const st={v:1,items:{a1:{kind:'open',day:4,week:'A',start:'07:00',end:'15:00'},b2:{kind:'due',date:'2026-10-22',title:'עבודה'}}};
  const it=core.storeToItems(st);
  assert.deepEqual(it,[{kind:'open',day:4,week:'A',start:'07:00',end:'15:00',id:'a1'},{kind:'due',date:'2026-10-22',title:'עבודה',id:'b2'}]);
  assert.deepEqual(core.itemsToStore(it),st);
  assert.deepEqual(core.itemsToStore([]),{v:1,items:{}});
  for(const bad of [null,undefined,{},{items:null},{items:[1]},'x'])assert.deepEqual(core.storeToItems(bad),[]);
  assert.deepEqual(core.storeToItems({v:1,items:{a:null,b:3,c:{kind:'x'}}}),[{kind:'x',id:'c'}]);
});
test('applyOp: set / replace / delete, never mutates',()=>{
  const st={v:1,items:{a:{kind:'open'},b:{kind:'close'}}},snap=JSON.stringify(st);
  assert.deepEqual(core.applyOp(st,{id:'c',doc:{kind:'due'}}).items,{a:{kind:'open'},b:{kind:'close'},c:{kind:'due'}});
  assert.deepEqual(core.applyOp(st,{id:'a',doc:{kind:'study',id:'a'}}).items.a,{kind:'study'}); // id lives in the key, not the doc
  assert.deepEqual(core.applyOp(st,{id:'a',doc:null}),{v:1,items:{b:{kind:'close'}}});
  assert.deepEqual(core.applyOp(st,{id:'zz',doc:null}),st);
  assert.deepEqual(core.applyOp(null,{id:'a',doc:{kind:'x'}}),{v:1,items:{a:{kind:'x'}}});
  assert.equal(JSON.stringify(st),snap);
});
test('clampDay / pickDay: the navigable days are only the wide ERA window',()=>{
  assert.equal(core.clampDay('2026-10-11'),'2026-10-11');assert.equal(core.clampDay('2027-05-01'),'2027-05-01');assert.equal(core.clampDay('2045-05-01'),core.ERA.last);
  assert.equal(core.clampDay('2026-11-04'),'2026-11-04');assert.equal(core.clampDay('2027-03-13'),'2027-03-13');
  assert.equal(core.sunOf(core.clampDay('2045-05-01')),core.lastSun);
  const wk=['2026-11-01','2026-11-07'];
  assert.equal(core.pickDay('2026-11-03',...wk,'2026-11-05'),'2026-11-03'); // the pick is inside the period: keep it
  assert.equal(core.pickDay('2026-11-10',...wk,'2026-11-05'),'2026-11-05'); // else today, if inside
  assert.equal(core.pickDay('2026-11-10',...wk,'2026-12-05'),'2026-11-01'); // else the first day
  assert.equal(core.pickDay('2026-10-14','2026-10-11','2026-10-17','2026-10-12'),'2026-10-14'); // no semester clamp any more
});
test('swipeDir: >=50px, mostly horizontal; Hebrew/RTL, a swipe to the right is the next day',()=>{
  assert.equal(core.swipeDir(60,5),1);assert.equal(core.swipeDir(-60,-5),-1);
  assert.equal(core.swipeDir(49,0),0);assert.equal(core.swipeDir(50,0),1);
  assert.equal(core.swipeDir(80,60),0);assert.equal(core.swipeDir(90,60),1);assert.equal(core.swipeDir(0,-120),0);
});
test('dayLines: one day, ordered by time, deadlines included',()=>{
  const items=[{id:'a',kind:'anchor',date:A,updated:1},
    {id:'o',kind:'open',day:1,start:'07:00',end:'09:00',week:'both'},
    {id:'c',kind:'close',day:1,start:'16:00',end:'23:00',week:'A'},
    {id:'d1',kind:'due',date:'2026-10-19',start:'12:00',title:'מטלה 1',note:'ב-Moodle'},
    {id:'d2',kind:'due',date:'2026-10-19'},
    {id:'d3',kind:'due',date:'2026-10-20',start:'10:00'}];
  const L=core.dayLines('2026-10-19',items);
  assert.deepEqual(L.map(l=>l.key),['uo','b4','b5','dd1','b6','uc','dd2']);
  assert.deepEqual(L.map(l=>l.s),[420,510,630,720,840,960,1439]);
  assert.equal(L.every(l=>l.date==='2026-10-19'),true);
  const d=L.find(l=>l.id==='d1');assert.deepEqual([d.src,d.title,d.note,d.done,d.e],['due','מטלה 1','ב-Moodle',false,720]);
  assert.equal(L.find(l=>l.id==='d2').title,'');assert.equal(L.find(l=>l.id==='d2').s,1439);
  // cancelled classes stay in the list, flagged; items of the other week type and other days stay out
  const cx=core.dayLines('2026-10-19',[...items,{id:'k',kind:'cancel',date:'2026-10-19',base:5}]);
  assert.deepEqual(cx.filter(l=>l.cancelled).map(l=>l.key),['b5']);
  assert.equal(core.dayLines('2026-10-26',items).some(l=>l.id==='c'),true);  // a week-A doc of the retired rotation is weekly now
  assert.deepEqual(core.dayLines('2026-10-27',[]),[]);                       // election day: no classes
  assert.equal(core.dayLines('2026-10-27',[{id:'off',kind:'off',date:'2026-10-27'}]).length,0);
  assert.deepEqual(core.dayLines('2027-01-17',[]).map(l=>l.key),['b7','b8','b9']); // make-up day: Sunday runs Tuesday's timetable
});
test('lineTxt: colour, title and meta of a list line',()=>{
  const ev=d=>core.evsForWeek('2026-10-18',[{id:'a',kind:'anchor',date:A,updated:1},{id:'u',kind:'open',day:4,start:'07:00',end:'15:00',week:'both',note:'חנות'},{id:'v',kind:'study',date:'2026-10-24',start:'10:00',end:'12:00'}]).find(d);
  assert.deepEqual(core.lineTxt(ev(e=>e.key==='b0')),{col:'--c-stat',ttl:'הסתברות וסטטיסטיקה · תרגיל',meta:'כלכלה 103'});
  assert.deepEqual(core.lineTxt(ev(e=>e.key==='b11')),{col:'--c-math',ttl:"מתמטיקה א' · שיעור",meta:'כלכלה 101'});
  assert.deepEqual(core.lineTxt(ev(e=>e.id==='u')),{col:'--open-bd',ttl:'משמרת פתיחה',meta:'כל שבוע · חנות'});
  assert.deepEqual(core.lineTxt(ev(e=>e.id==='v')),{col:'--study-bd',ttl:'למידה עצמית',meta:'חד-פעמי'});
  const x=core.evsForWeek('2027-01-17',[]).find(e=>e.src==='exam'&&e.date==='2027-01-22');
  assert.deepEqual(core.lineTxt(x),{col:'--c-micro',ttl:'מבוא למיקרו · מבחן',meta:"מועד א'"});
  const d=core.dayLines('2026-10-27',[{id:'d1',kind:'due',date:'2026-10-27',title:'מטלה',note:'n'},{id:'d2',kind:'due',date:'2026-10-27'}]); // election day: only deadlines
  assert.deepEqual(core.lineTxt(d[0]),{col:'--bad-bd',ttl:'הגשה: מטלה',meta:'n'});
  assert.deepEqual(core.lineTxt(d[1]),{col:'--bad-bd',ttl:'הגשה',meta:''});
});
test('DAYI: one initial per weekday',()=>{
  assert.equal(core.DAYI.length,7);assert.equal(core.DAYI[0],'א');assert.equal(core.DAYI[6],'ש');
});
test('storeValid: only {v:1,items:{…}} is a store',()=>{
  assert.ok(core.storeValid({v:1,items:{}}));assert.ok(core.storeValid({v:1,items:{a:{kind:'x'}}}));
  for(const bad of [null,undefined,[],'x',3,{},{items:{}},{v:2,items:{}},{v:1},{v:1,items:null},{v:1,items:[]},{v:1,items:'x'}])assert.ok(!core.storeValid(bad),JSON.stringify(bad));
});
test('opNoop: an op that changes nothing needs no commit',()=>{
  const st={v:1,items:{a:{kind:'open',day:4},b:{kind:'close'}}};
  assert.ok(core.opNoop(st,{id:'zz',doc:null}));                          // delete of a missing id
  assert.ok(core.opNoop(st,{id:'a',doc:{kind:'open',day:4}}));            // identical set
  assert.ok(core.opNoop(st,{id:'a',doc:{kind:'open',day:4,id:'a'}}));     // the id is not part of the doc
  assert.ok(!core.opNoop(st,{id:'a',doc:{kind:'open',day:5}}));
  assert.ok(!core.opNoop(st,{id:'c',doc:{kind:'open',day:4}}));
  assert.ok(!core.opNoop(st,{id:'a',doc:null}));
  assert.ok(core.opNoop({v:1,items:{}},{id:'a',doc:null}));
});
test('dmy + courseOk + dueLbl: course short name precedes the deadline title',()=>{
  assert.equal(core.dmy('2026-10-18'),'18.10.26');assert.equal(core.dmy('2027-03-13'),'13.03.27');
  assert.ok(core.courseOk('micro'));assert.ok(core.courseOk('eng'));
  for(const bad of ['','nope',undefined,null,3,'constructor','__proto__','toString'])assert.ok(!core.courseOk(bad),String(bad));
  assert.equal(core.dueName({title:'מטלה 1',course:'micro'}),'מיקרו · מטלה 1');
  assert.equal(core.dueName({title:'',course:'micro'}),'מיקרו');
  assert.equal(core.dueName({title:'מטלה 1'}),'מטלה 1');assert.equal(core.dueName({title:'מטלה 1',course:'nope'}),'מטלה 1');assert.equal(core.dueName({}),'');
  assert.equal(core.dueLbl({title:'מטלה 1',course:'micro'}),'הגשה: מיקרו · מטלה 1');
  assert.equal(core.dueLbl({title:'',course:'micro'}),'הגשה: מיקרו');
  assert.equal(core.dueLbl({title:'מטלה 1'}),'הגשה: מטלה 1');assert.equal(core.dueLbl({}),'הגשה');
  assert.equal(core.dueCls({course:'micro'}),'cd c-micro');assert.equal(core.dueCls({course:'nope'}),'');assert.equal(core.dueCls({}),'');
});
test('toDoc with a picked date: due and one-off follow f.date, not the shown week',()=>{
  const due={kind:'due',title:'מטלה',day:4,date:'2026-11-10',start:'',end:'',week:'A',note:'',updated:1};
  assert.equal(core.toDoc(due,'2026-10-25').date,'2026-11-10');                              // a date three weeks past the dialog's week
  const one=core.toDoc({kind:'open',title:'',day:4,date:'2027-03-13',start:'07:00',end:'15:00',week:'date',note:'',updated:5},'2026-10-25');
  assert.equal(one.date,'2027-03-13');assert.deepEqual(Object.keys(one).sort(),['date','end','kind','note','start','title','updated']);
  assert.equal(core.toDoc({...due,date:'2026-02-30'},'2026-10-25').date,'2026-10-29');         // not a valid ISO date: the old weekday-in-week rule
  assert.equal(core.toDoc({...due,date:''},'2026-10-25').date,'2026-10-29');assert.equal(core.toDoc({...due,date:undefined},'2026-10-25').date,'2026-10-29');
  const rec=core.toDoc({kind:'open',title:'',day:2,date:'2026-12-01',start:'07:00',end:'15:00',week:'A',note:'',updated:5},'2026-10-25');
  assert.equal(rec.date,undefined);assert.equal(rec.day,2);                                    // recurring ignores the date
});
test('toDoc: course on a deadline, omitted when none or unknown',()=>{
  const f={kind:'due',title:'מטלה',day:4,start:'23:59',week:'A',note:'',updated:1};
  assert.equal(core.toDoc({...f,course:'micro'},'2026-10-25').course,'micro');
  for(const c of ['',undefined,'nope','constructor'])assert.ok(!('course' in core.toDoc({...f,course:c},'2026-10-25')),String(c));
  assert.deepEqual(core.toDoc({...f,course:'math'},'2026-10-25'),{kind:'due',title:'מטלה',note:'',updated:1,date:'2026-10-29',start:'23:59',done:false,course:'math'});
  assert.ok(!('course' in core.toDoc({kind:'open',title:'',day:2,start:'07:00',end:'15:00',week:'date',note:'',updated:5,course:'micro'},'2026-10-25')));  // only a deadline has a course
  assert.ok(!('course' in core.toDoc({kind:'open',title:'',day:2,start:'07:00',end:'15:00',week:'both',note:'',updated:5,course:'micro'},'2026-10-25')));
});
test('detach with a picked date: the new doc gets it, the series skips the occurrence',()=>{
  const prev={id:'r1',kind:'close',title:'סגירה',day:4,start:'15:00',end:'23:00',week:'A',note:'',skip:[],updated:1};
  const f={kind:'close',title:'סגירה',day:2,date:'2026-12-08',start:'16:00',end:'23:00',week:'date',note:'',updated:9};
  const{one,series}=core.detach(prev,f,'2026-11-01','2026-11-05');
  assert.equal(one.date,'2026-12-08');assert.deepEqual(series.skip,['2026-11-05']);assert.equal(series.week,'A');
  const due=core.detach(prev,{...f,kind:'due',course:'acc',done:false},'2026-11-01','2026-11-05');
  assert.equal(due.one.date,'2026-12-08');assert.equal(due.one.course,'acc');assert.equal(due.one.kind,'due');
  assert.equal(core.detach(prev,{...f,date:undefined},'2026-11-01','2026-11-05').one.date,'2026-11-03');   // fallback: sun + day
});
test('detach clash check: the series stays in the compared items, minus the moved occurrence',()=>{ // what hint() does for "only on this date" on a series occurrence
  const series={id:'r1',kind:'close',title:'',day:4,start:'15:00',end:'23:00',week:'both',note:'',updated:1},occ='2026-11-05';
  const hits=(its,skip)=>core.evsForWeek('2026-11-08',its,skip).filter(o=>o.d===4&&900<o.e&&o.s<1380);              // a 16:00-23:00 block on Thu 12.11
  const its=[{...series,skip:[occ]}];                                                                                   // the series as it is after the save
  assert.equal(hits([series],'r1').length,0);                                                                           // old check: the whole series dropped, no clash seen
  assert.equal(hits(its,null).length,1);                                                                                // fixed check: the series' own 12.11 occurrence clashes
  const{one,series:ser}=core.detach(series,{kind:'close',title:'',day:4,date:'2026-11-12',start:'16:00',end:'23:00',week:'date',note:'',updated:2,done:false},'2026-11-01',occ);
  assert.ok(core.analyze(core.evsForWeek('2026-11-08',[{...one,id:'n1'},{...ser,id:'r1'}])).bad.length>0);             // and the saved result really does clash
  assert.equal(core.evsForWeek('2026-11-01',its).filter(o=>o.d===4).length,0);                                          // the moved occurrence itself (05.11) is gone, so moving it within its own week is no false clash
});
test('upcoming carries the course of a deadline',()=>{
  const items=[{id:'d1',kind:'due',date:'2027-01-20',start:'23:59',title:'מטלה 3',course:'micro'},{id:'d2',kind:'due',date:'2027-01-20',start:'23:58',course:'math'},
    {id:'d3',kind:'due',date:'2027-01-20',start:'23:57',title:'בלי',course:'nope'},{id:'d4',kind:'due',date:'2027-01-20',start:'23:56'}];
  const L=core.upcoming('2027-01-19',items,10),by=id=>L.find(x=>x.id===id);
  assert.equal(by('d1').course,'micro');assert.equal(by('d1').title,'מיקרו · מטלה 3');assert.equal(by('d1').tag,'הגשה');
  assert.equal(by('d2').course,'math');assert.equal(by('d2').title,"מתמטיקה");                // no title: just the short name
  assert.ok(!by('d3').course);assert.equal(by('d3').title,'בלי');                             // unknown id: treated as none
  assert.ok(!by('d4').course);assert.equal(by('d4').title,'הגשה');                             // as before
  assert.ok(L.filter(x=>x.exam).every(x=>!x.course));
});
test('dayLines + lineTxt: a deadline with a course takes its colour and name',()=>{
  const d=core.dayLines('2026-10-27',[{id:'a',kind:'due',date:'2026-10-27',title:'מטלה',note:'n',course:'micro'},{id:'b',kind:'due',date:'2026-10-27',course:'ob'},
    {id:'c',kind:'due',date:'2026-10-27',title:'x',course:'nope'},{id:'e',kind:'due',date:'2026-10-27',title:'y'}]);
  const L=Object.fromEntries(d.map(l=>[l.id,l]));
  assert.equal(L.a.title,'מטלה');assert.equal(L.a.course,'micro');
  assert.deepEqual(core.lineTxt(L.a),{col:'--c-micro',ttl:'הגשה: מיקרו · מטלה',meta:'n'});
  assert.deepEqual(core.lineTxt(L.b),{col:'--c-ob',ttl:'הגשה: התנהגות ארגונית',meta:''});
  assert.deepEqual(core.lineTxt(L.c),{col:'--bad-bd',ttl:'הגשה: x',meta:''});
  assert.deepEqual(core.lineTxt(L.e),{col:'--bad-bd',ttl:'הגשה: y',meta:''});
});
test('export: the course short name goes into the deadline title',()=>{
  const items=[{id:'d',kind:'due',date:'2026-11-05',start:'23:59',title:'מטלה, 1',course:'micro'},{id:'e',kind:'due',date:'2026-11-06',start:'23:59',course:'acc'},{id:'f',kind:'due',date:'2026-11-07',start:'23:59',title:'בלי',course:'nope'}];
  const sm=id=>core.semEvents(items).find(x=>x.uid.startsWith('u'+id+'-')).summary;
  assert.equal(sm('d'),'הגשה: מיקרו · מטלה, 1');assert.equal(sm('e'),'הגשה: חשבונאות');assert.equal(sm('f'),'הגשה: בלי');
  assert.ok(core.buildIcs(items,'20261008T000000Z').includes('SUMMARY:הגשה: מיקרו · מטלה\\, 1'));
  assert.ok(core.buildCsv(items).split('\r\n').includes('"הגשה: מיקרו · מטלה, 1","11/05/2026","11:29 PM","11/05/2026","11:59 PM","",""'));
});

test('shiftMonths: monthly shift hours, from the first shift to the month after today',()=>{
  const sh=(id,o)=>({id,kind:'open',title:'',start:'08:00',end:'16:00',note:'',updated:1,...o}),T='2026-11-19';
  const none=core.shiftMonths([],T);
  assert.deepEqual(none.rows.map(r=>r.ym),['2026-11','2026-12']);assert.equal(none.n,0);
  // an old weekly doc (no from) starts 18.10.26: Mondays 19.10 .. 28.12 (the month after today)
  const mon=core.shiftMonths([sh('m',{day:1,week:'both'})],T);
  assert.deepEqual(mon.rows.map(r=>r.ym),['2026-10','2026-11','2026-12']);
  assert.equal(mon.rows[0].n,2);assert.equal(mon.rows[1].n,5);assert.equal(mon.rows[2].n,4);assert.equal(mon.min,mon.n*480);
  assert.equal(core.shiftMonths([sh('x',{day:1,week:'A'})],T).n,mon.n); // A/B docs of the retired rotation count every week
  // a new weekly doc with from: only from that date
  const fr=core.shiftMonths([sh('f',{day:1,week:'both',from:'2026-11-23'})],T);
  assert.deepEqual(fr.rows.map(r=>[r.ym,r.n]),[['2026-11',2],['2026-12',4]]);
  // skipped, one-off, non-shift kinds, overnight, far one-offs stretch the range
  assert.equal(core.shiftMonths([sh('m',{day:1,week:'both',skip:['2026-10-19']})],T).rows[0].n,1);
  const one=core.shiftMonths([sh('o',{date:'2026-12-31',end:'02:00',kind:'close',start:'18:00'})],T);
  assert.equal(one.rows.find(r=>r.ym==='2026-12').min,480);assert.equal(one.n,1);
  assert.equal(core.shiftMonths([sh('s',{day:1,week:'both',kind:'study'}),sh('d',{day:1,week:'both',kind:'other'})],T).n,0);
  const far=core.shiftMonths([sh('late',{date:'2027-08-20'}),sh('early',{date:'2026-09-30'})],T);
  assert.equal(far.rows[0].ym,'2026-09');assert.equal(far.rows[far.rows.length-1].ym,'2027-08');assert.equal(far.n,2);
});


const MOODLE=`נובמבר 2026דצמבר   ◀︎
אירוע אחד, 1/11/20261
  [יש להגיש את 'תרגיל 1 - מאזן'](https://mama.mta.ac.il/mod/assign/view.php?id=31872)
אין אירועים, 3/11/20263
3 אירועים, 9/11/20269
  [יש להגיש את 'הגשת תעודת סיום קורס אקסל למתחילים קמפוס IL - הגשת חובה'](https://mama.mta.ac.il/mod/assign/view.php?id=28781)
  [יש להגיש את 'הגשת 2 קובצי תרגול'](https://mama.mta.ac.il/mod/assign/view.php?id=29563)
  [יש להגיש את 'הגשת תרגיל 1'](https://mama.mta.ac.il/mod/assign/view.php?id=33609)
אירוע אחד, 12/11/202612
  [יש להגיש את 'מטלה 3- המשך עקומת התמורה'](https://mama.mta.ac.il/mod/assign/view.php?id=34072)
אירוע אחד, 19/11/202619
  יש להגיש את 'מטלה א''`;
test('parseMoodle: dates glued to a day number, several events a day, links or plain text',()=>{
  const L=core.parseMoodle(MOODLE);
  assert.deepEqual(L.map(x=>x.date+' '+x.title),[
    '2026-11-01 תרגיל 1 - מאזן',
    '2026-11-09 הגשת תעודת סיום קורס אקסל למתחילים קמפוס IL - הגשת חובה',
    '2026-11-09 הגשת 2 קובצי תרגול',
    '2026-11-09 הגשת תרגיל 1',
    '2026-11-12 מטלה 3- המשך עקומת התמורה',
    "2026-11-19 מטלה א'"]);                                  // "20261" -> 2026; a title that ends in an apostrophe survives
  assert.deepEqual(core.parseMoodle(''),[]);assert.deepEqual(core.parseMoodle(undefined),[]);
  assert.deepEqual(core.parseMoodle("יש להגיש את 'x'"),[]);                  // no date line yet: nothing to attach it to
  assert.deepEqual(core.parseMoodle("אירוע אחד, 31/02/2026\nיש להגיש את 'x'"),[]); // an impossible date
  assert.equal(core.parseMoodle("1/12/2026\nיש להגיש את 'x'\nיש להגיש את 'x'").length,1); // the same line twice on a day is one deadline
  assert.deepEqual(core.parseMoodle("2/12/2026 יש להגיש את 'y'"),[{date:'2026-12-02',title:'y'}]); // date and title on one line
});
test('guessCourse: from the title, empty when unknown',()=>{
  const g=core.guessCourse;
  assert.equal(g('תרגיל 1 - מאזן'),'acc');assert.equal(g('תרגיל 4 - פקודות יומן'),'acc');
  assert.equal(g('מטלה 3- המשך עקומת התמורה'),'micro');assert.equal(g('מטלה 4- גורמי ייצור משלימים'),'micro');
  assert.equal(g('הגשת תעודת סיום קורס אקסל למתחילים'),'data');assert.equal(g('הגשה מיון, סינון, תרשימים'),'data');
  assert.equal(g('הגשת קובץ אתגר סדנת כלי עיבוד וניתוח נתונים'),'data');assert.equal(g('הגשת קובץ אתגר סדנת אקסל מתקדמים'),'data');
  assert.equal(g('מטלה 1'),'');assert.equal(g(''),'');assert.equal(g(undefined),'');
});
test('deadline status: two states, done is the only stored flag',()=>{
  const d=core.dueSt;
  assert.equal(d({}),'todo');assert.equal(d({done:true}),'done');assert.equal(d({status:'doing'}),'todo');assert.equal(d({status:'done'}),'todo');assert.equal(d(undefined),'todo');
  assert.deepEqual(Object.keys(core.STAT),['todo','done']);
  const f={kind:'due',title:'מטלה',day:4,start:'23:59',week:'A',note:'',updated:1};
  assert.deepEqual(core.toDoc({...f,status:'done'},'2026-10-25'),{kind:'due',title:'מטלה',note:'',updated:1,date:'2026-10-29',start:'23:59',done:true});
  assert.deepEqual(core.toDoc({...f,status:'todo'},'2026-10-25'),{kind:'due',title:'מטלה',note:'',updated:1,date:'2026-10-29',start:'23:59',done:false});
  assert.equal(core.toDoc({...f,status:'todo',done:true},'2026-10-25').done,false);   // the dialog's status wins over a carried done flag
  assert.equal(core.toDoc({...f,status:'zzz',done:true},'2026-10-25').done,true);     // an unknown status falls back to the done flag
  assert.ok(!('status' in core.toDoc({...f,status:'done'},'2026-10-25')));
  const dl={kind:'due',date:'2026-11-10'};
  assert.equal(core.dueLate(dl,'2026-11-11'),true);assert.equal(core.dueLate(dl,'2026-11-10'),false);
  assert.equal(core.dueLate({...dl,done:true},'2026-11-11'),false);
  assert.equal(core.dueLate({kind:'open',date:'2026-11-10'},'2026-11-11'),false);
  assert.equal(core.dayLines('2026-11-10',[{id:'a',kind:'due',date:'2026-11-10',title:'x',done:true}]).find(l=>l.id==='a').st,'done');
});
test('submitted: the record under what is coming, newest first',()=>{
  const items=[{id:'a',kind:'due',date:'2026-11-01',title:'ישנה',done:true},{id:'b',kind:'due',date:'2026-11-12',title:'חדשה',done:true,course:'micro'},
    {id:'c',kind:'due',date:'2026-11-05',title:'פתוחה'},{id:'d',kind:'open',date:'2026-11-06',done:true},{id:'e',kind:'due',date:'bad',done:true}];
  const S=core.submitted(items);
  assert.deepEqual(S.map(x=>x.id),['b','a']);assert.equal(S[0].title,'מיקרו · חדשה');assert.equal(S[0].course,'micro');assert.equal(S[0].st,'done');
  assert.deepEqual(core.submitted([]),[]);
});
test('upcoming: late deadlines first (all of them), then the next n',()=>{
  const items=[
    {id:'l1',kind:'due',date:'2026-11-12',title:'ישנה'},{id:'l2',kind:'due',date:'2026-11-01',title:'ישנה מאוד'},
    {id:'ok',kind:'due',date:'2026-11-05',title:'הוגשה',done:true},{id:'f1',kind:'due',date:'2026-11-15',title:'קרובה'},{id:'f2',kind:'due',date:'2026-11-16',title:'אחריה'}];
  const L=core.upcoming('2026-11-14',items,1);
  assert.deepEqual(L.map(x=>x.id||x.key),['l2','l1','f1']);                    // late oldest first, then n=1 upcoming (the exams are in 2027)
  assert.deepEqual(L.map(x=>x.daysLeft),[-13,-2,1]);assert.deepEqual(L.map(x=>!!x.late),[true,true,false]);
  assert.equal(L[0].st,'todo');assert.equal(core.upcoming('2026-11-14',[{id:'z',kind:'due',date:'2026-11-01',done:true}],6).some(x=>x.id==='z'),false);
});
test('parseMoodle: a date inside a title or a link URL does not move the day block; CRLF',()=>{
  const t=`אירוע אחד, 15/11/2026\r\n  [יש להגיש את 'דוח עד 1/12/2026'](https://x/3/4/2026/y)\r\nאירוע אחד, 16/11/2026\r\n  [יש להגיש את 'ב'](https://x)`;
  assert.deepEqual(core.parseMoodle(t),[{date:'2026-11-15',title:'דוח עד 1/12/2026'},{date:'2026-11-16',title:'ב'}]);
  assert.equal(core.parseMoodle("1/12/2026\n"+Array.from({length:3000},(_,i)=>"יש להגיש את 'a"+i+"'").join('\n')).length,3000); // many rows: no quadratic dedupe
});
test('ghWhy + ghMsg: which part of the key to fix',()=>{
  const w=core.ghWhy;
  assert.equal(w('read',401),'token');assert.equal(w('repo',401),'token');assert.equal(w('write',401),'token');
  assert.equal(w('repo',404),'repo');assert.equal(w('repo',403),'repo');            // the private repo is not visible to the key
  assert.equal(w('read',403),'perm');                                              // the repo is visible but Contents is not granted
  assert.equal(w('write',403),'write');assert.equal(w('write',404),'write');        // Contents read-only
  assert.equal(w('read',403,true),'rate');assert.equal(w('write',429,true),'rate');
  assert.equal(w('read',500),'');assert.equal(w('write',409),'');
  for(const k of ['token','repo','perm','write'])assert.match(core.ghMsg(k,'o','r',403),/\(קוד 403\)$/);
  assert.match(core.ghMsg('repo','pavelkovrov-eng','weekplan-data'),/pavelkovrov-eng\/weekplan-data/);
  assert.match(core.ghMsg('perm','o','r'),/Read and write/);assert.match(core.ghMsg('write','o','r'),/Read-only/);
  assert.equal(core.ghMsg('',  'o','r'),'');
  assert.match(core.ghMsg('public','pavelkovrov-eng','weekplan'),/ציבורי.*weekplan-data/);assert.ok(core.GH_AUTH.includes('public'));
});

test('Supabase helpers: OAuth hash, JWT expiry, rows <-> items, failure reasons',()=>{
  assert.deepEqual(core.sbParseHash('#access_token=a.b.c&refresh_token=r1&expires_in=3600&token_type=bearer'),{access:'a.b.c',refresh:'r1'});
  assert.equal(core.sbParseHash('#error=access_denied&error_description=x'),null);assert.equal(core.sbParseHash(''),null);assert.equal(core.sbParseHash(undefined),null);
  assert.equal(core.sbParseHash('#access_token=a'),null);                                   // both tokens or nothing
  const b64u=o=>Buffer.from(JSON.stringify(o)).toString('base64').replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  const jwt=exp=>'h.'+b64u({exp,email:'d@ex.com'})+'.sig',now=1_800_000_000_000;
  assert.equal(core.sbPayload(jwt(1))?.email,'d@ex.com');assert.equal(core.sbPayload('garbage'),null);assert.equal(core.sbPayload(undefined),null);
  assert.equal(core.sbExpired(jwt(now/1000+3600),now),false);assert.equal(core.sbExpired(jwt(now/1000+30),now),true);   // inside the 60 s skew
  assert.equal(core.sbExpired(jwt(now/1000-5),now),true);assert.equal(core.sbExpired('garbage',now),true);
  const items=[{id:'a1',kind:'due',title:'x',date:'2026-11-20',done:false},{id:'b2',kind:'open',day:4}];
  const rows=core.sbRows(items);
  assert.deepEqual(rows,[{id:'a1',doc:{kind:'due',title:'x',date:'2026-11-20',done:false}},{id:'b2',doc:{kind:'open',day:4}}]);
  assert.deepEqual(core.sbItems(rows),items);
  assert.deepEqual(core.sbItems([{id:'z'},{id:3,doc:{}},{id:'q',doc:[1]},null,{id:'ok',doc:{kind:'due'}}]),[{kind:'due',id:'ok'}]);
  assert.deepEqual(core.sbItems(null),[]);
  assert.equal(core.sbWhy(401,''),'auth');assert.equal(core.sbWhy(404,'PGRST205'),'table');assert.equal(core.sbWhy(403,'42501'),'grant');assert.equal(core.sbWhy(500,''),'');
  assert.match(core.sbMsg('table'),/SQL/);assert.equal(core.sbMsg(''),'');
});

test('tracks: the profile picks the timetable, track ב\' is the default',()=>{
  assert.deepEqual(Object.keys(core.TRACKS),['a','b']);
  const tue=(items)=>Math.min(...core.evsForWeek('2026-10-18',items).filter(e=>e.src==='base'&&e.d===2).map(e=>e.s));
  assert.equal(tue([]),10*60+15);                                                        // no profile: track ב'
  assert.equal(tue([{id:'p',kind:'profile',track:'a',updated:1}]),9*60+30);              // track א' starts Tuesday at 09:30
  assert.equal(tue([{id:'p',kind:'profile',track:'b',updated:1}]),10*60+15);
  assert.equal(tue([{id:'p',kind:'profile',track:'zzz',updated:1}]),10*60+15);           // unknown track -> default
  assert.equal(core.trackOf([{id:'p1',kind:'profile',track:'a',updated:1},{id:'p2',kind:'profile',track:'b',updated:2}]),'b'); // the newest profile wins
  assert.equal(core.profileOf([]),null);
  for(const t of ['a','b']){const e=core.evsForWeek('2026-10-18',[{id:'p',kind:'profile',track:t,updated:1}]);
    assert.equal(e.filter(x=>x.src==='base').length,11);assert.ok(!e.some(x=>x.src==='user'));}  // a profile doc is never drawn; both tracks have 11 classes a week (OB is self-paced)
  assert.equal(core.TRACKS.b.base,core.BASE);                                              // BASE (indices in cancel docs) is track ב'
  for(const t of ['a','b'])core.TRACKS[t].base.forEach(b=>assert.ok(core.COURSE[b.t],'no COURSE entry for '+b.t));
  assert.equal(core.shiftMonths([{id:'p',kind:'profile',track:'a',updated:1}]).n,0);
});
test('onboardDocs: answers -> profile + a personal English class',()=>{
  const d=core.onboardDocs({track:'a',name:'  נבו  ',works:false,eng:{d:3,s:'16:00',e:'19:30',level:"מתקדמים א'"}},5);
  assert.deepEqual(d.profile,{kind:'profile',track:'a',works:false,name:'נבו',updated:5});
  assert.deepEqual(d.items,[{kind:'other',title:"אנגלית מתקדמים א'",day:3,start:'16:00',end:'19:30',week:'both',note:'',updated:5,skip:[],from:'1969-12-28'}]); // from = the week of `now` (5 ms after the epoch)
  const e=core.onboardDocs({},7);
  assert.deepEqual(e.profile,{kind:'profile',track:'b',works:true,updated:7});assert.deepEqual(e.items,[]);            // empty answers: safe defaults
  assert.deepEqual(core.onboardDocs(undefined,1).items,[]);
  assert.equal(core.onboardDocs({track:'x'},1).profile.track,'b');
  for(const bad of [{d:9,s:'16:00',e:'19:30'},{d:3,s:'16:00',e:'16:00'},{d:3,s:'',e:'19:30'},{d:'3',s:'16:00',e:'19:30'},null])
    assert.deepEqual(core.onboardDocs({eng:bad},1).items,[],JSON.stringify(bad));
  assert.equal(core.onboardDocs({eng:{d:1,s:'10:00',e:'11:00'}},1).items[0].title,'אנגלית');                              // no level
  assert.equal(core.onboardDocs({name:'x'.repeat(50)},1).profile.name.length,30);
  assert.ok(!('name' in core.onboardDocs({name:'   '},1).profile));
});

test('cancel docs belong to a track: changing the track does not re-point them',()=>{
  const c={id:'c',kind:'cancel',date:'2026-11-01',base:0,updated:1};                    // legacy doc without a track = track ב'
  const b=core.evsForWeek('2026-11-01',[c]).find(e=>e.src==='base'&&e.i===0);
  assert.equal(b.cancelled,true);assert.equal(b.title,'הסתברות וסטטיסטיקה');            // track ב' index 0
  const a=core.evsForWeek('2026-11-01',[c,{id:'p',kind:'profile',track:'a',updated:1}]).find(e=>e.src==='base'&&e.i===0);
  assert.ok(!a.cancelled);assert.equal(a.title,"מתמטיקה א'");                           // on track א' the legacy cancel does not hit its index 0
  const ca={...c,id:'c2',track:'a'};
  assert.equal(core.evsForWeek('2026-11-01',[ca,{id:'p',kind:'profile',track:'a',updated:1}]).find(e=>e.src==='base'&&e.i===0).cancelled,true);
  assert.ok(!core.evsForWeek('2026-11-01',[ca]).find(e=>e.src==='base'&&e.i===0).cancelled); // and track ב' ignores a track-א' cancel
});

test('recentTimes: the most used start-end pairs of a kind',()=>{
  const it=(id,kind,start,end,updated)=>({id,kind,start,end,updated});
  const L=[it('1','open','08:00','14:00',1),it('2','open','16:00','22:00',2),it('3','open','16:00','22:00',3),it('4','open','12:00','18:00',9),it('5','close','16:00','23:00',5),{id:'6',kind:'open',start:'x',end:'y'},{id:'7',kind:'due',date:'2026-11-20',start:'23:59'}];
  assert.deepEqual(core.recentTimes(L,'open').map(x=>x.s+'-'+x.e),['16:00-22:00','12:00-18:00','08:00-14:00']); // count first, then the newer
  assert.equal(core.recentTimes(L,'open',1).length,1);
  assert.deepEqual(core.recentTimes(L,'study'),[]);
});

test('tasks (dateless to-dos)',()=>{
  const T=(id,o)=>({id,kind:'task',title:id,done:false,updated:1,...o});
  const items=[T('a',{updated:1}),T('b',{updated:5,course:'micro'}),T('c',{done:true,updated:3}),T('d',{course:'zzz',updated:2}),
    {id:'u',kind:'due',title:'x',date:'2026-11-20',done:false}];
  assert.deepEqual(core.tasksOf(items,false).map(x=>x.id),['b','d','a']); // open, newest first, dues ignored
  assert.deepEqual(core.tasksOf(items,true).map(x=>x.id),['c']);
  assert.equal(core.tasksOf(items,false)[0].course,'micro');assert.equal(core.tasksOf(items,false)[1].course,undefined);
  const d=core.toDoc({kind:'task',title:'t',note:'',updated:9,date:'2026-11-20',day:2,start:'10:00',end:'12:00',status:'done',course:'micro'},'2026-11-15');
  assert.deepEqual(d,{kind:'task',title:'t',note:'',updated:9,done:true,course:'micro'}); // no date, no times
  assert.equal(core.toDoc({kind:'task',title:'t',status:'todo'},'2026-11-15').done,false);
  for(const sun of ['2026-11-15','2026-11-22'])assert.equal(core.evsForWeek(sun,items).filter(e=>e.src==='user').length,0); // never drawn
  assert.equal(core.semEvents(items).length,core.semEvents(items.filter(x=>x.kind!=='task')).length);
  assert.equal(core.shiftMonths(items).n,0);
  assert.deepEqual(core.upcoming('2026-11-16',items,20),core.upcoming('2026-11-16',items.filter(x=>x.kind!=='task'),20)); // what's coming ignores tasks
});

test('duesOfCourse (open deadlines in the class window)',()=>{
  const D=(id,date,o)=>({id,kind:'due',title:id,date,start:'23:59',done:false,course:'micro',...o});
  const items=[D('b','2026-11-25'),D('a','2026-11-10'),D('x','2026-11-20',{course:'stat'}),D('d','2026-11-18',{done:true}),D('n','2026-11-30',{course:undefined}),{id:'t',kind:'task',title:'t',course:'micro'}];
  const L=core.duesOfCourse(items,'micro','2026-11-16');
  assert.deepEqual(L.map(x=>x.id),['a','b']); // other course, submitted, no course and tasks left out; oldest first
  assert.deepEqual([L[0].late,L[0].daysLeft,L[1].late,L[1].daysLeft],[1,-6,0,9]);
  assert.deepEqual(core.duesOfCourse(items,'nope','2026-11-16'),[]);assert.deepEqual(core.duesOfCourse(items,undefined,'2026-11-16'),[]);
});

test('home lists: all deadlines, all exams',()=>{
  const items=[{id:'l',kind:'due',title:'l',date:'2026-11-10',done:false},{id:'f',kind:'due',title:'f',date:'2027-02-20',done:false},{id:'d',kind:'due',title:'d',date:'2026-11-20',done:true},{id:'t',kind:'task',title:'t'}];
  const D=core.duesAll('2026-11-16',items);
  assert.deepEqual(D.map(x=>x.id),['l','f']);assert.ok(D[0].late);assert.ok(D.every(x=>!x.exam)); // no cap, no exams, no tasks
  const X=core.examsAll('2027-02-01');
  assert.equal(X.length,core.EXAMS.length);
  const fi=X.findIndex(x=>x.past);assert.ok(fi>0&&X.slice(fi).every(x=>x.past)&&X.slice(0,fi).every(x=>!x.past)); // coming first, then the past ones
  assert.ok(X.slice(0,fi).every((x,i,a)=>!i||a[i-1].date<=x.date));
  assert.equal(core.examsAll('2026-11-16').filter(x=>x.past).length,0);
});

test('greet and nowNext (home)',()=>{
  assert.deepEqual([299,300,719,720,899,900,1079,1080,1319,1320,0].map(core.greet),['לילה טוב','בוקר טוב','בוקר טוב','צהריים טובים','צהריים טובים','אחר צהריים טובים','אחר צהריים טובים','ערב טוב','ערב טוב','לילה טוב','לילה טוב']);
  const M=t=>core.toMin(t);
  // Monday 16.11.26, track ב': prob 08:30-10:00, micro 10:30-12:00, math 14:00-15:30
  let r=core.nowNext('2026-11-16',M('10:45'),[]);
  assert.equal(r.now.title,'מבוא למיקרו');assert.equal(r.now.minsLeft,75);
  assert.equal(r.next.title,"מתמטיקה א'");assert.equal(r.next.daysAhead,0);assert.equal(r.next.minsTo,195);
  r=core.nowNext('2026-11-16',M('10:15'),[]);assert.equal(r.now,null);assert.equal(r.next.title,'מבוא למיקרו');assert.equal(r.next.minsTo,15);
  r=core.nowNext('2026-11-16',M('20:00'),[]);assert.equal(r.now,null);assert.equal(r.next.date,'2026-11-17');assert.equal(r.next.daysAhead,1);assert.equal(r.next.minsTo,undefined);
  r=core.nowNext('2026-11-19',M('12:00'),[]);assert.equal(r.next.date,'2026-11-22'); // Thursday is free: next is Sunday
  const i=core.BASE.findIndex(b=>b.d===1&&b.t==='מבוא למיקרו');
  r=core.nowNext('2026-11-16',M('10:45'),[{id:'c',kind:'cancel',date:'2026-11-16',base:i}]);assert.equal(r.now,null); // a cancelled class is not "now"
  r=core.nowNext('2027-02-01',M('08:00'),[]);assert.equal(r.next.src,'exam');
  assert.deepEqual(core.nowNext('2027-07-20',600,[]),{now:null,next:null}); // after the last semester
  r=core.nowNext('2027-02-10',M('12:00'),[]);assert.equal(r.next.src,'exam'); // the break between semesters: the next exam
  r=core.nowNext('2027-03-17',M('20:00'),[]);assert.equal(r.next.date,'2027-03-18');assert.equal(r.next.title,'מבוא למקרו'); // semester ב': Wednesday evening, next is Thursday 10:15 (no Python tutorial that week)
});
test('Moodle: paste reads quiz close lines',()=>{
  const r=core.parseMoodle("3 אירועים, 23/11/202623\n  תאריך הגשה בוחן תרגיל 2\n  יש להגיש את 'מטלה 2'\nאירוע אחד, 17/11/202617\n  נפתח ב בוחן תרגיל 2");
  assert.deepEqual(r,[{date:'2026-11-23',title:'בוחן תרגיל 2'},{date:'2026-11-23',title:'מטלה 2'}]);
});
test('Moodle: parseIcs and moodleTitle',()=>{
  const ics=['BEGIN:VCALENDAR','BEGIN:VEVENT','UID:11@mama.mta.ac.il','SUMMARY:יש להגיש את \'מטלה 4- המשך גורמי ייצור משלימים\\, שיפור טכנולו',' גי\'','CATEGORIES:מבוא למיקרו כלכלה','DTSTART:20261119T215900Z','END:VEVENT',
    'BEGIN:VEVENT','UID:12@mama.mta.ac.il','SUMMARY:נפתח ב בוחן תרגיל 2','DTSTART:20261117T080000Z','END:VEVENT',
    'BEGIN:VEVENT','UID:13@x','SUMMARY:Quiz 3 closes','DTSTART;TZID=Asia/Jerusalem:20261201T120000','END:VEVENT',
    'BEGIN:VEVENT','UID:14@x','SUMMARY:תאריך הגשה בוחן תרגיל 2','DTSTART;VALUE=DATE:20261123','END:VEVENT','END:VCALENDAR'].join('\r\n');
  const e=core.parseIcs(ics);
  assert.equal(e.length,4);
  assert.deepEqual(e[0],{uid:'11@mama.mta.ac.il',summary:"יש להגיש את 'מטלה 4- המשך גורמי ייצור משלימים, שיפור טכנולוגי'",cat:'מבוא למיקרו כלכלה',date:'2026-11-19',time:'23:59'}); // 21:59 UTC = 23:59 Israel (winter)
  assert.equal(e[2].time,'12:00');assert.equal(e[3].date,'2026-11-23');assert.equal(e[3].time,'23:59');
  assert.equal(core.moodleTitle(e[0].summary),'מטלה 4- המשך גורמי ייצור משלימים, שיפור טכנולוגי');
  assert.equal(core.moodleTitle(e[1].summary),'');assert.equal(core.moodleTitle('Quiz 3 closes'),'Quiz 3');assert.equal(core.moodleTitle(e[3].summary),'בוחן תרגיל 2');
});
test('Moodle: moodleMerge adds, moves, tags, never re-adds',()=>{
  const ev=(uid,summary,date,time='23:59',cat='')=>({uid,summary,date,time,cat});
  const evs=[ev('a',"יש להגיש את 'מטלה 2'",'2026-11-23'),ev('b',"יש להגיש את 'תרגיל 5'",'2026-11-25','23:59','מבוא למיקרו כלכלה'),ev('c','נפתח ב בוחן','2026-11-20'),ev('d',"יש להגיש את 'ישן'",'2026-11-01'),ev('e',"יש להגיש את 'מחוקה'",'2026-11-26'),ev('f',"יש להגיש את 'זזה'",'2026-11-28','12:00')];
  const items=[{id:'1',kind:'due',title:'מטלה 2',date:'2026-11-23',start:'23:59',done:false},{id:'2',kind:'due',title:'זזה',date:'2026-11-27',start:'23:59',done:false,mid:'f',mat:'2026-11-27 23:59'},{id:'3',kind:'moodle',seen:['e','f']}];
  const r=core.moodleMerge(evs,items,'2026-11-18');
  assert.deepEqual(r.tag,[{id:'1',mid:'a',mat:'2026-11-23 23:59'}]);
  assert.deepEqual(r.add.map(x=>[x.title,x.mid,x.course,x.id,x.mat]),[['תרגיל 5','b','micro','mdb','2026-11-25 23:59']]); // the id comes from the uid: two devices write one row
  assert.deepEqual(r.move,[{id:'2',date:'2026-11-28',start:'12:00',mat:'2026-11-28 12:00'}]); // Moodle moved it
  const own=core.moodleMerge(evs,[{...items[1],date:'2026-12-03',mat:'2026-11-28 12:00'},items[2]],'2026-11-18');assert.deepEqual([own.move,own.mark],[[],[]]); // the user moved it (an extension): Moodle did not change, so it stays
  const old=core.moodleMerge(evs,[{...items[1],mat:undefined},items[2]],'2026-11-18');assert.deepEqual([old.move,old.mark],[[],[{id:'2',mat:'2026-11-28 12:00'}]]); // synced before mat existed: only remembered
  assert.deepEqual(r.seen.sort(),['a','b','e','f']);
  const done=core.moodleMerge(evs,[{...items[1],done:true},items[2]],'2026-11-18');assert.deepEqual(done.move,[]);assert.equal(done.mark.length,1); // a submitted one is not moved, only remembered
  const again=core.moodleMerge(evs,[...items,{id:'4',kind:'due',title:'תרגיל 5',date:'2026-11-25',start:'23:59',mid:'b'},{id:'3',kind:'moodle',seen:['a','b','e','f']}].filter((x,i,A)=>x.kind!=='moodle'||x.seen.length===4),'2026-11-18');
  assert.deepEqual(again.add,[]);assert.equal(again.seen,null);
  const td=core.toDoc({kind:'due',title:'x',note:'',updated:1,date:'2026-11-23',start:'23:59',status:'todo',mid:'b',mat:'2026-11-23 23:59'},'2026-11-22');assert.equal(td.mid,'b');assert.equal(td.mat,'2026-11-23 23:59');
  assert.equal(core.evsForWeek('2026-11-22',[{kind:'moodle',seen:[]}]).filter(e=>e.src==='user').length,0);
});
test('Moodle: real export shape (tab folds, blank fold lines, course code in CATEGORIES)',()=>{
  const ics="BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:2185@mama.mta.ac.il\nSUMMARY:יש להגיש את 'הגשת תעודת סיום קורס אקסל למתחילים קמפוס IL - הגשת חוב\n\tה'\n\t\nDESCRIPTION:x\n\t y\nDTSTART:20261209T215500Z\nCATEGORIES:כלי ניתוח נתונים וAI - 21116500-20271 - מאוחד\nEND:VEVENT\nBEGIN:VEVENT\nUID:3995@mama.mta.ac.il\nSUMMARY:יש להגיש את 'תרגיל 4 - פקודות יומן'\nDTSTART:20261215T100000Z\nCATEGORIES:חשבונאות א' - 21115803-20271\nEND:VEVENT\nBEGIN:VEVENT\nUID:3984@mama.mta.ac.il\nSUMMARY:ההרשמה מתחילה: פגישות אישיות\nDTSTART:20261207T220000Z\nCATEGORIES:מיומנויות למידה - פגישות אישיות - 81238901-20271\nEND:VEVENT\nEND:VCALENDAR\n";
  const r=core.moodleMerge(core.parseIcs(ics),[],'2026-11-18');
  assert.deepEqual(r.add.map(x=>[x.title,x.date,x.start,x.course]),[['הגשת תעודת סיום קורס אקסל למתחילים קמפוס IL - הגשת חובה','2026-12-09','23:55','data'],['תרגיל 4 - פקודות יומן','2026-12-15','12:00','acc']]);
});
test('semesters: terms, semester B timetable, holidays, biweekly tutorial, weekly items from',()=>{
  assert.equal(core.termOf('2026-11-19').id,'A');assert.equal(core.termOf('2027-01-17').id,'A');assert.equal(core.termOf('2027-02-01'),null);assert.equal(core.termOf('2027-03-01').id,'B');assert.equal(core.termOf('2027-08-01'),null);
  const B=(sun,it=[])=>core.evsForWeek(sun,it).filter(e=>e.src==='base');
  const w1=B('2027-02-21');assert.equal(w1.length,12); // first week of semester ב' (track ב'), Python tutorial on 25.02
  assert.ok(w1.every(e=>e.key.startsWith('c')&&core.COURSE[e.title]));
  assert.ok(w1.some(e=>e.date==='2027-02-25'&&e.title==='פייתון לכלכלנים'&&e.kind==='tut'));
  assert.ok(!B('2027-02-28').some(e=>e.title==='פייתון לכלכלנים'&&e.kind==='tut')); // every two weeks
  assert.ok(B('2027-03-07').some(e=>e.title==='פייתון לכלכלנים'&&e.kind==='tut'));
  assert.ok(B('2027-02-21').some(e=>e.date==='2027-02-24'&&e.title==='פייתון לכלכלנים'&&e.kind==='lec')); // track ב': the lecture is on Wednesday
  assert.ok(B('2027-02-21',[{id:'p',kind:'profile',track:'a',updated:1}]).some(e=>e.date==='2027-02-23'&&e.title==='פייתון לכלכלנים')); // track א' keeps Tuesday
  const pes=B('2027-04-18');assert.ok(pes.every(e=>e.date==='2027-04-18'));assert.ok(pes.some(e=>e.title==='מבוא לארגון וניהול')); // 18.04 runs Tuesday, 19–24.04 off
  assert.equal(B('2027-04-25').length,0);
  assert.equal(B('2027-01-24').length,0);assert.equal(B('2027-08-01').length,0); // the break and the summer: a plain calendar
  // weekly items: a new one shows from its first week, an old one (no from) from 18.10.26
  const wk=f=>core.evsForWeek('2026-11-15',[{id:'w',kind:'open',day:1,start:'08:00',end:'16:00',week:'both',...f}]).filter(e=>e.src==='user').length;
  assert.equal(wk({}),1);assert.equal(wk({from:'2026-11-22'}),0);assert.equal(wk({from:'2026-11-16'}),1);
  assert.equal(core.toDoc({kind:'open',title:'',note:'',updated:1,day:1,start:'08:00',end:'16:00',week:'both'},'2026-11-22').from,'2026-11-23');
  assert.equal(core.toDoc({kind:'open',title:'',note:'',updated:1,day:1,start:'08:00',end:'16:00',week:'both',from:'2026-10-18'},'2026-11-22').from,'2026-10-18');
  // export per semester: semester ב' has only its own classes
  const sb=core.semEvents([],core.TERMS[1]);assert.ok(sb.length>100);assert.ok(sb.every(x=>x.date>='2027-02-21'&&x.date<='2027-07-16'));assert.ok(!sb.some(x=>x.summary.startsWith('מבוא למיקרו')));
  assert.ok(core.buildIcs([],'20261119T000000Z',core.TERMS[1]).includes("X-WR-CALNAME:סמסטר ב' תשפ\"ז"));
  assert.equal(core.termLine('2026-11-19'),"סמסטר א' תשפ\"ז · "+core.ltr('18.10.26–15.01.27'));assert.ok(core.termLine('2027-01-17').startsWith("סמסטר א'")); // the make-up day is a class dayassert.equal(core.termLine('2027-02-01'),"תקופת מבחנים · סמסטר א' תשפ\"ז");assert.equal(core.termLine('2027-08-01'),'חופשה · 2027');
  assert.equal(core.guessCourse('מטלה 2 במאקרו'),'macro');assert.equal(core.guessCourse('תרגיל הסקה סטטיסטית'),'infer');assert.equal(core.guessCourse('מטלה במיקרו'),'micro');
});
test('stage 1 fixes (2026-11-21): weekly from is a week, export windows, exams by semester, clash text isolated',()=>{
  const ev=f=>core.evsForWeek('2026-11-22',[{id:'w',kind:'open',start:'08:00',end:'16:00',week:'both',...f}]).filter(e=>e.src==='user').length;
  assert.equal(ev({day:1,from:'2026-11-25'}),1); // created on Wednesday 25.11, moved to Monday: still shows in its first week
  assert.equal(ev({day:1,from:'2026-11-30'}),0);
  const A=core.semEvents([],core.TERMS[0]),B=core.semEvents([],core.TERMS[1]);
  assert.ok(!B.some(x=>x.summary.startsWith('מבחן:')),'no semester א exams in semester ב'); assert.ok(A.some(x=>x.date==='2027-03-08'&&x.summary.startsWith('מבחן:')));
  const it=[{id:'s',kind:'open',day:0,start:'08:00',end:'09:00',week:'both'},{id:'d',kind:'due',date:'2027-03-01',start:'23:59',title:'x'}];
  const a=core.semEvents(it,core.TERMS[0]).filter(x=>x.uid.startsWith('u')),b=core.semEvents(it,core.TERMS[1]).filter(x=>x.uid.startsWith('u'));
  assert.ok(a.every(x=>x.date<'2027-02-21'));assert.ok(b.every(x=>x.date>='2027-02-21'));assert.ok(b.some(x=>x.uid==='ud-2027-03-01')); // own items and deadlines never in both
  const an=core.analyze(core.evsForWeek('2026-11-15',[{id:'c',kind:'open',date:'2026-11-16',start:'10:00',end:'11:00'}]));
  assert.ok(an.bad[0].includes(core.ltr('10:00–11:00')));
});

test('restorePlan: backup file (#setBackup / store format) against the app items',()=>{
  const items=[{id:'a',kind:'open',day:1,start:'08:00'},{id:'b',kind:'due',title:'x',date:'2026-11-01'},{id:'z',kind:'study'}];
  const file={v:1,items:{a:{kind:'open',start:'08:00',day:1},b:{kind:'due',title:'y',date:'2026-11-01'},c:{id:'zzz',kind:'task',title:'t'},d:{kind:'nope'},e:'x'}};
  const p=core.restorePlan(JSON.parse(JSON.stringify(file)),items);
  assert.equal(p.ok,true);assert.deepEqual([p.add,p.replace,p.same,p.bad],[1,1,1,2]);
  assert.deepEqual(p.ops,[{id:'b',doc:{kind:'due',title:'y',date:'2026-11-01'}},{id:'c',doc:{kind:'task',title:'t'}}]); // id field stripped, z (only in app) untouched
  const own=core.restorePlan(core.itemsToStore(items),items);assert.deepEqual([own.add,own.replace,own.same,own.ops.length],[0,0,3,0]);
  for(const bad of [null,undefined,'x',[],{},{v:2,items:{}},{items:{}}]){const r=core.restorePlan(bad,items);assert.equal(r.ok,false);assert.deepEqual(r.ops,[])}
});

test('a weekly item with an end date (until)',()=>{
  const f={kind:'other',title:'x',day:3,start:'16:00',end:'19:30',week:'both',note:'',updated:1};
  assert.ok(!('until' in core.toDoc({...f,until:''},'2026-12-13')));
  const d={...core.toDoc({...f,until:'2027-01-15'},'2026-12-13'),id:'a'};   // a Friday: the last Wednesday before it
  assert.equal(d.until,'2027-01-13');
  const n=(doc,w)=>core.evsForWeek(w,[doc]).filter(e=>e.src==='user').map(e=>e.date).join();
  assert.equal(n(d,'2027-01-10'),'2027-01-13');assert.equal(n(d,'2027-01-17'),'');
  assert.equal(n({...d,day:5},'2027-01-10'),'2027-01-15');                    // moved to a later weekday: the last week stays
  assert.equal(n({...d,until:undefined},'2027-01-17'),'2027-01-20');          // no end: goes on
  assert.equal(core.lastOcc('2027-01-13',3),'2027-01-13');assert.equal(core.lastOcc('2027-01-12',3),'2027-01-06');
  assert.equal(core.detach(d,{...f,week:'date',date:'2026-12-24'},'2026-12-20','2026-12-23').series.until,'2027-01-13');
});
