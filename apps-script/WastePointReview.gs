/** Attach to the existing Mahidol-authenticated WastePoint Apps Script.
 * Set WP_REVIEW_ROLES to {"inspect":["...@mahidol.ac.th"],"unit":["..."],"work":["..."]}.
 * No public endpoint and no identities accepted from the browser.
 */
const WP_REVIEW_TAB = 'ตรวจหลังล้างจุดพักขยะ · ประวัติ';
const WP_REVIEW_HEADER = ['เลขบันทึกการล้าง','รหัสจุด','ขั้นตอน','เหตุการณ์','อีเมลผู้บันทึก','วันเวลาบันทึก','วิธีตรวจ','ผลตรวจ','ข้อสังเกต / ข้อเสนอแนะ','หลักฐาน','เลขแจ้งซ่อม','รหัสคำขอ','ผู้รับผิดชอบ / ผู้แก้ไข','กำหนดเสร็จ','วันที่แก้เสร็จ'];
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
function wpReviewBase_(book,id,site) {
  if (!/^WP-[0-9a-f]{32}$/.test(id) || !Object.prototype.hasOwnProperty.call(WASTE_POINT.sites,site)) throw Error('ตรวจเลขบันทึกและจุดพักอีกครั้ง');
  const base = book.getSheets().find(s=>s.getSheetId()===WASTE_POINT.sheetId);
  if (!base || base.getLastRow()<2) throw Error('ไม่พบรายการล้าง');
  const rows = base.getRange(2,1,base.getLastRow()-1,1).createTextFinder(id).matchEntireCell(true).findAll()
    .map(cell=>base.getRange(cell.getRow(),1,1,WASTE_POINT.headers.length).getDisplayValues()[0]);
  const r = rows.find(v=>Number(v[5])===site && v[15]==='ล้างทำความสะอาดแล้ว');
  if (!r) throw Error('ไม่พบผลการล้างที่ยืนยันแล้วของจุดนี้');
  return {id,site,location:WASTE_POINT.sites[site],date:r[2],time:r[3],operator:r[8],photo:r[27]};
}
function wpReviewLog_(book,create) {
  let sh=book.getSheetByName(WP_REVIEW_TAB);
  if(!sh&&create) {
    sh=book.insertSheet(WP_REVIEW_TAB);
    sh.getRange(1,1,1,WP_REVIEW_HEADER.length).setValues([WP_REVIEW_HEADER]);
    sh.setFrozenRows(1);
  }
  if(sh && sh.getRange(1,1,1,WP_REVIEW_HEADER.length).getDisplayValues()[0].join('\t')!==WP_REVIEW_HEADER.join('\t'))throw Error('หัวตารางประวัติไม่ตรง กรุณาแจ้งผู้ดูแล');
  return sh;
}
function wpReviewEntries_(sh,id,site) {
  if(!sh||sh.getLastRow()<2)return [];
  return sh.getRange(2,1,sh.getLastRow()-1,1).createTextFinder(id).matchEntireCell(true).findAll()
    .sort((a,b)=>a.getRow()-b.getRow()).map(x=>sh.getRange(x.getRow(),1,1,WP_REVIEW_HEADER.length).getValues()[0]).filter(x=>x[1]===site);
}
function wpReviewRead(id,site) {
  const c=wpReviewContext_();
  if(!c.role)throw Error('บัญชีนี้ยังไม่มีสิทธิ์ในส่วนตรวจหลังล้าง');
  const book=SpreadsheetApp.openById(WASTE_POINT.workbookId);
  const base=wpReviewBase_(book,String(id||'').trim(),Number(site));
  const entries=wpReviewEntries_(wpReviewLog_(book,false),base.id,base.site);
  return {role:c.role,base,state:wpReviewState_(entries),history:entries.map(e=>({stage:e[2],event:e[3],at:String(e[5]),method:e[6],result:e[7],notes:e[8],evidence:e[9],repair:e[10],owner:e[12],due:String(e[13]||''),done:String(e[14]||'')}))};
}
function wpReviewCommit(p) {
  const c=wpReviewContext_();
  if(!p||!c.role||!(c.role==='inspect'?['inspect','fix'].includes(p.action):p.action===c.role))throw Error('บัญชีนี้ไม่มีสิทธิ์ทำรายการนี้');
  if(!/^[a-z0-9-]{20,70}$/i.test(String(p.requestId||'')))throw Error('คำขอไม่ถูกต้อง');
  const lock=LockService.getScriptLock();lock.waitLock(10000);
  try {
    const book=SpreadsheetApp.openById(WASTE_POINT.workbookId);
    const base=wpReviewBase_(book,String(p.id||'').trim(),Number(p.site));
    let sh=wpReviewLog_(book,false);
    const entries=wpReviewEntries_(sh,base.id,base.site);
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
    if(!sh)sh=wpReviewLog_(book,true);
    const row=[base.id,base.site,stage,p.action,c.email,Utilities.formatDate(new Date(),'Asia/Bangkok','yyyy-MM-dd HH:mm:ss'),method,result,notes,evidence,repair,p.requestId,owner,due,done].map(wastePointSheetText_);
    sh.appendRow(row);SpreadsheetApp.flush();
    if(!wpReviewEntries_(sh,base.id,base.site).some(e=>e[11]===p.requestId&&e[4]===c.email))throw Error('ยังยืนยันการบันทึกไม่ได้');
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
function wpReviewCompletedRows_(rows, today) {
  const seen=new Set(), results=[];
  for(let i=rows.length-1;i>=0&&results.length<40;i--){
    const r=rows[i], id=String(r[0]||''), site=Number(r[5]);
    const day=r[2] instanceof Date?Utilities.formatDate(r[2],'Asia/Bangkok','yyyy-MM-dd'):String(r[2]||'').trim();
    if(day!==today||r[15]!=='ล้างทำความสะอาดแล้ว'||!/^WP-[0-9a-f]{32}$/.test(id)||
       !Object.prototype.hasOwnProperty.call(WASTE_POINT.sites,site))continue;
    const key=id+':'+site;
    if(seen.has(key))continue;
    seen.add(key);
    const rawTime=r[3] instanceof Date?Utilities.formatDate(r[3],'Asia/Bangkok','HH:mm'):String(r[3]||'').trim();
    results.push({id,site,location:WASTE_POINT.sites[site],time:/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(rawTime)?rawTime:''});
  }
  return results;
}
function wpReviewFeed() {
  const {role}=wpReviewContext_();
  if(!role)return {allowed:false};
  const today=Utilities.formatDate(new Date(),'Asia/Bangkok','yyyy-MM-dd');
  const book=SpreadsheetApp.openById(WASTE_POINT.workbookId);
  const sheet=book.getSheets().find(s=>s.getSheetId()===WASTE_POINT.sheetId);
  if(!sheet)throw Error('ไม่พบตารางบันทึกการล้าง');
  const last=sheet.getLastRow(), n=Math.min(500,Math.max(0,last-1));
  const rows=n?sheet.getRange(last-n+1,1,n,16).getValues():[];
  return {allowed:true,day:today,items:wpReviewCompletedRows_(rows,today)};
}
