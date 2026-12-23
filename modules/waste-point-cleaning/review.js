(() => {
  'use strict';
  const el = id => document.getElementById('wpr-' + id);
  const roles = {fix:'บันทึกการแก้ไข',inspect:'ผู้ตรวจ', unit:'หัวหน้าหน่วย', work:'หัวหน้างาน'};
  const root = document.getElementById('wpr');
  const leadMode=()=>document.body.dataset.view==='lead';
  const resetForm=()=>{el('check')?.reset();el('fix')?.reset();};
  function trustedLink(node,url){
    node.hidden=true;node.removeAttribute('href');node.querySelector('img')?.remove();
    try {
      const x=new URL(url);
      if(x.protocol!=='https:'||!['drive.google.com','docs.google.com'].includes(x.hostname))return;
      node.href=x.href;node.hidden=false;
      const id=x.pathname.match(/\/file\/d\/([A-Za-z0-9_-]+)/)?.[1]||x.searchParams.get('id');
      if(!leadMode()||x.hostname!=='drive.google.com'||!id||!/^[A-Za-z0-9_-]{8,160}$/.test(id))return;
      const thumbnail=new URL('https://drive.google.com/thumbnail');
      thumbnail.searchParams.set('id',id);thumbnail.searchParams.set('sz','w480');
      const img=document.createElement('img');img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';
      img.addEventListener('error',()=>img.remove(),{once:true});img.src=thumbnail.href;
      node.prepend(img);
    }catch{}
  }
  let current = null, busy = false, pending = null, preparing=false, photoCache=null;
  const auditItems=[
    ['floor','พื้น มุมอับ และพื้นที่รอบจุดสะอาด'],
    ['bins','ถัง ฝาปิด และพื้นที่วางถังสะอาดและพร้อมใช้'],
    ['overflow','ไม่มีขยะล้น ถุงแตก หรือขยะตกค้าง'],
    ['sorting','ไม่พบการทิ้งผิดประเภทหรือของมีคมที่มองเห็นได้ (ไม่แกะถุง)'],
    ['water','ไม่มีคราบน้ำชะขยะหรือน้ำขัง'],
    ['drain','รางและตะแกรงไม่อุดตันในส่วนที่มองเห็น'],
    ['pest','ไม่มีกลิ่นผิดปกติหรือร่องรอยสัตว์พาหะ'],
    ['equipment','ประตู ไฟ น้ำ และอุปกรณ์ในจุดพร้อมใช้'],
    ['access','ทางเข้าปลอดสิ่งกีดขวาง พื้นไม่ชำรุดหรือลื่นผิดปกติ']
  ];
  if(!leadMode())for(const [id,caption] of auditItems){
    const label=document.createElement('label');label.textContent=caption;
    const select=document.createElement('select');select.name='audit_'+id;select.required=true;
    for(const v of ['','ผ่าน','ต้องแก้ไข','ไม่เกี่ยวข้อง'])select.add(new Option(v||'เลือกผลตรวจ',v));
    label.append(select);el('audit-items').append(label);
  }
  const pointList = document.getElementById('wp-review-points');
  const stations = CONFIG.STATIONS;
  const pointLabel = document.getElementById('wp-review-point-label');
  el('site').append(new Option('เลือกจุด',''));
  for(const name of stations){
    const id = name.split(' ')[0];
    el('site').append(new Option(name,id));
    const btn = document.createElement('button');
    btn.type='button';btn.className='choice-btn';btn.dataset.point=id;
    btn.setAttribute('aria-pressed','false');btn.textContent=name;
    btn.setAttribute('aria-label',name);
    btn.addEventListener('click',()=>choosePoint(id,true));
    pointList.append(btn);
  }
  function choosePoint(id,focus=false){
    el('site').value=id;
    for(const btn of pointList.children)btn.setAttribute('aria-pressed',String(btn.dataset.point===id));
    const selected=el('site').selectedOptions[0];
    el('find').hidden=document.body.dataset.view==='checker'||!el('site').value;
    pointLabel.textContent=selected?.value ? selected.textContent : '';
    if(!current || String(current.base.site)!==id){
      current=null;pending=null;delete root.dataset.caseKey;el('record').hidden=true;
      resetForm();say('');
    }
    if(focus && !el('find').hidden)el('id').focus();
  }
  const say = value => { el('status').textContent = value; };
  const rpc = (method, ...args) => new Promise((resolve, reject) => {
    const request=method==='read'?{action:'wastePointReviewRead',id:args[0],site:args[1]}:{action:'wastePointReviewCommit',payload:args[0]};
    window.WastePointRelay.request(request).then(resolve,reject);
  });
  function render(x) {
    const {base, state, role, history} = x;
    if(leadMode()&&!['unit','work'].includes(role)){current=null;el('record').hidden=true;say('หน้านี้สำหรับหัวหน้าหน่วยและหัวหน้างาน');return;}
    current = x;
    el('record').hidden = false;
    el('location').textContent = 'จุด ' + base.site + ' · ' + base.location;
    el('base').textContent = [base.id, base.date, base.operator].join(' · ');
    el('wash-detail').textContent=base.washDetails?'รายละเอียดงานล้าง: '+base.washDetails:'';
    el('wash-detail').hidden=!base.washDetails;
    trustedLink(el('photo'),base.photo);trustedLink(el('before'),base.before);
    const parts=[['เริ่มล้าง',base.washStart],['ล้างเสร็จ',base.washEnd]];
    el('wash-times').replaceChildren(...parts.map(([k,v])=>{
      const div=document.createElement('div'), term=document.createElement('dt'), desc=document.createElement('dd');
      term.textContent=k;desc.textContent=v||'ไม่ได้บันทึก';div.append(term,desc);return div;
    }));
    const steps=state.steps||[{stage:state.stage,event:state.stage?'inspect':'wash',unit:state.unit,work:state.work}];
    const title=s=>s.event==='wash'?'หลังล้าง':s.event==='fix'?'หลังบันทึกแก้ไข':'หลังตรวจ';
    const latestCheck=steps.filter(s=>s.event==='inspect').at(-1);
    el('acks').textContent=latestCheck?'การรับทราบเป็นคนละส่วน ไม่บล็อกการตรวจหรือแก้ไข':'ยังไม่เปิดให้รับทราบ · รอคนตรวจบันทึกผล';
    for (const key of ['unit','work']) {
      const ack=latestCheck&&history.find(h=>h.event===key&&h.stage===latestCheck.stage);
      const status=!latestCheck?'รอผลตรวจ · '+roles[key]:roles[key]+(ack?'รับทราบแล้ว':'ยังไม่รับทราบ');
      const stamp=key==='work'&&ack?.at?String(ack.at).match(/^(\d{4})-(\d{2})-(\d{2}) ([0-2]\d:[0-5]\d)(?::[0-5]\d)?$/):null;
      el('ack-'+key+'-status').textContent=status+(stamp?' · '+Number(stamp[3])+'/'+Number(stamp[2])+'/'+(Number(stamp[1])+543)+' '+stamp[4]+' น.':'');
    }
    const todo=leadMode()&&latestCheck&&['unit','work'].includes(role)&&!latestCheck[role]?[latestCheck]:[];
    el('ack-stage').replaceChildren(...todo.map(s=>new Option('ผลตรวจล่าสุด',String(s.stage))));
    el('history').replaceChildren(...[{event:"wash",at:[base.date,base.time].filter(Boolean).join(" "),result:"คนหน้างานบันทึกว่าล้างเสร็จ"},...history].map(h=>{
      const item=document.createElement('li');
      item.textContent = [h.at, roles[h.event] || '', h.result || (h.event==='fix'?'แก้ไขแล้ว':'รับทราบ'), h.actor, h.method, h.notes, h.owner?'ผู้รับผิดชอบ/ผู้แก้ไข: '+h.owner:'', h.due?'กำหนด '+h.due:'', h.done?'แก้เสร็จ '+h.done:'', h.audit?.reviewDate, h.audit?.reviewStart?'เริ่มตรวจ '+h.audit.reviewStart:null, h.audit?.reviewEnd?'ตรวจเสร็จ '+h.audit.reviewEnd:null, h.audit?.notified, h.audit?.notifyTo, h.audit?.notifyAt, h.audit?.notifyVia, h.evidence, h.repair].filter(Boolean).join(' · ');
      if(h.audit?.checklist){
        const more=document.createElement('details'), title=document.createElement('summary'), content=document.createElement('ul');
        title.textContent='ดูเช็กลิสต์ที่บันทึก';
        for(const [id,label] of auditItems){const li=document.createElement('li');li.textContent=label+': '+(h.audit.checklist[id]||'ไม่ได้บันทึก');content.append(li);}
        more.append(title,content);item.append(more);
      }
      if(h.audit?.photo){
        const link=document.createElement('a');link.className='wp-review-photo';link.textContent='เปิดรูปหลักฐานการตรวจ';link.target='_blank';link.rel='noopener noreferrer';
        trustedLink(link,h.audit.photo);item.append(link);
      }
      return item;
    }));
    if(!leadMode()){
    el('check').hidden=leadMode()||role!=='inspect'||!state.canInspect;
    if(!el('check').hidden&&!el('check').elements.reviewDate.value)el('check').elements.reviewDate.value=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Bangkok'}).format(new Date());
    el('fix').hidden=leadMode()||role!=='inspect'||!state.canFix;
    }
    el('ack').hidden=!todo.length;
    el('ack').textContent='รับทราบในฐานะ'+(roles[role]||'');
    if(!leadMode())updateCorrective();
    el('case-state').textContent=state.label;
    const changed=root.dataset.caseKey!==base.id+':'+base.site;
    root.dataset.caseKey=base.id+':'+base.site;
    if(changed&&document.body.dataset.view==='checker')el('record').scrollIntoView({block:'start',behavior:'instant'});
    say(state.label);
  }
  async function run(task) {
    if (busy||preparing) return;
    busy=true; root.setAttribute('aria-busy','true'); const buttons=[...root.querySelectorAll('button:not(.wp-feed button)')].filter(b=>!b.disabled);buttons.forEach(b=>b.disabled=true);
    say('กำลังติดต่อระบบ…');
    try { await task(); } catch (e) {say(e?.message||'ติดต่อระบบไม่ได้ กรุณาลองอีกครั้ง');}
    finally { busy=false; root.removeAttribute('aria-busy'); buttons.forEach(b=>b.disabled=false); }
  }
  el('find').addEventListener('submit',ev=>{
    ev.preventDefault();
    if(!el('site').value)return;
    run(async()=>{current=null;pending=null;el('record').hidden=true;resetForm();render(await rpc('read',el('id').value.trim(),Number(el('site').value)));});
  });
  function commit(data, action, stage) {
    if(!current||busy)return;
    const {base,state,role}=current;
    const payload={...data,id:base.id,site:base.site,stage:stage??state.stage,action:action||role};
    const signature=JSON.stringify(payload);
    if(pending?.signature!==signature)pending={signature,requestId:crypto.randomUUID()};
    run(async()=>{
      const response=await rpc('commit',{...payload,requestId:pending.requestId});
      pending=null;resetForm();render(response);
    });
  }
  function updateCorrective(){
    const failed=el('check').elements.result.value==='ต้องแก้ไข';
    el('corrective-fields').hidden=!failed;
    for(const name of ['owner','due','notified']){
      const input=el('check').elements[name];input.required=failed;input.disabled=!failed;
    }
    const sent=failed&&el('check').elements.notified.value==='แจ้งแล้ว';
    el('notification-fields').hidden=!sent;
    for(const name of ['notifyTo','notifyAt','notifyVia']){
      const input=el('check').elements[name];input.required=sent;input.disabled=!sent;
    }
  }
  if(!leadMode()){
  el('check').elements.notified.addEventListener('change',updateCorrective);
  el('audit-items').addEventListener('change',()=>{
    const failed=auditItems.some(([id])=>el('check').elements['audit_'+id].value==='ต้องแก้ไข');
    el('check').elements.result.value=failed?'ต้องแก้ไข':'ผ่าน';updateCorrective();
  });
  el('check').elements.result.addEventListener('change',updateCorrective);
  el('check').addEventListener('submit',async ev=>{
    ev.preventDefault();if(busy||preparing||!current)return;
    const f=ev.currentTarget, values=Object.fromEntries(new FormData(f));
    if(values.reviewEnd < values.reviewStart){say('เวลาตรวจเสร็จต้องไม่ก่อนเวลาเริ่มตรวจ');return;}
    const file=f.elements.inspectionPhoto.files[0];
    if(!file||file.size>16*1024*1024){say('แนบรูปตรวจ 1 รูป ขนาดไม่เกิน 16 MB');return;}
    delete values.inspectionPhoto;
    values.checklist=Object.fromEntries(auditItems.map(([id])=>{const k='audit_'+id,v=values[k];delete values[k];return [id,v];}));
    preparing=true;const button=f.querySelector('button');button.disabled=true;say('กำลังเตรียมรูปตรวจ…');
    let photo;
    try {
      if(photoCache?.file!==file){
        const x=await compressImageToUnder1MB(file,256*1024);
        photoCache={file,photo:{mimeType:x.mimeType,base64:x.base64}};
      }
      photo=photoCache.photo;
    }catch{say('อ่านรูปไม่ได้ กรุณาเลือกรูปใหม่');}
    finally{preparing=false;button.disabled=false;}
    if(photo)commit({...values,inspectionPhoto:photo},'inspect');
  });
  el('fix').addEventListener('submit',ev=>{ev.preventDefault();commit(Object.fromEntries(new FormData(ev.currentTarget)),'fix');});
  }
  el('ack').addEventListener('click',()=>commit({},null,Number(el('ack-stage').value)));
  document.addEventListener('wp-feed-open',ev=>{
    if(busy||preparing)return;
    const {id,site}=ev.detail;
    choosePoint(String(site));
    el('id').value=id;
    el('find').requestSubmit();
    if(document.body.dataset.view!=='checker')el('find').scrollIntoView({block:'start',behavior:'instant'});
  });
  document.addEventListener('wp-feed-case-changed',ev=>{
    const {id,site}=ev.detail;
    if(!leadMode()||busy||!current||current.base.id!==id||current.base.site!==site)return;
    run(async()=>render(await rpc('read',id,site)));
  });
})();
