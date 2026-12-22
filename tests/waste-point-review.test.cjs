const test=require('node:test'), a=require('node:assert/strict'), vm=require('node:vm'),fs=require('node:fs');
const code=fs.readFileSync('apps-script/WastePointReview.gs','utf8');
const id='WP-'+ 'a'.repeat(32), id2='WP-'+ 'b'.repeat(32), roleMap={inspect:['inspect@mahidol.ac.th'],unit:['unit@mahidol.ac.th'],work:['work@mahidol.ac.th']};
function fixture(){
 const operator=Array(29).fill('');Object.assign(operator,{0:id,2:'2026-12-22',3:'05:00',5:'2',8:'เจ้าหน้าที่ทดสอบ',15:'ล้างทำความสะอาดแล้ว'});
 const sheets=[sheet(7,'base',[Array(29).fill('header'),operator])];
 function sheet(n,name,rows){
   return {rows,getSheetId:()=>n,name,setFrozenRows(){},appendRow:r=>rows.push(r.slice()),getLastRow:()=>rows.length,
     getRange(start,col,height=1,width=1){return {
       getDisplayValues:()=>rows.slice(start-1,start-1+height).map(r=>r.slice(col-1,col-1+width).map(String)),
       getValues:()=>rows.slice(start-1,start-1+height).map(r=>r.slice(col-1,col-1+width)),
       setValues(values){values.forEach((v,i)=>rows[start-1+i]=v.slice());},
       createTextFinder(query){return {matchEntireCell(){return this;},findAll:()=>rows.slice(start-1,start-1+height).map((v,i)=>v[col-1]===query?{getRow:()=>start+i}:null).filter(Boolean)};}
     };}};
 }
 const book={getSheets:()=>sheets,getSheetByName:n=>sheets.find(s=>s.name===n),insertSheet:n=>{const s=sheet(8,n,[]);sheets.push(s);return s;}};
 let email, lock=false;
 const ctx=vm.createContext({WASTE_POINT:{workbookId:'test',sheetId:7,sites:{2:'จุดสอง',4:'จุดสี่'},headers:Array(29)},wastePointIdentity_:()=>email,wastePointSheetText_:s=>typeof s==='string'&&/^[=+@-]/.test(s)?"'"+s:s,
 wastePointText_:(s,m,r)=>{s=String(s||'').trim();if(s.length>m||(r&&!s))throw Error('ข้อมูลไม่ครบ');return s;},
 PropertiesService:{getScriptProperties:()=>({getProperty:()=>JSON.stringify(roleMap)})},
 SpreadsheetApp:{openById:()=>book,flush(){}},Utilities:{formatDate:(d,t,f)=> f==='yyyy-MM-dd'?'2026-12-22':'2026-12-22 09:00:00'},wastePointDate_:v=>/^20\d{2}-\d{2}-\d{2}$/.test(v),
 LockService:{getScriptLock:()=>({waitLock(){a.equal(lock,false);lock=true;},releaseLock(){lock=false;}})}});
 vm.runInContext(code,ctx);
 const as=role=>{email=role+'@mahidol.ac.th';};
 let seq=0;const op=(action,stage,extra={})=>ctx.wpReviewCommit({id,site:2,action,stage,requestId:'synthetic-unique-fixture-'+(++seq),...extra});
 return {as,op,ctx,sheets};
}
test('อีเมลเดียวสวมสองบทบาทไม่ได้',()=>{const {ctx}=fixture();a.equal(ctx.wpReviewRole_('x@mahidol.ac.th',{unit:['x@mahidol.ac.th'],work:['x@mahidol.ac.th']}),null);});
test('คนนอกและข้อมูลคนละจุดถูกปฏิเสธ โดยไม่สร้างแถว',()=>{const {as,op,ctx,sheets}=fixture();as('other');a.throws(()=>ctx.wpReviewRead(id,2),/สิทธิ์/);as('unit');a.throws(()=>op('work',0),/สิทธิ์/);a.throws(()=>op('unit',0,{id:id2}),/ไม่พบ/);a.throws(()=>op('unit',0,{site:4}),/ไม่พบ/);a.equal(sheets.length,1);});
test('ตรวจหลังล้างได้เลย แก้ไขและตรวจซ้ำในรายการเดิม ปิดเมื่อรับทราบครบทุกขั้น',()=>{
 const {as,op,ctx}=fixture();
 const check={method:'ลงพื้นที่',result:'ต้องแก้ไข',notes:'ประตูปิดไม่ได้',repair:'TEST-01',owner:'ช่างเวรทดสอบ',due:'2026-12-23'};
 as('inspect');
 a.throws(()=>op('inspect',0,{...check,owner:''}),/ข้อมูลไม่ครบ/);
 a.throws(()=>op('inspect',0,{...check,due:'2026-12-21'}),/กำหนด/);
 a.equal(op('inspect',0,check).state.stage,1);
 a.throws(()=>op('inspect',0,check),/เปลี่ยน/);
 a.throws(()=>op('inspect',1,{...check,result:'ผ่าน'}),/บันทึกการแก้ไขก่อน/);
 a.throws(()=>op('fix',1,{owner:'ช่างทดสอบ',done:'2026-12-21',notes:'ซ่อมแล้ว'}),/วันที่แก้เสร็จ/);
 const fixed=op('fix',1,{owner:'ช่างทดสอบ',done:'2026-12-22',notes:'ปรับบานประตู',evidence:'หลักฐานทดสอบ'});
 a.equal(fixed.state.stage,2);a.equal(fixed.history.at(-1).notes,'ปรับบานประตู');
 a.equal(op('inspect',2,{...check,result:'ผ่าน'}).state.stage,3);
 as('unit');op('unit',3);as('work');a.notEqual(op('work',3).state.label,'ผ่านและรับทราบครบ');
 for(const role of ['unit','work']){as(role);for(const step of [0,1,2])op(role,step);}
 const close=ctx.wpReviewRead(id,2);a.equal(close.state.label,'ผ่านและรับทราบครบ');a.equal(close.history.length,11);
 a.equal(close.history[0].owner,'ช่างเวรทดสอบ');a.equal(close.history[0].due,'2026-12-23');a.equal(close.history[1].done,'2026-12-22');
});
test('retry คำขอเดิมไม่สร้างหลักฐานซ้ำ',()=>{const {as,op,sheets}=fixture();as('unit');const req={requestId:'synthetic-idempotency-fixture-42'};op('unit',0,req);op('unit',0,req);a.equal(sheets[1].rows.length,2);a.throws(()=>op('unit',0),/รับทราบขั้นนี้แล้ว/);});
