(() => {
  'use strict';
  const el = id => document.getElementById('wpr-' + id);
  const roles = {fix:'บันทึกการแก้ไข',inspect:'ผู้ตรวจ', unit:'หัวหน้าหน่วย', work:'หัวหน้างาน'};
  const root = document.getElementById('wpr');
  let current = null, busy = false, pending = null;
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
    el('find').hidden=!el('site').value;
    pointLabel.textContent=selected?.value ? selected.textContent : '';
    if(!current || String(current.base.site)!==id){
      current=null;pending=null;el('record').hidden=true;
      el('check').reset();el('fix').reset();say('');
    }
    if(focus && !el('find').hidden)el('id').focus();
  }
  const say = value => { el('status').textContent = value; };
  const rpc = (method, ...args) => new Promise((resolve, reject) => {
    const request=method==='read'?{action:'wastePointReviewRead',id:args[0],site:args[1]}:{action:'wastePointReviewCommit',payload:args[0]};
    window.WastePointRelay.request(request).then(resolve,reject);
  });
  function render(x) {
    current = x;
    const {base, state, role, history} = x;
    el('record').hidden = false;
    el('location').textContent = 'จุด ' + base.site + ' · ' + base.location;
    el('base').textContent = [base.id, base.date, base.time, base.operator].join(' · ');
    const photo=el('photo');
    photo.hidden = true; photo.removeAttribute('href');
    try { const u=new URL(base.photo); if(u.protocol==='https:'&&['drive.google.com','docs.google.com'].includes(u.hostname)){photo.href=u.href;photo.hidden=false;} } catch {}
    const steps=state.steps||[{stage:state.stage,event:state.stage?'inspect':'wash',unit:state.unit,work:state.work}];
    const title=s=>s.event==='wash'?'หลังล้าง':s.event==='fix'?'หลังบันทึกแก้ไข':'หลังตรวจ';
    const missing=steps.filter(s=>!s.unit||!s.work);
    el('acks').textContent=missing.length?'รอรับทราบ '+missing.length+' ขั้น: '+missing.map(s=>title(s)+' (ขั้น '+(s.stage+1)+')').join(', '):'หัวหน้าทั้งสองรับทราบครบทุกขั้นที่บันทึกแล้ว';
    for (const key of ['unit','work']) {
      const left=steps.filter(s=>!s[key]).length;
      el('ack-'+key+'-status').textContent=roles[key]+' · '+(left ? 'รอรับทราบ '+left+' ขั้น' : 'รับทราบครบแล้ว');
    }
    const todo=['unit','work'].includes(role)?steps.filter(s=>!s[role]):[];
    el('ack-stage').replaceChildren(...todo.map(s=>new Option(title(s)+' (ขั้น '+(s.stage+1)+')',String(s.stage))));
    el('ack-stage-wrap').hidden=!todo.length;
    el('history').replaceChildren(...history.map(h=>{
      const item=document.createElement('li');
      item.textContent = [h.at, roles[h.event] || '', h.result || (h.event==='fix'?'แก้ไขแล้ว':'รับทราบ'), h.method, h.notes, h.owner?'ผู้รับผิดชอบ/ผู้แก้ไข: '+h.owner:'', h.due?'กำหนด '+h.due:'', h.done?'แก้เสร็จ '+h.done:'', h.evidence, h.repair].filter(Boolean).join(' · ');
      return item;
    }));
    el('check').hidden=role!=='inspect'||!state.canInspect;
    el('fix').hidden=role!=='inspect'||!state.canFix;
    el('ack').hidden=!todo.length;
    el('ack').textContent='รับทราบในฐานะ'+(roles[role]||'');
    updateCorrective();
    say(state.label);
  }
  async function run(task) {
    if (busy) return;
    busy=true; root.setAttribute('aria-busy','true'); const buttons=[...root.querySelectorAll('button:not(.wp-feed button)')].filter(b=>!b.disabled);buttons.forEach(b=>b.disabled=true);
    say('กำลังติดต่อระบบ…');
    try { await task(); } catch (e) {say(e?.message||'ติดต่อระบบไม่ได้ กรุณาลองอีกครั้ง');}
    finally { busy=false; root.removeAttribute('aria-busy'); buttons.forEach(b=>b.disabled=false); }
  }
  el('find').addEventListener('submit',ev=>{
    ev.preventDefault();
    if(!el('site').value)return;
    run(async()=>{current=null;pending=null;el('record').hidden=true;el('check').reset();el('fix').reset();render(await rpc('read',el('id').value.trim(),Number(el('site').value)));});
  });
  function commit(data, action, stage) {
    if(!current||busy)return;
    const {base,state,role}=current;
    const payload={...data,id:base.id,site:base.site,stage:stage??state.stage,action:action||role};
    const signature=JSON.stringify(payload);
    if(pending?.signature!==signature)pending={signature,requestId:crypto.randomUUID()};
    run(async()=>{
      const response=await rpc('commit',{...payload,requestId:pending.requestId});
      pending=null;el('check').reset();el('fix').reset();render(response);
    });
  }
  function updateCorrective(){
    const failed=el('check').elements.result.value==='ต้องแก้ไข';
    el('corrective-fields').hidden=!failed;
    for(const name of ['owner','due']){
      const input=el('check').elements[name];input.required=failed;input.disabled=!failed;
    }
  }
  el('check').elements.result.addEventListener('change',updateCorrective);
  el('check').addEventListener('submit',ev=>{ev.preventDefault();commit(Object.fromEntries(new FormData(ev.currentTarget)),'inspect');});
  el('fix').addEventListener('submit',ev=>{ev.preventDefault();commit(Object.fromEntries(new FormData(ev.currentTarget)),'fix');});
  el('ack').addEventListener('click',()=>commit({},null,Number(el('ack-stage').value)));
  document.addEventListener('wp-feed-open',ev=>{
    if(busy)return;
    const {id,site}=ev.detail;
    choosePoint(String(site));
    el('id').value=id;
    el('find').requestSubmit();
    el('find').scrollIntoView({block:'start',behavior:'instant'});
  });
  document.addEventListener('wp-wash-saved',ev=>{
    el('id').value=ev.detail.id;
    choosePoint(ev.detail.sites.length===1 ? String(ev.detail.sites[0].id) : '');
  });
})();
