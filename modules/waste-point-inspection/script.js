(() => {
  const {stations, checklist, endpointUrl, previewMode} = CONFIG;
  const $ = id => document.getElementById(id);
  const form = $('inspectForm'), submit = $('submitBtn');
  const choices = [['pass','ผ่าน'], ['fix','ต้องแก้'], ['na','ไม่เกี่ยวข้อง']];
  const MAX_PHOTOS = 3, MAX_BYTES = 1_000_000;
  const now = () => {
    const fmt = new Intl.DateTimeFormat('en-CA', { timeZone:'Asia/Bangkok', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23' });
    const {year,month,day,hour,minute} = Object.fromEntries(fmt.formatToParts().map(({type,value})=>[type,value]));
    return `${year}-${month}-${day}T${hour}:${minute}`;
  };
  function show(id, text = '') { const box = $(id); box.textContent = text; box.hidden = !text; }
  const query = new URLSearchParams(location.search);
  const site = (query.get('station') || '').trim(), wash = (query.get('washId') || '').trim();
  const validSite = Object.hasOwn(stations, site);
  const invalidLink = (site && !validSite) || (wash && !validSite);
  const locked = Boolean(wash && validSite);
  let station = validSite ? site : '', photos = [], loadingPhotos = false, sending = false;
  let submissionId = crypto.randomUUID(), pending;
  const make = (tag, className = '', text = '') => {
    const e = document.createElement(tag); e.className = className; e.textContent = text; return e;
  };
  function renderStations() {
    $('stationGrid').replaceChildren(...Object.entries(stations).map(([id, label]) => {
      const b = make('button', 'station-btn', label); b.type = 'button'; b.disabled = (locked && station !== id) || Boolean(pending);
      b.setAttribute('aria-pressed', String(station === id));
      b.onclick = () => { if (locked || sending || pending) return; station=id; $('stationGrid').querySelectorAll('button').forEach((k,i) => k.setAttribute('aria-pressed',String(Object.keys(stations)[i]===station))); };
      return b;
    }));
  }
  function renderChecks() {
    checklist.forEach(({key,label}) => {
      const row = make('div','check-row'), name = make('p','check-label',label), group=make('div','radio-group');
      name.id = `label-${key}`; group.setAttribute('role','radiogroup'); group.setAttribute('aria-labelledby',name.id);
      for (const [value,text] of choices) {
        const option=make('label','radio-option'), input=make('input');
        Object.assign(input,{type:'radio',name:key,value}); option.append(input,make('span','radio-pill',text)); group.append(option);
      }
      row.append(name,group); $('checklistContainer').append(row);
    });
  }
  async function compress(file) {
    const img = new Image(), url = URL.createObjectURL(file);
    try { img.src=url; await img.decode(); } finally { URL.revokeObjectURL(url); }
    const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d');
    if (!ctx || !img.naturalWidth || !img.naturalHeight) throw new Error('เปิดรูปนี้ไม่ได้');
    let scale=Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight));
    for (let i=0;i<7;i++,scale*=.75) {
      canvas.width=Math.max(1,Math.round(img.naturalWidth*scale)); canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
      for (const q of [.84,.68,.5,.35]) {
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',q));
        if (!blob || blob.type!=='image/jpeg' || blob.size>MAX_BYTES) continue;
        const encoded=await new Promise((resolve,reject)=>{ const r=new FileReader();r.onload=()=>resolve(String(r.result));r.onerror=reject;r.readAsDataURL(blob); });
        return {name:'inspection.jpg',mimeType:'image/jpeg',data:encoded.split(',')[1]};
      }
    }
    throw new Error('บีบรูปให้ไม่เกิน 1 MB ไม่ได้');
  }
  function renderPhotos() {
    $('photoList').replaceChildren(...photos.map((p,i)=>{
      const li=make('li','photo-item'), image=make('img','photo-thumb'), del=make('button','btn-remove','ลบ');
      image.src=`data:image/jpeg;base64,${p.data}`; image.alt=`ภาพตรวจ ${i+1}`;
      del.type='button'; del.disabled=Boolean(pending); del.onclick=()=>{ if (sending||loadingPhotos||pending) return; photos.splice(i,1);renderPhotos(); };
      li.append(image,make('span','photo-name',`รูปที่ ${i+1}`),del);return li;
    }));
  }
  $('photoInput').onchange=async ()=>{
    const input=$('photoInput'), files=[...input.files];input.value='';
    if (loadingPhotos||sending||pending||!files.length) return;
    if (files.length+photos.length>MAX_PHOTOS) return show('photoStatus','แนบได้ไม่เกิน 3 รูป');
    loadingPhotos=true; submit.disabled=true; input.disabled=true; show('photoStatus','กำลังบีบอัดรูป…');
    try { const added=[]; for (const f of files) added.push(await compress(f)); photos.push(...added);renderPhotos();show('photoStatus'); }
    catch { show('photoStatus','เปิดหรือบีบรูปไม่ได้ ลองเลือก JPG หรือ PNG ใหม่'); }
    finally {loadingPhotos=false;input.disabled=false;submit.disabled=Boolean(invalidLink);}
  };
  function collect() {
    if (!station) throw new Error('เลือกจุดพักขยะ');
    const inspector=$('inspectorInput').value.trim(), startedAt=$('startedAtInput').value, finishedAt=$('finishedAtInput').value || now();
    if (!inspector) throw new Error('กรอกชื่อผู้ตรวจ');
    if (!startedAt || finishedAt < startedAt) throw new Error('ตรวจสอบเวลาเริ่มและเวลาตรวจเสร็จ');
    const fd=new FormData(form), checks=Object.fromEntries(checklist.map(({key})=>[key,fd.get(key)]));
    if (Object.values(checks).some(v=>!v)) throw new Error('เลือกผลตรวจให้ครบทุกข้อ');
    const notes=$('notesInput').value.trim(), followUp=$('followUpInput').value.trim();
    if (Object.values(checks).includes('fix') && (!notes||!followUp)) throw new Error('ระบุสิ่งที่พบและการแก้ไขหรือติดตาม');
    if (!photos.length) throw new Error('แนบรูปผลตรวจอย่างน้อย 1 รูป');
    return {submissionId,station,inspector,startedAt,finishedAt,washId:$('washIdInput').value.trim(),checks,notes,followUp,photos:[...photos]};
  }
  function lockPayload(lockedNow) {
    form.querySelectorAll('input,textarea').forEach(e=>e.disabled=lockedNow);
    $('washIdInput').readOnly=locked;
    renderStations();renderPhotos();
  }
  form.onsubmit=async e=>{
    e.preventDefault(); if (sending||loadingPhotos||invalidLink) return;
    show('alertBox');show('resultBox');
    let data;try {data=pending || collect();}catch(err){return show('alertBox',err.message);}
    if (previewMode) return show('resultBox','ทดสอบฟอร์มผ่าน ยังไม่ได้ส่งข้อมูลเข้าชีต');
    if (!/^https:\/\/script\.google\.com\/(?:macros\/s|a\/macros\/[^/]+\/s)\/[^/]+\/exec$/.test(endpointUrl)) return show('alertBox','ยังไม่ได้เชื่อม Apps Script');
    pending=data;sending=true;submit.disabled=true;lockPayload(true);submit.textContent='กำลังส่ง…';
    try {
      const res=await fetch(endpointUrl,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify(data)});
      const receipt=await res.json();
      if (!res.ok || receipt?.ok!==true || receipt.id!==data.submissionId) throw new Error('no receipt');
      pending=null; photos=[];submissionId=crypto.randomUUID();form.reset();
      $('startedAtInput').value=now();$('washIdInput').value=locked?wash:'';station=locked?site:'';
      lockPayload(false);show('resultBox',`บันทึกแล้ว • ${receipt.id}`);
    } catch {show('alertBox','ยังยืนยันผลไม่ได้ ข้อมูลยังอยู่ กดส่งซ้ำเพื่อใช้เลขรายการเดิม');}
    finally {sending=false;submit.disabled=false;submit.textContent=pending?'ส่งรายการเดิมอีกครั้ง':'ส่งผลตรวจ';}
  };
  $('startedAtInput').value=now();$('washIdInput').value=locked?wash:'';$('washIdInput').readOnly=locked;
  if (locked) show('stationHint','จุดนี้อ้างอิงจากรายการล้าง');
  if (invalidLink) {show('alertBox','ลิงก์จุดพักขยะไม่ถูกต้อง กรุณาเปิดลิงก์ใหม่');submit.disabled=true;}
  if (previewMode) show('modeBanner','หน้าทดลอง • ไม่บันทึกข้อมูลจริง');
  renderStations();renderChecks();
})();
