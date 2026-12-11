function foodQaNormalize_(p){
  if (!p || !Array.isArray(p.locations) || ![9,10].includes(p.locations.length)) throw Error('FOOD_POINT_COUNT');
  const date = String(p.date || '');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(Date.parse(date+'T00:00:00Z')) || new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date) throw Error('FOOD_DATE');
  const allowed=FOOD_QA_POINTS.slice(0,p.locations.length), seen=new Set();
  const number=(v,integer=false)=>{
    if(v==='' || v===undefined || v===null)return null;
    if(typeof v!=='number' && (typeof v!=='string'||!v.trim()))throw Error('FOOD_NUMBER');
    const num=Number(v);
    if(!Number.isFinite(num)||num<0||num>1e12||(integer&&!Number.isInteger(num)))throw Error('FOOD_NUMBER');
    return num;
  };
  const map=new Map();
  for(const line of p.locations){
    if(!line||!allowed.includes(line.location)||seen.has(line.location))throw Error('FOOD_POINT_NAME');
    seen.add(line.location);
    const time=line.time||'', problem=line.problem||'';
    if(typeof time!=='string'||(time&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))||typeof problem!=='string'||problem.length>2000)throw Error('FOOD_POINT_DATA');
    const weight=number(line.weight), bins=number(line.bins,true);
    if(allowed.length===9 && weight===null)throw Error('FOOD_NUMBER');
    map.set(line.location,{location:line.location,weight,bins,time,problem:problem.trim()});
  }
  if(p.coworkers!==undefined&&!Array.isArray(p.coworkers))throw Error('FOOD_COWORKER_DATA');
  const coworkers=(p.coworkers||[]).map(x=>{
    if(typeof x!=='string'||!x.trim()||x.length>160||/[\u0000-\u001f\u007f<>,]|^[=+@-]/.test(x.trim()))throw Error('FOOD_COWORKER_DATA');
    return x.normalize('NFKC').trim();
  });
  if(coworkers.length>50||new Set(coworkers).size!==coworkers.length)throw Error('FOOD_COWORKER_DATA');
  if(p.imageBase64||(p.photos!==undefined&&(!Array.isArray(p.photos)||p.photos.length)))throw Error('QA_PHOTO_PATH_NOT_CONNECTED');
  const locations=allowed.map(k=>map.get(k));
  const weight=locations.reduce((s,l)=>s+(l.weight||0),0);
  const bins=locations.some(x=>x.bins!==null)?locations.reduce((s,l)=>s+(l.bins||0),0):'';
  return {date,locations,coworkers,weight,bins};
}
function foodQaSubmit(request){
  if(!request||request.action!=='foodBatchSave')throw Error('FORM_ACTION_MISMATCH');
  const actor=String(Session.getActiveUser().getEmail()||'').trim().toLowerCase();
  if(!/^[^@\s]+@mahidol\.ac\.th$/.test(actor)) throw Error('ACCESS_DENIED');
  const payload=foodQaNormalize_(request.payload);
  const cfg=foodQaTarget_();
  const book=SpreadsheetApp.openById(cfg.bookId);
  if(!book.getName().startsWith('OPPE QA |'))throw Error('QA_BOOK_REQUIRED');
  const sh=book.getSheetByName('เศษอาหาร QA');
  if(!sh||sh.getSheetId()!==cfg.tabId)throw Error('QA_TAB_MISMATCH');
  const lock=LockService.getScriptLock();
  lock.waitLock(12000);
  try{
    const headers=sh.getRange(1,1,1,FOOD_QA_HEADERS.length).getDisplayValues()[0];
    if(JSON.stringify(headers)!==JSON.stringify(FOOD_QA_HEADERS))throw Error('QA_HEADERS_MISMATCH');
    const id='QA-FOOD-'+Utilities.getUuid();
    const row=Math.max(2,sh.getLastRow()+1);
    sh.getRange(row,1,1,8).setValues([[id,new Date(),actor,"'"+payload.date,payload.locations.length,payload.weight,payload.bins,JSON.stringify({locations:payload.locations,coworkers:payload.coworkers})]]);
    SpreadsheetApp.flush();
    if(sh.getRange(row,1).getValue()!==id)throw Error('QA_WRITE_NOT_CONFIRMED');
    return {status:'success',qaOnly:true,sourceRow:row};
  } finally { lock.releaseLock(); }
}

