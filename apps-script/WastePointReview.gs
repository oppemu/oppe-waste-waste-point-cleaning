/** Attach to the existing Mahidol-authenticated WastePoint Apps Script.
 * Set WP_REVIEW_ROLES to {"inspect":["...@mahidol.ac.th"],"unit":["..."],"work":["..."]}.
 * No public endpoint and no identities accepted from the browser.
 */
function wpReviewRole_(email, raw) {
  if (typeof email !== 'string' || !email.endsWith('@mahidol.ac.th')) return null;
  const matches = ['inspect','unit','work'].filter(k => Array.isArray(raw[k]) && raw[k].some(e => typeof e === 'string' && e.trim().toLowerCase() === email));
  return matches.length === 1 ? matches[0] : null;
}
function wpReviewContext_() {
  const email = wastePointIdentity_();
  const map = JSON.parse(PropertiesService.getScriptProperties().getProperty('WP_REVIEW_ROLES') || '{}');
  return {email, role:wpReviewRole_(email,map)};
}
function wpReviewState_(items) {
  const steps=[{stage:0,event:'wash',result:''},...items.filter(e=>['inspect','fix'].includes(e[3])).map(e=>({stage:e[2],event:e[3],result:e[7]}))];
  steps.sort((a,b)=>a.stage-b.stage);
  const current=steps.at(-1);
  steps.forEach(s=>{
    s.unit=items.some(e=>e[2]===s.stage&&e[3]==='unit');
    s.work=items.some(e=>e[2]===s.stage&&e[3]==='work');
  });
  const allAcknowledged=steps.every(s=>s.unit&&s.work);
  const canInspect=current.event==='wash'||current.event==='fix';
  const canFix=current.event==='inspect'&&current.result==='ต้องแก้ไข';
  const label=canFix?'พบปัญหา · รอแก้ไข':current.event==='fix'?'บันทึกการแก้ไขแล้ว · รอตรวจซ้ำ':current.event==='wash'?'รอตรวจหลังล้าง':
    'ตรวจเสร็จ · ผ่าน';
  return {stage:current.stage, unit:current.unit, work:current.work, result:current.result, canInspect, canFix, allAcknowledged, steps, label};
}
const WP_LEGACY_HEADERS=['วันเวลาบันทึก','จุดพักขยะ','วันที่ปฏิบัติงาน','เวลาปฏิบัติงาน','ผู้ตรวจหรือผู้ปฏิบัติงาน','ผู้ปฏิบัติงานร่วม','เทศบาลมาเก็บไหม','ขยะล้นหรือมีขยะตกค้าง','คราบน้ำขยะหรือน้ำขัง','กลิ่นหรือสัตว์พาหะ','ผลการทำความสะอาด','รูปภาพก่อนทำ','รูปภาพหลังทำ'];
const WP_ROW_HEADERS=['ตรวจหลังล้าง · ผลล่าสุด','ตรวจหลังล้าง · วันเวลาล่าสุด','ตรวจหลังล้าง · ผู้ตรวจล่าสุด','ตรวจหลังล้าง · วิธีตรวจ','ตรวจหลังล้าง · ข้อสังเกต','ตรวจหลังล้าง · ผู้รับผิดชอบ','ตรวจหลังล้าง · กำหนดเสร็จ','ตรวจหลังล้าง · วันที่แก้เสร็จ','ตรวจหลังล้าง · หลักฐาน/แจ้งซ่อม','ตรวจหลังล้าง · หัวหน้าหน่วย','ตรวจหลังล้าง · หัวหน้างาน','ตรวจหลังล้าง · รูปตรวจล่าสุด','ตรวจหลังล้าง · ประวัติระบบ'];
const WP_THAI_MONTHS='มกราคม กุมภาพันธ์ มีนาคม เมษายน พฤษภาคม มิถุนายน กรกฎาคม สิงหาคม กันยายน ตุลาคม พฤศจิกายน ธันวาคม'.split(' ');
function wpReviewDay_(raw) {
  if(raw instanceof Date)return Utilities.formatDate(raw,'Asia/Bangkok','yyyy-MM-dd');
  const value=String(raw||'').trim();
  if(/^\d{4}-\d{2}-\d{2}$/.test(value))return value;
  const m=value.match(/^(\d{1,2})\s+([ก-๙]+)\s+(?:พ\.ศ\.\s*)?(\d{4})$/);
  if(!m)return '';
  const month=WP_THAI_MONTHS.indexOf(m[2])+1;
  const year=Number(m[3]);return month&&Number(m[1])>=1&&Number(m[1])<=31?[year>2400?year-543:year,String(month).padStart(2,'0'),m[1].padStart(2,'0')].join('-'):'';
}
function wpLegacyKey_(r) {
  if(!r[0]||!wpReviewDay_(r[2])||!r[3])return '';
  const bytes=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify(r.slice(0,4)),Utilities.Charset.UTF_8);
  return 'WP-'+bytes.slice(0,16).map(n=>(n&255).toString(16).padStart(2,'0')).join('');
}
function wpReviewSheet_(book) {
  const sheet=book.getSheets().find(s=>s.getSheetId()===WASTE_POINT.sheetId);
  if(!sheet)throw Error('ไม่พบตารางบันทึกการล้าง');
  const head=sheet.getRange(1,1,1,Math.max(13,sheet.getLastColumn())).getDisplayValues()[0];
  const legacy=WP_LEGACY_HEADERS.every((v,i)=>head[i]===v);
  const native=!legacy && WASTE_POINT.headers.every((v,i)=>head[i]===v);
  if(!legacy&&!native)throw Error('หัวตารางบันทึกการล้างไม่ตรง');
  return {sheet,head,legacy,width:legacy?13:WASTE_POINT.headers.length};
}
function wpReviewStoredRow_(r,legacy) {
  const site=legacy?Number(String(r[1]||'').trim().split(/\s+/)[0]):Number(r[5]);
  const id=legacy?wpLegacyKey_(r):String(r[0]||'');
  const cleaning=r[legacy?10:15];
  if(cleaning!=='ล้างทำความสะอาดแล้ว'||!/^WP-[0-9a-f]{32}$/.test(id)||!Object.prototype.hasOwnProperty.call(WASTE_POINT.sites,site))return null;
  const time=String(r[3]||'');
  const match=time.match(/^([0-2]\d:[0-5]\d)(?:\s*[-–—]\s*([0-2]\d:[0-5]\d))?$/);
  const metadata=legacy?'':String(r[28]||'');
  const stored=metadata.match(/เวลาล้างเสร็จ: ([0-2]\d:[0-5]\d)/)?.[1];
  let notes='';
  try{notes=JSON.parse(metadata.match(/รายละเอียดงาน: (.*)$/)?.[1]||'""');}catch{}
  const original=(legacy?[r[6],r[7],r[8],r[9]]:[]).filter(Boolean).join(' · ');
  const washDetails=[original,typeof notes==='string'?notes:''].filter(Boolean).join(' · ');
  return {id,site,location:WASTE_POINT.sites[site],date:r[2],time,washDetails,washStart:match?.[1]||'',washEnd:match?.[2]||stored||'',operator:r[legacy?4:8],before:r[legacy?11:26],photo:r[legacy?12:27]};
}
function wpReviewBase_(table,id,site) {
  if(!/^WP-[0-9a-f]{32}$/.test(id)||!Object.prototype.hasOwnProperty.call(WASTE_POINT.sites,site))throw Error('ตรวจเลขบันทึกและจุดพักอีกครั้ง');
  const {sheet,legacy,width}=table;
  if(sheet.getLastRow()<2)throw Error('ไม่พบรายการล้าง');
  const finder=sheet.getRange(2,legacy?2:1,sheet.getLastRow()-1,1).createTextFinder(legacy?'^'+site+'\\s':id);
  if(legacy)finder.useRegularExpression(true);else finder.matchEntireCell(true);
  const hits=finder.findAll().flatMap(cell=>{
    const index=cell.getRow(), r=sheet.getRange(index,1,1,width).getDisplayValues()[0], v=wpReviewStoredRow_(r,legacy);
    return v&&v.id===id&&v.site===site?[{index,v}]:[];
  });
  if(hits.length!==1)throw Error(hits.length?'พบรายการซ้ำ ไม่บันทึกทับรายการใด':'ไม่พบผลการล้างที่ยืนยันแล้วของจุดนี้');
  return hits[0];
}
function wpReviewColumn_(table,create) {
  const {sheet,head}=table;
  const j=head.indexOf(WP_ROW_HEADERS[0]);
  if(j>=0){
    if(j<table.width||!WP_ROW_HEADERS.every((x,i)=>head[j+i]===x))throw Error('หัวตารางส่วนตรวจไม่ตรง');
    return j+1;
  }
  if(head.some(x=>WP_ROW_HEADERS.includes(x)))throw Error('พบหัวตารางส่วนตรวจไม่ครบ');
  if(!create)return 0;
  const col=Math.max(table.width+1,sheet.getLastColumn()+1);
  const required=col+WP_ROW_HEADERS.length-1;
  if(sheet.getMaxColumns()<required)sheet.insertColumnsAfter(sheet.getMaxColumns(),required-sheet.getMaxColumns());
  sheet.getRange(1,col,1,WP_ROW_HEADERS.length).setValues([WP_ROW_HEADERS]);
  return col;
}
function wpReviewEntries_(table,index,base) {
  const col=wpReviewColumn_(table,false);
  if(!col)return [];
  const saved=table.sheet.getRange(index,col+WP_ROW_HEADERS.length-1).getValue();
  if(!saved)return [];
  const rows=JSON.parse(String(saved));
  if(!Array.isArray(rows)||rows.some(r=>!Array.isArray(r)||![15,16].includes(r.length)||r[0]!==base.id||r[1]!==base.site))throw Error('ประวัติของจุดนี้ไม่สมบูรณ์ ไม่บันทึกทับ');
  return rows;
}
function wpReviewRead(id,site) {
  const c=wpReviewContext_();
  if(!c.role)throw Error('บัญชีนี้ยังไม่มีสิทธิ์ในส่วนตรวจหลังล้าง');
  const book=SpreadsheetApp.openById(WASTE_POINT.workbookId);
  const table=wpReviewSheet_(book), {index,v:base}=wpReviewBase_(table,String(id||'').trim(),Number(site));
  const entries=wpReviewEntries_(table,index,base);
  return wpReviewResponse_(c.role,base,entries);
}
function wpReviewResponse_(role,base,entries) {
  return {role,base,state:wpReviewState_(entries),history:entries.map(e=>({stage:e[2],event:e[3],at:String(e[5]),method:e[6],result:e[7],notes:e[8],evidence:e[9],repair:e[10],owner:e[12],due:String(e[13]||''),done:String(e[14]||''),actor:['inspect','fix'].includes(e[3])?wpReviewActor_(e[4]):'',audit:e[15]||null}))};
}
function wpReviewActor_(email) {
  try{
    const names=JSON.parse(PropertiesService.getScriptProperties().getProperty('WP_REVIEW_DISPLAY_NAMES')||'{}');
    if(Object.prototype.hasOwnProperty.call(names,email)&&typeof names[email]==='string')return names[email].slice(0,120);
  }catch{}
  return String(email||'');
}
function wpReviewCommit(p) {
  const c=wpReviewContext_();
  if(!p||!c.role||!(c.role==='inspect'?['inspect','fix'].includes(p.action):p.action===c.role))throw Error('บัญชีนี้ไม่มีสิทธิ์ทำรายการนี้');
  if(!/^[a-z0-9-]{20,70}$/i.test(String(p.requestId||'')))throw Error('คำขอไม่ถูกต้อง');
  const lock=LockService.getScriptLock();lock.waitLock(10000);
  try {
    const book=SpreadsheetApp.openById(WASTE_POINT.workbookId);
    const table=wpReviewSheet_(book), {index,v:base}=wpReviewBase_(table,String(p.id||'').trim(),Number(p.site));
    const entries=wpReviewEntries_(table,index,base);
    const actorKey=c.role==='inspect'?c.email:c.role;
    if(entries.some(e=>e[11]===p.requestId&&e[4]===actorKey&&e[3]===p.action))return wpReviewResponse_(c.role,base,entries);
    const s=wpReviewState_(entries), step=p.stage;
    if(!Number.isInteger(step)||step<0)throw Error('ขั้นตอนที่เลือกไม่ถูกต้อง');
    const target=s.steps.find(x=>x.stage===step);
    if(!target||(c.role==='inspect'&&step!==s.stage))throw Error('รายการนี้เปลี่ยนแล้ว กรุณาโหลดใหม่');
    let stage=step, method='',result='',notes='',evidence='',repair='',owner='',due='',done='',audit=null;
    const today=Utilities.formatDate(new Date(),'Asia/Bangkok','yyyy-MM-dd');
    if(p.action==='inspect'){
      if(!s.canInspect)throw Error('บันทึกการแก้ไขก่อนตรวจซ้ำ หรือรายการนี้ตรวจผ่านแล้ว');
      method=String(p.method||'');result=String(p.result||'');
      if(!['ลงพื้นที่','ตรวจผ่าน CCTV','ลงพื้นที่และตรวจผ่าน CCTV'].includes(method)||!['ผ่าน','ต้องแก้ไข'].includes(result))throw Error('ระบุวิธีและผลตรวจให้ครบ');
      const failed=result==='ต้องแก้ไข';
      notes=wastePointText_(p.notes,1000,failed);evidence=wastePointText_(p.evidence,500,false);repair=wastePointText_(p.repair,100,false);
      if(failed){
        owner=wastePointText_(p.owner,120,true);due=String(p.due||'');
        if(!wastePointDate_(due)||due<today)throw Error('ระบุกำหนดแก้ไขตั้งแต่วันนี้เป็นต้นไป');
      }
      stage++;
      audit=wpInspectionAudit_(p,base,stage,failed);
    }else if(p.action==='fix'){
      if(!s.canFix)throw Error('ไม่พบผลตรวจที่เปิดให้บันทึกการแก้ไข');
      notes=wastePointText_(p.notes,1000,true);evidence=wastePointText_(p.evidence,500,false);
      owner=wastePointText_(p.owner,120,true);done=String(p.done||'');repair=wastePointText_(p.repair,100,false);
      const finding=entries.find(e=>e[2]===step&&e[3]==='inspect');
      const min=String(finding?.[5]||'').slice(0,10);
      if(!wastePointDate_(done)||done>today||done<min)throw Error('วันที่แก้เสร็จต้องไม่ก่อนวันที่ตรวจพบและไม่เกินวันนี้');
      stage++;
    }else {
      const latest=entries.filter(e=>e[3]==='inspect').at(-1);
      if(!latest||latest[2]!==step)throw Error('ยังไม่เปิดให้รับทราบ รอผลตรวจล่าสุดก่อน');
      if(target[c.role])throw Error('รับทราบผลตรวจนี้แล้ว');
    }
    const row=[base.id,base.site,stage,p.action,actorKey,Utilities.formatDate(new Date(),'Asia/Bangkok','yyyy-MM-dd HH:mm:ss'),method,result,notes,evidence,repair,p.requestId,owner,due,done,audit];
    const all=[...entries,row], next=wpReviewState_(all), lastCheck=all.slice().reverse().find(r=>r[3]==='inspect')||[], lastFix=all.slice().reverse().find(r=>r[3]==='fix')||[];
    const ackLabel=key=>{
      if(!lastCheck.length)return 'รอผลตรวจ';
      const latest=all.find(e=>e[3]===key&&e[2]===lastCheck[2]);
      return latest?'รับทราบแล้ว · '+latest[5]:'ยังไม่รับทราบ';
    };
    const serialized=JSON.stringify(all);
    if(serialized.length>45000)throw Error('ประวัติจุดนี้เต็ม กรุณาแจ้งผู้ดูแล');
    const col=wpReviewColumn_(table,true);
    const verify=wpReviewStoredRow_(table.sheet.getRange(index,1,1,table.width).getDisplayValues()[0],table.legacy);
    if(verify?.id!==base.id||verify?.site!==base.site)throw Error('ตำแหน่งรายการเปลี่ยน กรุณาเปิดใหม่');
    const cells=[next.label,lastCheck[5]||'',lastCheck[4]||'',lastCheck[6]||'',lastCheck[8]||'',lastCheck[12]||'',lastCheck[13]||'',lastFix[14]||'', [lastCheck[9],lastCheck[10],lastFix[9],lastFix[10]].filter(Boolean).join(' · '),ackLabel('unit'),ackLabel('work'),lastCheck[15]?.photo||'',serialized].map(wastePointSheetText_);
    table.sheet.getRange(index,col,1,WP_ROW_HEADERS.length).setValues([cells]);SpreadsheetApp.flush();
    if(String(table.sheet.getRange(index,col+WP_ROW_HEADERS.length-1).getValue())!==serialized)throw Error('ยังยืนยันการบันทึกไม่ได้');
    try{wpReviewNoticeUpdateLocked_(base,all,next);}catch(e){console.error('Update notice after confirmed review: '+String(e?.message||e));}
    return wpReviewResponse_(c.role,base,all);
  } finally {lock.releaseLock();}
}

/** Preserve the original form's per-place observations and selected coworkers. */
function wpOriginalSite_(site, crew, start, end, notes) {
  if (site.original==null && crew==null) return null;
  if (!site.original || typeof site.original!=='object' || !Array.isArray(crew) || crew.length>42) throw Error('รายละเอียดจุดพักขยะไม่ถูกต้อง');
  const pick=(value,allowed)=>{
    if(typeof value!=='string'||(value!==''&&!allowed.includes(value)))throw Error('ตัวเลือกสภาพจุดพักขยะไม่ถูกต้อง');
    return value;
  };
  return {
    overflow:pick(site.original.overflow,['ขยะไม่ล้น','ขยะล้นถัง']),
    water:pick(site.original.water,['ไม่มีน้ำขัง','มีน้ำขัง']),
    odor:pick(site.original.odor,['มีกลิ่น','ไม่มีกลิ่น']),
    workEndTime: wpValidTime_(start)&&wpValidTime_(end)&&end>=start ? end : '',
    workNotes:wastePointText_(notes,500,false),
    crew:[...new Set(crew.map(v=>wastePointText_(v,120,true)))]
  };
}
function wpOriginalChecks_(site, checks) {
  if(!site.original)return checks;
  const out=checks.slice();
  out[0]=site.original.overflow;
  out[1]=site.original.water;
  out[5]=site.original.odor;
  return out;
}
function wpOriginalEvidence_(site, evidence) {
  return [evidence,site.original?.crew?.length?'ผู้ปฏิบัติงานร่วม: '+site.original.crew.join(', '):'',site.original?.workEndTime?'เวลาล้างเสร็จ: '+site.original.workEndTime:'',site.original?.workNotes?'รายละเอียดงาน: '+JSON.stringify(site.original.workNotes):''].filter(Boolean).join(' · ');
}

/** Read-only, role-gated list. No names, email addresses, or photo URLs in a notice. */
function wpReviewCompletedRows_(rows,today,legacy=false) {
  const seen=new Set(), results=[];
  for(let i=rows.length-1;i>=0&&results.length<40;i--){
    const r=rows[i];
    if(wpReviewDay_(r[2])!==today)continue;
    const v=wpReviewStoredRow_(r,legacy);
    if(!v||seen.has(v.id+':'+v.site))continue;
    seen.add(v.id+':'+v.site);
    results.push({id:v.id,site:v.site,location:v.location,time:String(v.time||'').slice(0,24)});
  }
  return results;
}
const WP_NOTICE_STATE='WP_REVIEW_NOTICE_STATE';
function wpReviewEnqueue_(today,id,sites,time,details={}) {
  const lock=LockService.getScriptLock();lock.waitLock(5000);
  try {
    const props=PropertiesService.getScriptProperties();
    const current=JSON.parse(props.getProperty(WP_NOTICE_STATE)||'{}');
    const items=Array.isArray(current.items)&&current.day===today?current.items:[];
    const index=new Set(items.map(x=>x.id+':'+x.site));
    for(const site of sites){
      if(!/^WP-[0-9a-f]{32}$/.test(id)||!Object.prototype.hasOwnProperty.call(WASTE_POINT.sites,site))continue;
      const key=id+':'+site;
      if(!index.has(key)){items.unshift({id,site,time,version:0,state:'wash',...(details[site]||{})});index.add(key);}
    }
    props.setProperty(WP_NOTICE_STATE,JSON.stringify({day:today,items:items.slice(0,15)}));
  } finally {lock.releaseLock();}
}
function wpReviewDriveId_(raw){
  const m=String(raw||'').match(/^https:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{8,100})(?:[/?#]|$)/);
  const o=String(raw||'').match(/^https:\/\/drive\.google\.com\/open\?id=([A-Za-z0-9_-]{8,100})(?:[&#]|$)/);
  return m?.[1]||o?.[1]||'';
}
function wpReviewSnapshots_(id,sites,payload,kind) {
  const table=wpReviewSheet_(SpreadsheetApp.openById(WASTE_POINT.workbookId)), sh=table.sheet;
  if(table.legacy)throw Error('ต้องเชื่อมตัวบันทึกโครงสร้างเดิมก่อนแจ้งเตือน');
  if(sh.getLastRow()<2)throw Error('ไม่พบแถวที่ยืนยันแล้ว');
  const hits=sh.getRange(2,1,sh.getLastRow()-1,1).createTextFinder(id).matchEntireCell(true).findAll();
  if(hits.length!==sites.length)throw Error('จำนวนแถวไม่ตรงกับผลบันทึก');
  const lo=Math.min(...hits.map(x=>x.getRow())),hi=Math.max(...hits.map(x=>x.getRow()));
  const batch=hi-lo<=15?sh.getRange(lo,1,hi-lo+1,table.width).getDisplayValues():null;
  const details={};
  for(const hit of hits){
    const r=batch?.[hit.getRow()-lo]||sh.getRange(hit.getRow(),1,1,table.width).getDisplayValues()[0];
    const site=Number(r[5]);if(r[0]!==id||!sites.includes(site)||details[site])throw Error('จุดในชีทไม่ตรงกับรายงาน');
    if(r[15]!==payload.cleaning)throw Error('สถานะในชีทไม่ตรงกับรายงาน');
    details[site]={washState:kind,startTime:String(r[3]||payload.workTime||'').slice(0,24),operator:String(r[8]||'').slice(0,55),photoId:wpReviewDriveId_(r[27])||wpReviewDriveId_(r[26])};
  }
  return details;
}
function wpReviewPublish_(payload,receipt) {
  if(receipt?.ok!==true||receipt.siteCount!==payload?.sites?.length||payload.type!=='clean')return;
  const today=Utilities.formatDate(new Date(),'Asia/Bangkok','yyyy-MM-dd'),id=String(receipt.id||'');
  if(wpReviewDay_(payload.workDate)!==today||!/^WP-[0-9a-f]{32}$/.test(id))return;
  const kind=payload.cleaning==='ล้างทำความสะอาดแล้ว'?'done':payload.cleaning==='เก็บกวาดหรือทำความสะอาดบางส่วน'?'partial':payload.cleaning==='ยังไม่ได้ทำ'?'not':'';
  if(!kind)return;
  const sites=payload.sites.map(s=>Number(s.id));
  const details=wpReviewSnapshots_(id,sites,payload,kind);
  wpReviewEnqueue_(today,id,sites,String(payload.workEndTime||payload.workTime||'').slice(0,24),details);
}
const WP_NOTICE_LABELS={wash:'รอตรวจหลังล้าง',pass:'ตรวจเสร็จ · ผ่าน',fail:'ตรวจแล้ว · รอแก้ไข',fix:'แก้ไขแล้ว · รอตรวจซ้ำ'};
function wpReviewNoticeUpdateLocked_(base,rows,next){
  const today=Utilities.formatDate(new Date(),'Asia/Bangkok','yyyy-MM-dd');
  const props=PropertiesService.getScriptProperties();
  const current=JSON.parse(props.getProperty(WP_NOTICE_STATE)||'{}');
  if(current.day!==today||!Array.isArray(current.items))return;
  const item=current.items.find(x=>x.id===base.id&&x.site===base.site);
  if(!item)return;
  const check=rows.filter(e=>e[3]==='inspect').at(-1), last=next.steps.at(-1);
  item.version=(Number(item.version)||0)+1;
  item.state=last.event==='fix'?'fix':last.event==='inspect'?(next.canFix?'fail':'pass'):'wash';
  item.reviewEnd=check?.[15]?.reviewEnd||'';
  props.setProperty(WP_NOTICE_STATE,JSON.stringify(current));
}
function wpReviewFeed() {
  const role=wpReviewContext_().role;
  if(!role)return {allowed:false};
  const today=Utilities.formatDate(new Date(),'Asia/Bangkok','yyyy-MM-dd');
  const current=JSON.parse(PropertiesService.getScriptProperties().getProperty(WP_NOTICE_STATE)||'{}');
  const items=current.day===today&&Array.isArray(current.items)?current.items:[];
  return {allowed:true,role,day:today,items:items.map(x=>({...x,status:x.washState==='not'?'ยังไม่ได้ล้าง':x.washState==='partial'?'ล้างบางส่วน':WP_NOTICE_LABELS[x.state]||WP_NOTICE_LABELS.wash,photo:x.photoId?'https://drive.google.com/file/d/'+x.photoId+'/view':'',location:WASTE_POINT.sites[x.site]}))};
}
function wpValidTime_(s){return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(s||''));}
const WP_AUDIT_KEYS=['floor','bins','overflow','sorting','water','drain','pest','equipment','access'];
function wpInspectionAudit_(p,base,stage,failed) {
  const valid=['ผ่าน','ต้องแก้ไข','ไม่เกี่ยวข้อง'];
  const checks=WP_AUDIT_KEYS.map(k=>String(p.checklist?.[k]||''));
  if(checks.some(v=>!valid.includes(v))||checks.every(v=>v==='ไม่เกี่ยวข้อง'))throw Error('กรอกผลเช็กลิสต์ทุกข้อและระบุอย่างน้อยหนึ่งข้อที่ตรวจได้');
  if(checks.includes('ต้องแก้ไข')&&!failed)throw Error('มีข้อไม่ผ่าน ต้องบันทึกผลว่าต้องแก้ไข');
  const reviewDate=String(p.reviewDate||''),reviewStart=String(p.reviewStart||''),reviewEnd=String(p.reviewEnd||'');
  const now=Utilities.formatDate(new Date(),'Asia/Bangkok',"yyyy-MM-dd'T'HH:mm");
  const washDay=wpReviewDay_(base.date);
  if(!wastePointDate_(reviewDate)||!wpValidTime_(reviewStart)||!wpValidTime_(reviewEnd)||reviewStart>reviewEnd||
     reviewDate+'T'+reviewEnd>now||(washDay&&(reviewDate<washDay||(reviewDate===washDay&&base.washEnd&&reviewStart<base.washEnd))))
    throw Error('ระบุเวลาตรวจจริงให้ครบ และต้องตรวจหลังล้างเสร็จ');
  const audit={reviewDate,reviewStart,reviewEnd,checklist:Object.fromEntries(WP_AUDIT_KEYS.map((k,i)=>[k,checks[i]]))};
  if(failed){
    audit.notified=String(p.notified||'');
    if(!['แจ้งแล้ว','ยังไม่ได้แจ้ง'].includes(audit.notified))throw Error('ระบุสถานะแจ้งปัญหา');
    if(audit.notified==='แจ้งแล้ว'){
      audit.notifyTo=wastePointText_(p.notifyTo,120,true);audit.notifyAt=String(p.notifyAt||'');
      const now=Utilities.formatDate(new Date(),'Asia/Bangkok',"yyyy-MM-dd'T'HH:mm");
      if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(audit.notifyAt)||audit.notifyAt>now)throw Error('ระบุวันและเวลาที่แจ้งจริง');
      audit.notifyVia=String(p.notifyVia||'');
      if(!['แจ้งหน้างาน','โทรศัพท์','แชต','หนังสือ / ระบบแจ้งซ่อม','อื่น ๆ'].includes(audit.notifyVia))throw Error('เลือกช่องทางที่แจ้งจริง');
    }
  }
  const photo=p.inspectionPhoto;const b64=photo?.base64;
  if(photo?.mimeType!=='image/jpeg'||typeof b64!=='string'||b64.length>350000||!/^[A-Za-z0-9+/]+={0,2}$/.test(b64))throw Error('แนบรูปหลักฐานการตรวจ 1 รูป');
  const bytes=Utilities.base64Decode(b64);
  if(bytes.length<4||bytes.length>256*1024||(bytes[0]&255)!==255||(bytes[1]&255)!==216||(bytes[2]&255)!==255||(bytes.at(-2)&255)!==255||(bytes.at(-1)&255)!==217)throw Error('ไฟล์รูปตรวจไม่ถูกต้อง');
  const folderId=PropertiesService.getScriptProperties().getProperty('WP_REVIEW_PHOTO_FOLDER_ID');
  if(!folderId)throw Error('ยังไม่ได้ตั้งค่าที่เก็บรูปตรวจ');
  const folder=DriveApp.getFolderById(folderId);
  const tag=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify([base.id,base.site,stage,p.requestId,b64]),Utilities.Charset.UTF_8).slice(0,12).map(n=>(n&255).toString(16).padStart(2,'0')).join('');
  const name='review-'+base.id+'-'+base.site+'-'+stage+'-'+tag+'.jpg';
  const existing=folder.getFilesByName(name);
  const file=existing.hasNext()?existing.next():folder.createFile(Utilities.newBlob(bytes,'image/jpeg',name));
  audit.photo=file.getUrl();
  return audit;
}
