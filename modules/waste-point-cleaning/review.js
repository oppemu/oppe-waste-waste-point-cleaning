(() => {
  'use strict';
  const el = id => document.getElementById('wpr-' + id);
  const roles = {inspect:'ผู้ตรวจ', unit:'หัวหน้าหน่วย', work:'หัวหน้างาน'};
  const root = document.getElementById('wpr');
  let current = null, busy = false, pending = null;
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
    const step = state.stage===0 ? 'หลังล้าง' : state.stage===1 ? 'หลังตรวจ' : 'หลังตรวจซ้ำครั้งที่ '+(state.stage-1);
    el('acks').textContent = step + ' · หัวหน้าหน่วย: ' + (state.unit?'รับทราบแล้ว':'รอรับทราบ') + ' · หัวหน้างาน: ' + (state.work?'รับทราบแล้ว':'รอรับทราบ');
    el('history').replaceChildren(...history.map(h=>{
      const item=document.createElement('li');
      item.textContent = [h.at, roles[h.event] || '', h.result || 'รับทราบ', h.method, h.notes, h.evidence, h.repair].filter(Boolean).join(' · ');
      return item;
    }));
    el('check').hidden=role!=='inspect'||!state.canInspect;
    el('ack').hidden=!['unit','work'].includes(role)||state[role];
    el('ack').textContent='รับทราบในฐานะ'+(roles[role]||'');
    say(state.label);
  }
  async function run(task) {
    if (busy) return;
    busy=true; root.querySelectorAll('button').forEach(b=>b.disabled=true);
    say('กำลังติดต่อระบบ…');
    try { await task(); } catch (e) {say(e?.message||'ติดต่อระบบไม่ได้ กรุณาลองอีกครั้ง');}
    finally { busy=false; root.querySelectorAll('button').forEach(b=>b.disabled=false); }
  }
  el('find').addEventListener('submit',ev=>{
    ev.preventDefault();
    run(async()=>{current=null;pending=null;el('record').hidden=true;el('check').reset();render(await rpc('read',el('id').value.trim(),Number(el('site').value)));});
  });
  function commit(data) {
    if(!current||busy)return;
    const {base,state,role}=current;
    const payload={...data,id:base.id,site:base.site,stage:state.stage,action:role};
    const signature=JSON.stringify(payload);
    if(pending?.signature!==signature)pending={signature,requestId:crypto.randomUUID()};
    run(async()=>{
      const response=await rpc('commit',{...payload,requestId:pending.requestId});
      pending=null;el('check').reset();render(response);
    });
  }
  el('check').addEventListener('submit',ev=>{ev.preventDefault();commit(Object.fromEntries(new FormData(ev.currentTarget)));});
  el('ack').addEventListener('click',()=>commit({}));
  document.addEventListener('wp-wash-saved',ev=>{
    el('id').value=ev.detail.id;
    if(ev.detail.sites.length===1)el('site').value=String(ev.detail.sites[0].id);
  });
})();
