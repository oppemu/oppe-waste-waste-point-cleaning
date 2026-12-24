(() => {
  const cfg = window.APP_CONFIG, $ = id => document.getElementById(id);
  const qs = new URLSearchParams(location.search), stationParam = qs.get('station');
  const washId = (qs.get('washId') || '').trim(), valid = cfg.stations.some(s => String(s.id) === stationParam);
  const locked = Boolean(washId && valid), conflict = Boolean((washId || stationParam) && !valid);
  let station = valid ? Number(stationParam) : null, photos = [], loadingPhotos = false, submitting = false, pending;
  const checks = {}, form = $('form'), send = $('submitBtn'), stationBox = $('stations');
  const now = () => {
    const parts = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts();
    const {year,month,day,hour,minute} = Object.fromEntries(parts.map(x=>[x.type,x.value]));
    return year+'-'+month+'-'+day+'T'+hour+':'+minute;
  };
  function banner(type, msg) {
    const e=$('banner'); e.className='banner '+type; e.textContent=msg; e.hidden=!msg;
    if (msg) e.focus();
  }
  function pick(container, label, onClick) {
    const b=document.createElement('button'); b.type='button'; b.textContent=label; b.setAttribute('aria-pressed','false');
    b.onclick=()=>{ if (pending||submitting||b.disabled) return; onClick(); [...container.children].forEach(x=>x.setAttribute('aria-pressed',String(x===b))); };
    container.append(b); return b;
  }
  function render() {
    cfg.stations.forEach(s=>{
      const b=pick(stationBox,s.label,()=>{station=s.id;});
      b.setAttribute('aria-pressed',String(station===s.id)); b.disabled=locked||conflict;
    });
    for(const [key,title] of cfg.checks){
      const row=document.createElement('div'), name=document.createElement('p'), seg=document.createElement('div');
      row.className='check-row'; name.className='check-title'; name.id='title-'+key; name.textContent=title;
      seg.className='seg'; seg.setAttribute('role','group'); seg.setAttribute('aria-labelledby',name.id);
      for(const [val,label] of [['pass','ผ่าน'],['fix','ต้องแก้'],['na','ไม่เกี่ยวข้อง']]) pick(seg,label,()=>{checks[key]=val;});
      row.append(name,seg); $('checks').append(row);
    }
  }
  async function toJpegUnderLimit(file) {
    const img=new Image(), url=URL.createObjectURL(file);
    try{ img.src=url; await img.decode(); } finally { URL.revokeObjectURL(url); }
    const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d');
    if(!ctx || !img.naturalWidth || !img.naturalHeight) throw new Error('เปิดรูปไม่ได้');
    let scale=Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight));
    for(let i=0;i<7;i++,scale*=.72){
      canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
      canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
      ctx.fillStyle='#fff'; ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
      for(const q of [.85,.7,.55,.4]){
        const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',q));
        if(blob?.type!=='image/jpeg'||blob.size>cfg.maxPhotoBytes)continue;
        const data=await new Promise((resolve,reject)=>{const fr=new FileReader();fr.onload=()=>resolve(String(fr.result).split(',')[1]);fr.onerror=reject;fr.readAsDataURL(blob);});
        return {name:'inspection.jpg',mimeType:'image/jpeg',data};
      }
    }
    throw new Error('บีบอัดรูปให้ไม่เกิน 1 MB ไม่ได้');
  }
  $('photos').onchange=async e=>{
    if(loadingPhotos||pending)return;
    const files=[...e.target.files];photos=[];$('photoList').replaceChildren();
    if(files.length<1||files.length>3)return $('photoStatus').textContent='แนบรูปได้ 1–3 รูป';
    loadingPhotos=true;send.disabled=true;e.target.disabled=true;$('photoStatus').textContent='กำลังบีบอัดรูป…';
    try{
      const picked=[];for(const file of files)picked.push(await toJpegUnderLimit(file));photos=picked;
      $('photoStatus').textContent='พร้อมแนบ '+photos.length+' รูป';
      photos.forEach((p,i)=>{const img=document.createElement('img');img.src='data:image/jpeg;base64,'+p.data;img.alt='รูปผลตรวจ '+(i+1);$('photoList').append(img);});
    }catch(err){$('photoStatus').textContent=err.message||'เปิดรูปไม่ได้';}
    finally{loadingPhotos=false;send.disabled=conflict;e.target.disabled=false;}
  };
  function collect(){
    const inspector=$('inspector').value.trim(),startedAt=$('startedAt').value,finishedAt=$('finishedAt').value||now();
    const notes=$('notes').value.trim(),followUp=$('followUp').value.trim();
    if(!station)throw new Error('เลือกจุดพักขยะ');
    if(!inspector||!startedAt)throw new Error('กรอกผู้ตรวจและเวลาให้ครบ');
    if(finishedAt<startedAt)throw new Error('เวลาเสร็จต้องไม่ก่อนเวลาเริ่ม');
    if(cfg.checks.some(([k])=>!checks[k]))throw new Error('ตอบรายการตรวจให้ครบ 9 ข้อ');
    if(Object.values(checks).includes('fix')&&(!notes||!followUp))throw new Error('ระบุสิ่งที่พบและวิธีติดตาม');
    if(!photos.length)throw new Error('แนบรูปที่บีบอัดสำเร็จอย่างน้อย 1 รูป');
    return {submissionId:crypto.randomUUID(),station:String(station),inspector,startedAt,finishedAt,washId,checks:{...checks},notes,followUp,photos:[...photos]};
  }
  function lockFields(on){
    form.querySelectorAll('input,textarea,.seg button,.stations button').forEach(b=>{b.disabled=on||(locked&&b.parentElement===stationBox);});
  }
  form.onsubmit=async e=>{
    e.preventDefault();if(conflict||submitting||loadingPhotos)return;
    let payload;try{payload=pending||collect();}catch(err){return banner('err',err.message);}
    if(cfg.previewMode)return banner('warn','ฟอร์มครบแล้ว แต่เป็นโหมดทดลอง จึงไม่ได้ส่งเข้าชีต');
    if(!cfg.endpointUrl)return banner('err','ยังไม่ได้เชื่อม Apps Script');
    pending=payload;submitting=true;send.disabled=true;lockFields(true);send.textContent='กำลังส่ง…';
    try{
      const res=await fetch(cfg.endpointUrl,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify(payload)});
      const json=await res.json();
      if(!res.ok||json?.ok!==true||json.id!==payload.submissionId)throw new Error('no receipt');
      pending=null;photos=[];Object.keys(checks).forEach(k=>delete checks[k]);form.reset();
      document.querySelectorAll('.seg button').forEach(b=>b.setAttribute('aria-pressed','false'));
      $('photoList').replaceChildren();$('photoStatus').textContent='บีบอัดอัตโนมัติไม่เกิน 1 MB ต่อรูป';$('startedAt').value=now();
      lockFields(false);banner('ok','บันทึกแล้ว • '+json.id);
    }catch{banner('err','ยังยืนยันผลไม่ได้ ข้อมูลยังอยู่ กดส่งรายการเดิมอีกครั้งได้');}
    finally{submitting=false;send.disabled=false;send.textContent=pending?'ส่งรายการเดิมอีกครั้ง':'ส่งผลตรวจ';}
  };
  $('preview').hidden=!cfg.previewMode;$('startedAt').value=now();render();
  if(washId){$('washInfo').hidden=false;$('washInfo').textContent='อ้างอิงการล้าง: '+washId;}
  if(conflict){send.disabled=true;banner('err','ลิงก์จุดพักขยะไม่ถูกต้อง กรุณาเปิดใหม่');}
})();
