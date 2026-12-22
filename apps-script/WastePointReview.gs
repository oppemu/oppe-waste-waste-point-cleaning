/** Attach to the existing Mahidol-authenticated WastePoint Apps Script.
 * Set WP_REVIEW_ROLES to {"inspect":["...@mahidol.ac.th"],"unit":["..."],"work":["..."]}.
 * No public endpoint and no identities accepted from the browser.
 */
const WP_REVIEW_TAB = 'ตรวจหลังล้างจุดพักขยะ · ประวัติ';
const WP_REVIEW_HEADER = ['เลขบันทึกการล้าง','รหัสจุด','ขั้นตอน','เหตุการณ์','อีเมลผู้บันทึก','วันเวลาบันทึก','วิธีตรวจ','ผลตรวจ','ข้อสังเกต / ข้อเสนอแนะ','หลักฐาน','เลขแจ้งซ่อม','รหัสคำขอ'];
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
  const stage = items.filter(e=>e[3]==='inspect').at(-1);
  const current = stage ? stage[2] : 0;
  const unit = items.some(e=>e[2]===current && e[3]==='unit');
  const work = items.some(e=>e[2]===current && e[3]==='work');
  const result = stage ? stage[7] : '';
  return {stage:current, unit, work, result, canInspect:unit&&work&&(!stage||result==='ต้องแก้ไข'),
    label:!stage?(unit&&work?'รอตรวจหลังล้าง':'บันทึกล้างแล้ว · รอหัวหน้ารับทราบ'):result==='ต้องแก้ไข'? (unit&&work?'รอแก้ไข / ตรวจซ้ำ':'พบปัญหา · รอหัวหน้ารับทราบ') : (unit&&work?'ผ่านและรับทราบครบ':'ผ่าน · รอหัวหน้ารับทราบ')};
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
    .map(x=>sh.getRange(x.getRow(),1,1,WP_REVIEW_HEADER.length).getValues()[0]).filter(x=>x[1]===site);
}
function wpReviewRead(id,site) {
  const c=wpReviewContext_();
  if(!c.role)throw Error('บัญชีนี้ยังไม่มีสิทธิ์ในส่วนตรวจหลังล้าง');
  const book=SpreadsheetApp.openById(WASTE_POINT.workbookId);
  const base=wpReviewBase_(book,String(id||'').trim(),Number(site));
  const entries=wpReviewEntries_(wpReviewLog_(book,false),base.id,base.site);
  return {role:c.role,base,state:wpReviewState_(entries),history:entries.map(e=>({stage:e[2],event:e[3],at:String(e[5]),method:e[6],result:e[7],notes:e[8],evidence:e[9],repair:e[10]}))};
}
function wpReviewCommit(p) {
  const c=wpReviewContext_();
  if(!p||!c.role||p.action!==c.role)throw Error('บัญชีนี้ไม่มีสิทธิ์ทำรายการนี้');
  if(!/^[a-z0-9-]{20,70}$/i.test(String(p.requestId||'')))throw Error('คำขอไม่ถูกต้อง');
  const lock=LockService.getScriptLock();lock.waitLock(10000);
  try {
    const book=SpreadsheetApp.openById(WASTE_POINT.workbookId);
    const base=wpReviewBase_(book,String(p.id||'').trim(),Number(p.site));
    const sh=wpReviewLog_(book,true);
    const entries=wpReviewEntries_(sh,base.id,base.site);
    if(entries.some(e=>e[11]===p.requestId&&e[4]===c.email&&e[3]===c.role))return wpReviewRead(base.id,base.site);
    const s=wpReviewState_(entries);
    if(Number(p.stage)!==s.stage)throw Error('รายการนี้เปลี่ยนแล้ว กรุณาโหลดใหม่');
    let stage=s.stage, method='', result='', notes='', evidence='', repair='';
    if(c.role==='inspect'){
      if(!s.canInspect)throw Error('รอบนี้ปิดแล้ว หรือยังรอหัวหน้ารับทราบก่อนตรวจซ้ำ');
      method=String(p.method||'');result=String(p.result||'');
      if(!['ลงพื้นที่','ตรวจผ่าน CCTV','ลงพื้นที่และตรวจผ่าน CCTV'].includes(method)||!['ผ่าน','ต้องแก้ไข'].includes(result))throw Error('ระบุวิธีและผลตรวจให้ครบ');
      notes=wastePointText_(p.notes,1000,result==='ต้องแก้ไข');
      evidence=wastePointText_(p.evidence,500,false);
      repair=wastePointText_(p.repair,100,false);
      stage++;
    }else if(s[c.role])throw Error('รับทราบขั้นนี้แล้ว');
    const row=[base.id,base.site,stage,c.role,c.email,Utilities.formatDate(new Date(),'Asia/Bangkok','yyyy-MM-dd HH:mm:ss'),method,result,notes,evidence,repair,p.requestId].map(wastePointSheetText_);
    sh.appendRow(row);SpreadsheetApp.flush();
    if(!wpReviewEntries_(sh,base.id,base.site).some(e=>e[11]===p.requestId && e[4]===c.email))throw Error('ยังยืนยันการบันทึกไม่ได้');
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
