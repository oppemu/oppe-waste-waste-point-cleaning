const test=require('node:test'), a=require('node:assert/strict'), vm=require('node:vm'),fs=require('node:fs');
const code=fs.readFileSync('apps-script/WastePointReview.gs','utf8');
const crypto=require('node:crypto');
const id='WP-'+ 'a'.repeat(32), id2='WP-'+ 'b'.repeat(32), roleMap={inspect:['inspect@mahidol.ac.th'],unit:['unit@mahidol.ac.th'],work:['work@mahidol.ac.th']};
function fixture(legacy=false,duplicate=false){
 const operator=Array(29).fill('');Object.assign(operator,{0:id,2:'2026-12-22',3:'05:00',5:'2',8:'เจ้าหน้าที่ทดสอบ',15:'ล้างทำความสะอาดแล้ว'});
 const legacyHeaders=vm.runInNewContext(code+';WP_LEGACY_HEADERS');
 const baseHeaders=legacy?Array.from(legacyHeaders):Array(29).fill('header');
 const row2=['22/12/2026 05:00','2 จุดสอง','22 ธันวาคม พ.ศ. 2569','05:00–06:00','ผู้ล้างทดสอบ','','','','','','ล้างทำความสะอาดแล้ว','',''];
 const row4=row2.slice();row4[1]='4 จุดสี่';
 const sheets=[sheet(7,'base',legacy?[baseHeaders.slice(),row2,duplicate?row2.slice():row4]:[baseHeaders.slice(),operator])];
 function sheet(n,name,rows){
   let cols=legacy?17:29;
   return {rows,getSheetId:()=>n,name,getLastRow:()=>rows.length,getLastColumn:()=>Math.max(...rows.map(r=>r.length)),
     getMaxColumns:()=>cols,insertColumnsAfter(_col,num){cols+=num;},
     getRange(start,col,height=1,width=1){return {
       getValue:()=>rows[start-1]?.[col-1]??'',
       getDisplayValues:()=>rows.slice(start-1,start-1+height).map(r=>Array.from({length:width},(_,i)=>String(r[col-1+i]??''))),
       setValues(values){values.forEach((v,i)=>v.forEach((val,j)=>{rows[start-1+i][col-1+j]=val;}));},
       createTextFinder(query){let regex=false;return {matchEntireCell(){return this;},useRegularExpression(v){regex=v;return this;},
       findAll:()=>rows.slice(start-1,start-1+height).map((v,i)=>(regex?new RegExp(query).test(v[col-1]):v[col-1]===query)?{getRow:()=>start+i}:null).filter(Boolean)};}
     };}};
 }
 const book={getSheets:()=>sheets,getSheetByName:n=>sheets.find(s=>s.name===n),insertSheet:n=>{const s=sheet(8,n,[]);sheets.push(s);return s;}};
 let email, lock=false;
 const notice={};const savedPhotos=new Map();
 const ctx=vm.createContext({WASTE_POINT:{workbookId:'test',sheetId:7,sites:{2:'จุดสอง',4:'จุดสี่'},headers:baseHeaders},wastePointIdentity_:()=>email,wastePointSheetText_:s=>typeof s==='string'&&/^[=+@-]/.test(s)?"'"+s:s,
 wastePointText_:(s,m,r)=>{s=String(s||'').trim();if(s.length>m||(r&&!s))throw Error('ข้อมูลไม่ครบ');return s;},
 PropertiesService:{getScriptProperties:()=>({getProperty:(k)=>k==='WP_REVIEW_ROLES'?JSON.stringify(roleMap):k==='WP_REVIEW_PHOTO_FOLDER_ID'?'fixture-photo':notice[k],setProperty:(k,v)=>{notice[k]=v;}})},
 DriveApp:{getFolderById:()=>({getFilesByName:name=>({hasNext:()=>savedPhotos.has(name),next:()=>savedPhotos.get(name)}),createFile:({name})=>{
 const f={getUrl:()=> 'https://drive.google.com/file/d/fixture-photo/view'};savedPhotos.set(name,f);return f;
 }})},SpreadsheetApp:{openById:()=>book,flush(){}},Utilities:{base64Decode:b=>Array.from(Buffer.from(b,'base64')),newBlob:(_bytes,_mime,name)=>({name}),DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},computeDigest:(algo,v)=>Array.from(crypto.createHash(algo).update(v).digest()),formatDate:(d,t,f)=> f==='yyyy-MM-dd'?'2026-12-22':f.includes('HH:mm')?'2026-12-22T09:00':'2026-12-22 09:00:00'},wastePointDate_:v=>/^20\d{2}-\d{2}-\d{2}$/.test(v),
 LockService:{getScriptLock:()=>({waitLock(){a.equal(lock,false);lock=true;},releaseLock(){lock=false;}})}});
 vm.runInContext(code,ctx);
 const as=role=>{email=role+'@mahidol.ac.th';};
 let seq=0;const record=legacy?ctx.wpLegacyKey_(row2):id;const op=(action,stage,extra={})=>ctx.wpReviewCommit({id:record,site:2,action,stage,requestId:'synthetic-unique-fixture-'+(++seq),checklist:Object.fromEntries(['floor','bins','overflow','sorting','water','drain','pest','equipment','access'].map(x=>[x,'ผ่าน'])),inspectionPhoto:{mimeType:'image/jpeg',base64:Buffer.from([255,216,255,0,255,217]).toString('base64')},notified:'ยังไม่ได้แจ้ง',reviewDate:'2026-12-22',reviewStart:'06:00',reviewEnd:'06:10',...extra});
 return {as,op,ctx,sheets,record,savedPhotos};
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
 const unack=ctx.wpReviewRead(id,2);a.equal(unack.state.label,'ตรวจเสร็จ · ผ่าน');
 as('unit');a.throws(()=>op('unit',0),/รอผลตรวจ/);a.throws(()=>op('unit',1),/รอผลตรวจ/);
 const u=op('unit',3);a.equal(u.state.work,false);a.equal(u.state.label,'ตรวจเสร็จ · ผ่าน');
 as('work');const close=op('work',3);a.equal(close.state.label,'ตรวจเสร็จ · ผ่าน');a.equal(close.history.length,5);
 a.equal(close.history[0].owner,'ช่างเวรทดสอบ');a.equal(close.history[0].due,'2026-12-23');a.equal(close.history[1].done,'2026-12-22');
});
test('retry คำขอเดิมไม่สร้างหลักฐานซ้ำ',()=>{const {as,op,sheets}=fixture();as('inspect');op('inspect',0,{method:'ลงพื้นที่',result:'ผ่าน'});as('unit');const req={requestId:'synthetic-idempotency-fixture-42'};op('unit',1,req);op('unit',1,req);a.equal(sheets.length,1);a.equal(sheets[0].rows.length,2);a.equal(JSON.parse(sheets[0].rows[1].at(-1)).length,2);a.throws(()=>op('unit',1),/รับทราบผลตรวจนี้แล้ว/);});

test('LEGACY: notify by Thai date and save only to the exact point row, not a new tab',()=>{
 const {as,op,ctx,sheets,record}=fixture(true);
 const rows=sheets[0].rows, fixed=rows[1].slice(), untouched=rows[2].slice();
 as('inspect');const alerts={items:ctx.wpReviewCompletedRows_(rows.slice(1),'2026-12-22',true)};
 a.equal(alerts.items.length,2);a.equal(alerts.items[1].id,record);
 a.throws(()=>op('inspect',0,{site:4,method:'ลงพื้นที่',result:'ผ่าน'}),/ไม่พบ/);
 a.equal(op('inspect',0,{method:'ลงพื้นที่',result:'ผ่าน'}).state.stage,1);
 a.deepEqual(rows[1].slice(0,13),fixed);a.deepEqual(rows[2],untouched);
 a.equal(rows.length,3);a.equal(sheets.length,1);
 a.equal(rows[1][13],'ตรวจเสร็จ · ผ่าน');
});
test('LEGACY: ambiguous duplicate never writes to either row',()=>{
 const {as,op,sheets}=fixture(true,true);as('inspect');
 a.throws(()=>op('inspect',0,{method:'ลงพื้นที่',result:'ผ่าน'}),/ซ้ำ/);
 a.equal(sheets[0].rows[1].length,13);a.equal(sheets[0].rows[2].length,13);
});

test('audit requires photo and notification details; photo is linked from the same row',()=>{
 const {as,op,sheets,savedPhotos}=fixture(true);as('inspect');
 a.throws(()=>op('inspect',0,{method:'ลงพื้นที่',result:'ผ่าน',inspectionPhoto:null}),/แนบรูป/);
 a.throws(()=>op('inspect',0,{method:'ลงพื้นที่',result:'ต้องแก้ไข',notes:'ฝาถังชำรุด',owner:'เวร',due:'2026-12-23',notified:'แจ้งแล้ว',notifyTo:'เวร',notifyAt:'2026-12-22T08:52'}),/ช่องทาง/);
 const x=op('inspect',0,{method:'ลงพื้นที่',result:'ต้องแก้ไข',notes:'ฝาถังชำรุด',owner:'เวร',due:'2026-12-23',notified:'แจ้งแล้ว',notifyTo:'เวร',notifyAt:'2026-12-22T08:52',notifyVia:'แจ้งหน้างาน'});
 a.equal(x.history[0].audit.notifyTo,'เวร');a.equal(x.history[0].audit.notifyVia,'แจ้งหน้างาน');a.equal(savedPhotos.size,1);
 a.equal(sheets[0].rows[1].at(-2),'https://drive.google.com/file/d/fixture-photo/view');
 a.equal(sheets[0].rows[2].length,13);
});
test('both heads are blocked from acknowledging a wash-only case',()=>{const {as,op,ctx,record}=fixture(true);for(const role of ['unit','work']){as(role);a.equal(ctx.wpReviewRead(record,2).state.label,'รอตรวจหลังล้าง');a.throws(()=>op(role,0),/รอผลตรวจ/);}});

test('head acknowledgement keeps the role and timestamp without name or email',()=>{
 const {as,op,sheets}=fixture(true);as('inspect');op('inspect',0,{method:'ลงพื้นที่',result:'ผ่าน'});
 as('unit');const response=op('unit',1);
 const row=JSON.parse(sheets[0].rows[1].at(-1)).at(-1);a.equal(row[4],'unit');a.equal(response.history.at(-1).actor,'');a.ok(response.history.at(-1).at);
});
