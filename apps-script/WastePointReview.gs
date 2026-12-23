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
    allAcknowledged?'ผ่านและรับทราบครบ':'ตรวจผ่าน · ยังมีขั้นที่รอรับทราบ';
  return {stage:current.stage, unit:current.unit, work:current.work, result:current.result, canInspect, canFix, allAcknowledged, steps, label};
}
const WP_LEGACY_HEADERS=['วันเวลาบันทึก','จุดพักขยะ','วันที่ปฏิบัติงาน','เวลาปฏิบัติงาน','ผู้ตรวจหรือผู้ปฏิบัติงาน','ผู้ปฏิบัติงานร่วม','เทศบาลมาเก็บไหม','ขยะล้นหรือมีขยะตกค้าง','คราบน้ำขยะหรือน้ำขัง','กลิ่นหรือสัตว์พาหะ','ผลการทำความสะอาด','รูปภาพก่อนทำ','รูปภาพหลังทำ'];
const WP_ROW_HEADERS=['ตรวจหลังล้าง · ผลล่าสุด','ตรวจหลังล้าง · วันเวลาล่าสุด','ตรวจหลังล้าง · ผู้ตรวจล่าสุด','ตรวจหลังล้าง · วิธีตรวจ','ตรวจหลังล้าง · ข้อสังเกต','ตรวจหลังล้าง · ผู้รับผิดชอบ','ตรวจหลังล้าง · กำหนดเสร็จ','ตรวจหลังล้าง · วันที่แก้เสร็จ','ตรวจหลังล้าง · หลักฐาน/แจ้งซ่อม','ตรวจหลังล้าง · หัวหน้าหน่วย','ตรวจหลังล้าง · หัวหน้างาน','ตรวจหลังล้าง · ประวัติระบบ'];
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
  return {id,site,location:WASTE_POINT.sites[site],date:r[2],time:r[3],operator:r[legacy?4:8],photo:r[legacy?12:27]};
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
  if(!Array.isArray(rows)||rows.some(r=>!Array.isArray(r)||r.length!==15||r[0]!==base.id||r[1]!==base.site))throw Error('ประวัติของจุดนี้ไม่สมบูรณ์ ไม่บันทึกทับ');
  return rows;
}
function wpReviewRead(id,site) {
  const c=wpReviewContext_();
  if(!c.role)throw Error('บัญชีนี้ยังไม่มีสิทธิ์ในส่วนตรวจหลังล้าง');
  const book=SpreadsheetApp.openById(WASTE_POINT.workbookId);
  const table=wpReviewSheet_(book), {index,v:base}=wpReviewBase_(table,String(id||'').trim(),Number(site));
  const entries=wpReviewEntries_(table,index,base);
  return {role:c.role,base,state:wpReviewState_(entries),history:entries.map(e=>({stage:e[2],event:e[3],at:String(e[5]),method:e[6],result:e[7],notes:e[8],evidence:e[9],repair:e[10],owner:e[12],due:String(e[13]||''),done:String(e[14]||'')}))};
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
    if(entries.some(e=>e[11]===p.requestId&&e[4]===c.email&&e[3]===p.action))return wpReviewRead(base.id,base.site);
    const s=wpReviewState_(entries), step=p.stage;
    if(!Number.isInteger(step)||step<0)throw Error('ขั้นตอนที่เลือกไม่ถูกต้อง');
    const target=s.steps.find(x=>x.stage===step);
    if(!target||(c.role==='inspect'&&step!==s.stage))throw Error('รายการนี้เปลี่ยนแล้ว กรุณาโหลดใหม่');
    let stage=step, method='',result='',notes='',evidence='',repair='',owner='',due='',done='';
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
    }else if(p.action==='fix'){
      if(!s.canFix)throw Error('ไม่พบผลตรวจที่เปิดให้บันทึกการแก้ไข');
      notes=wastePointText_(p.notes,1000,true);evidence=wastePointText_(p.evidence,500,false);
      owner=wastePointText_(p.owner,120,true);done=String(p.done||'');repair=wastePointText_(p.repair,100,false);
      const finding=entries.find(e=>e[2]===step&&e[3]==='inspect');
      const min=String(finding?.[5]||'').slice(0,10);
      if(!wastePointDate_(done)||done>today||done<min)throw Error('วันที่แก้เสร็จต้องไม่ก่อนวันที่ตรวจพบและไม่เกินวันนี้');
      stage++;
    }else if(target[c.role])throw Error('รับทราบขั้นนี้แล้ว');
    const row=[base.id,base.site,stage,p.action,c.email,Utilities.formatDate(new Date(),'Asia/Bangkok','yyyy-MM-dd HH:mm:ss'),method,result,notes,evidence,repair,p.requestId,owner,due,done];
    const all=[...entries,row], next=wpReviewState_(all), lastCheck=all.slice().reverse().find(r=>r[3]==='inspect')||[], lastFix=all.slice().reverse().find(r=>r[3]==='fix')||[];
    const ackLabel=key=>next.steps.every(step=>step[key])?'รับทราบครบ':'รอรับทราบ';
    const serialized=JSON.stringify(all);
    if(serialized.length>45000)throw Error('ประวัติจุดนี้เต็ม กรุณาแจ้งผู้ดูแล');
    const col=wpReviewColumn_(table,true);
    const verify=wpReviewStoredRow_(table.sheet.getRange(index,1,1,table.width).getDisplayValues()[0],table.legacy);
    if(verify?.id!==base.id||verify?.site!==base.site)throw Error('ตำแหน่งรายการเปลี่ยน กรุณาเปิดใหม่');
    const cells=[next.label,lastCheck[5]||'',lastCheck[4]||'',lastCheck[6]||'',lastCheck[8]||'',lastCheck[12]||'',lastCheck[13]||'',lastFix[14]||'', [lastCheck[9],lastCheck[10],lastFix[9],lastFix[10]].filter(Boolean).join(' · '),ackLabel('unit'),ackLabel('work'),serialized].map(wastePointSheetText_);
    table.sheet.getRange(index,col,1,WP_ROW_HEADERS.length).setValues([cells]);SpreadsheetApp.flush();
    if(String(table.sheet.getRange(index,col+WP_ROW_HEADERS.length-1).getValue())!==serialized)throw Error('ยังยืนยันการบันทึกไม่ได้');
    return wpReviewRead(base.id,base.site);
  } finally {lock.releaseLock();}
}

/** Preserve the original form's per-place observations and selected coworkers. */
function wpOriginalSite_(site, crew) {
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
  return [evidence,site.original?.crew?.length?'ผู้ปฏิบัติงานร่วม: '+site.original.crew.join(', '):''].filter(Boolean).join(' · ');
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
function wpReviewFeed() {
  const {role}=wpReviewContext_();
  if(!role)return {allowed:false};
  const today=Utilities.formatDate(new Date(),'Asia/Bangkok','yyyy-MM-dd');
  const book=SpreadsheetApp.openById(WASTE_POINT.workbookId);
  const {sheet,legacy}=wpReviewSheet_(book);
  const last=sheet.getLastRow(), n=Math.min(500,Math.max(0,last-1));
  const rows=n?sheet.getRange(last-n+1,1,n,legacy?13:16).getDisplayValues():[];
  return {allowed:true,day:today,items:wpReviewCompletedRows_(rows,today,legacy)};
}
