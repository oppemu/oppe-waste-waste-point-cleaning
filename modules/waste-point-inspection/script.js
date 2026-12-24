(() => {
  const cfg = window.APP_CONFIG, $ = id => document.getElementById(id);
  const qs = new URLSearchParams(location.search), stationParam = qs.get('station');
  const valid = cfg.stations.some(s => String(s.id) === stationParam);
  const locked = valid, conflict = Boolean(stationParam && !valid);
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
  const inspectorInput=$('inspector'), inspectorSuggestions=$('inspectorSuggestions');
  const nameKey=value=>value.trim().normalize('NFC').toLocaleLowerCase('th');
  const names=(cfg.inspectorNames||[]).map(name=>[name,nameKey(name)]);
  function closeNames(){
    inspectorSuggestions.hidden=true;
    inspectorSuggestions.replaceChildren();
  }
  function suggestNames(){
    closeNames();
    const prefix=nameKey(inspectorInput.value);
    if(!prefix||inspectorInput.disabled||pending||submitting)return;
    for(const [name,key] of names.filter(([,key])=>key.startsWith(prefix)&&key!==prefix).slice(0,8)){
      const button=document.createElement('button');
      button.type='button';button.textContent=name;
      button.onclick=()=>{
        if(inspectorInput.disabled||pending||submitting)return;
        inspectorInput.value=name;
        inspectorInput.focus();
        closeNames();
      };
      inspectorSuggestions.append(button);
    }
    inspectorSuggestions.hidden=inspectorSuggestions.children.length===0;
  }
  inspectorInput.addEventListener('input',suggestNames);
  inspectorInput.addEventListener('focus',suggestNames);
  $('inspectorField').addEventListener('focusout',e=>{
    if(!$('inspectorField').contains(e.relatedTarget))closeNames();
  });
  $('inspectorField').addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!inspectorSuggestions.hidden){
      e.preventDefault();inspectorInput.focus();closeNames();
    }else if(e.key==='ArrowDown'&&e.target===inspectorInput&&!inspectorSuggestions.hidden){
      e.preventDefault();inspectorSuggestions.firstElementChild?.focus();
    }
  });
  function render() {
    cfg.stations.forEach(s=>{
      const b=pick(stationBox,s.label,()=>{station=s.id;});
      b.setAttribute('aria-pressed',String(station===s.id)); b.disabled=locked||conflict;
    });
    for(const [key,title,yes,no] of cfg.checks){
      const row=document.createElement('div'), name=document.createElement('p'), seg=document.createElement('div');
      row.className='check-row'; name.className='check-title'; name.id='title-'+key; name.textContent=title;
      seg.className='seg'; seg.setAttribute('role','group'); seg.setAttribute('aria-labelledby',name.id);
      for(const [val,label] of [['yes',yes],['no',no]]) pick(seg,label,()=>{
        checks[key]=val;
      });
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
    const inspector=$('inspector').value.trim(), day=now().slice(0,10);
    const start=$('startedAt').value, end=$('finishedAt').value;
    const validTime=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
    if(!validTime.test(start)||!validTime.test(end))throw new Error('กรอกเวลาเริ่มและเวลาตรวจเสร็จ เช่น 14:30');
    const startedAt=day+'T'+start, finishedAt=day+'T'+end;
    if(!station)throw new Error('เลือกจุดพักขยะ');
    if(!inspector||!startedAt)throw new Error('กรอกผู้ตรวจและเวลาให้ครบ');
    if(finishedAt<startedAt)throw new Error('เวลาเสร็จต้องไม่ก่อนเวลาเริ่ม');
    if(cfg.checks.some(([k])=>!checks[k]))throw new Error('ตอบรายการตรวจให้ครบ 6 ข้อ');
    if(!photos.length)throw new Error('แนบรูปที่บีบอัดสำเร็จอย่างน้อย 1 รูป');
    return {submissionId:crypto.randomUUID(),station:String(station),inspector,startedAt,finishedAt,checks:{...checks},photos:[...photos]};
  }
  function lockFields(on){
    if(on)closeNames();
    form.querySelectorAll('input,textarea,.seg button,.stations button').forEach(b=>{b.disabled=on||(locked&&b.parentElement===stationBox);});
  }
  function checkReceipt(token) {
    return new Promise(resolve=>{
      const script=document.createElement('script');
      const finish=confirmed=>{
        clearTimeout(timer);script.remove();delete window.wpiConfirm;resolve(confirmed===true);
      };
      const timer=setTimeout(()=>finish(false),6500);
      window.wpiConfirm=(responseToken,ok)=>{if(responseToken===token)finish(ok);};
      script.src=cfg.endpointUrl+'?receipt='+encodeURIComponent(token);
      script.onerror=()=>finish(false);
      document.head.append(script);
    });
  }
  async function sendInline(payload,retry) {
    const receiptToken=crypto.randomUUID(), controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),12000);
    let saved=false;
    try {
      const res=await fetch(cfg.endpointUrl,{method:'POST',credentials:'include',signal:controller.signal,
        headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({...payload,retry,receiptToken})});
      const receipt=await res.json();
      if(res.ok&&receipt?.ok===true&&receipt.id===payload.submissionId)saved=true;
      if(res.ok&&receipt?.ok===false)return {confirmed:false,rejected:true};
    } catch{ /* Check the independent receipt, not whether the browser followed a redirect. */ }
    finally {clearTimeout(timer);}
    return {confirmed:saved||await checkReceipt(receiptToken)};
  }
  form.onsubmit=async e=>{
    e.preventDefault();if(conflict||submitting||loadingPhotos)return;
    let payload;try{payload=pending||collect();}catch(err){return banner('err',err.message);}
    if(cfg.previewMode&&!cfg.testMode)return banner('warn','ฟอร์มครบแล้ว แต่เป็นโหมดทดลอง จึงไม่ได้ส่งเข้าชีต');
    if(cfg.testMode&&!payload.inspector.startsWith('TEST-'))return banner('err','ใช้ชื่อขึ้นต้น TEST- สำหรับการทดสอบเท่านั้น');
    if(!cfg.endpointUrl)return banner('err','ยังไม่ได้เชื่อม Apps Script');
    const retry=Boolean(pending);
    pending=payload;lockFields(true);
    submitting=true;send.disabled=true;send.textContent='กำลังส่ง…';banner('warn','กำลังบันทึกผลตรวจ…');
    try{
      const result=await sendInline(payload,retry);
      if(result.confirmed){
        pending=null;photos=[];Object.keys(checks).forEach(key=>delete checks[key]);
        form.reset();document.querySelectorAll('.seg button').forEach(b=>b.setAttribute('aria-pressed','false'));
        $('photoList').replaceChildren();$('photoStatus').textContent='บีบอัดอัตโนมัติไม่เกิน 1 MB ต่อรูป';
        lockFields(false);banner('ok','บันทึกผลตรวจแล้ว');
      }else if(result.rejected){pending=null;lockFields(false);banner('err','บันทึกไม่สำเร็จ ตรวจข้อมูลและลองใหม่');}
      else banner('err','ยังยืนยันผลไม่ได้ ข้อมูลยังอยู่ กดส่งรายการเดิมอีกครั้งได้');
    }catch{banner('err','ยังยืนยันผลไม่ได้ ข้อมูลยังอยู่ กดส่งรายการเดิมอีกครั้งได้');}
    finally{submitting=false;send.disabled=false;send.textContent=pending?'ส่งรายการเดิมอีกครั้ง':'ส่งผลตรวจ';}

  };
  $('preview').hidden=!cfg.previewMode&&!cfg.testMode;
  if(cfg.testMode)$('preview').textContent='ทดสอบส่งเข้าชีทจริง ใช้เฉพาะรายการ TEST';
  for(const id of ['startedAt','finishedAt']) $(id).addEventListener('input',e=>{
    const digits=e.target.value.replace(/[^0-9]/g,'').slice(0,4);
    e.target.value=digits.length>2?digits.slice(0,2)+':'+digits.slice(2):digits;
  });
  render();
  if(conflict){send.disabled=true;banner('err','ลิงก์จุดพักขยะไม่ถูกต้อง กรุณาเปิดใหม่');}
})();
