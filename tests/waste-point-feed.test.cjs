const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const src=fs.readFileSync('apps-script/WastePointReview.gs','utf8');
function row(id,day,site,state,time='05:01'){const a=Array(16).fill('');[a[0],a[2],a[3],a[5],a[15]]=[id,day,time,site,state];a[8]='private';return a}
const a='WP-'+'a'.repeat(32),b='WP-'+'b'.repeat(32),t='2026-12-23',yes='ล้างทำความสะอาดแล้ว';
function harness(email,rows){
 let reads=0;const props={};
 const context=vm.createContext({WASTE_POINT:{headers:Array(29).fill('header'),sites:{2:'จุดสอง',4:'จุดสี่'},workbookId:'mock',sheetId:11},
  wastePointIdentity_:()=>email, PropertiesService:{getScriptProperties:()=>({getProperty:k=>k==='WP_REVIEW_ROLES'?JSON.stringify({inspect:['test@mahidol.ac.th']}):props[k],setProperty:(k,v)=>{props[k]=v;}})},
  Utilities:{formatDate:()=>t},LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},SpreadsheetApp:{openById:()=>{reads++;return {getSheets:()=>[{getSheetId:()=>11,getLastRow:()=>rows.length+1,getLastColumn:()=>29,getRange:(r)=>({getDisplayValues:()=>r===1?[Array(29).fill('header')]:rows})}]}}},
 });
 vm.runInContext(src,context);
 context.wpReviewSnapshots_=(_id,sites,_payload,kind)=>Object.fromEntries(sites.map(site=>[site,{washState:kind,startTime:'05:00',operator:'คนตัวอย่าง',photoId:'demoPhoto0001'}]));
 return {call:()=>JSON.parse(JSON.stringify(context.wpReviewFeed())),reads:()=>reads,make:()=>JSON.parse(JSON.stringify(context.wpReviewCompletedRows_(rows,t))),publish:(payload,r)=>context.wpReviewPublish_(payload,r)};
}
test('unauthorized account receives no data and never opens sheet',()=>{const h=harness('other@mahidol.ac.th',[]);assert.deepEqual(h.call(),{allowed:false});assert.equal(h.reads(),0)});
test('today, successful, valid ID and site; duplicate rows do not create repeat notices',()=>{
 const h=harness('test@mahidol.ac.th',[row(a,t,2,yes),row(a,t,2,yes),row(a,t,4,yes),row(b,'2026-12-22',2,yes),row(b,t,2,'ยังไม่ได้ทำ'),row(b,t,7,yes),row('manual',t,2,yes)]);
 assert.deepEqual(h.make(),[{id:a,site:4,location:'จุดสี่',time:'05:01'},{id:a,site:2,location:'จุดสอง',time:'05:01'}]);
 const p={type:'clean',cleaning:yes,workDate:t,workTime:'05:01',sites:[{id:2},{id:4}]};
 h.publish(p,{ok:false,id:a,siteCount:2});assert.equal(h.call().items.length,0);
 h.publish(p,{ok:true,id:a,siteCount:2});h.publish(p,{ok:true,id:a,siteCount:2});
 assert.deepEqual(h.call(),{allowed:true,role:'inspect',day:t,items:h.make().map(x=>({...x,version:0,state:'wash',washState:'done',startTime:'05:00',operator:'คนตัวอย่าง',photoId:'demoPhoto0001',photo:'https://drive.google.com/file/d/demoPhoto0001/view',status:'รอตรวจหลังล้าง'}))});assert.equal(h.reads(),0);
});

test('unwashed is published as a distinct report without opening the sheet during feed reads',()=>{
 const h=harness('test@mahidol.ac.th',[]);h.publish({type:'clean',cleaning:'ยังไม่ได้ทำ',workDate:t,workTime:'05:01',sites:[{id:2}]},{ok:true,id:b,siteCount:1});assert.equal(h.call().items[0].status,'ยังไม่ได้ล้าง');assert.equal(h.reads(),0);
});
