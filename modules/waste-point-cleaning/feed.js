(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const review=$('wpr'), list=$('wp-feed-list'), status=$('wp-feed-status'), alert=$('wp-feed-alert'), refresh=$('wp-feed-refresh');
  let timer, running=false, stopped=false, day='', signature='', seen=new Set(), versions=new Map(), failures=0;
  const checker=document.body.dataset.view==='checker';
  const active=()=>!review.hidden&&!document.hidden;
  const schedule=ms=>{clearTimeout(timer);if(active()&&!stopped)timer=setTimeout(poll,ms);};
  function clear(){
    list.replaceChildren();alert.hidden=true;alert.textContent='';signature='';day='';seen=new Set();versions=new Map();
  }
  function render(x){
    if(x?.allowed!==true){stopped=true;clear();status.textContent='บัญชีนี้ไม่มีสิทธิ์ดูรายการล้าง';return;}
    if(!Array.isArray(x.items)||!/^\d{4}-\d{2}-\d{2}$/.test(x.day))throw Error('ข้อมูลรายการไม่ครบ');
    if(day!==x.day){clear();day=x.day;}
    if(document.body.dataset.view==='lead'&&!['unit','work'].includes(x.role)){
      stopped=true;clear();status.textContent='หน้านี้สำหรับหัวหน้าหน่วยและหัวหน้างาน';return;
    }
    const allowedIds=new Set(CONFIG.STATIONS.map(n=>Number(n.split(' ')[0])));
    const items=x.items.slice(0,40).filter(i=>i&&/^WP-[0-9a-f]{32}$/.test(i.id)&&allowedIds.has(i.site));
    const nextSignature=JSON.stringify(items);
    const key=i=>i.id+':'+i.site;
    const fresh=signature?items.filter(i=>!seen.has(key(i))):[];
    const changed=items.filter(i=>versions.has(key(i))&&versions.get(key(i))!==i.version);
    for(const i of items){
      seen.add(key(i));
      if(versions.has(key(i))&&versions.get(key(i))!==i.version&&review.dataset.caseKey===key(i)&&document.body.dataset.view==='lead'){
        if(review.getAttribute('aria-busy')==='true')continue;
        document.dispatchEvent(new CustomEvent('wp-feed-case-changed',{detail:{id:i.id,site:i.site}}));
      }
      versions.set(key(i),i.version);
    }
    if(nextSignature!==signature){
      signature=nextSignature;
      const focused=document.activeElement?.dataset?.key;
      const covered=new Set(items.map(i=>i.site));
      const rows=checker?[...items,...CONFIG.STATIONS.map(n=>Number(n.split(' ')[0])).filter(site=>!covered.has(site)).map(site=>({site}))]:items.filter(i=>i.washState!=='not'&&i.washState!=='partial');
      list.replaceChildren(...rows.map(i=>{
        const li=document.createElement('li');
        const inspectable=!!i.id&&i.washState!=='not'&&i.washState!=='partial';
        const card=document.createElement(checker?(inspectable?'a':'article'):'button');
        const name=CONFIG.STATIONS.find(n=>Number(n.split(' ')[0])===i.site);
        if(checker){
          card.className='wp-inspect-card';
          const thumb=photoThumb(i.photo);
          if(thumb){const img=document.createElement('img');img.src=thumb;img.alt='รูปจากรายงานล้าง';img.loading='lazy';img.referrerPolicy='no-referrer';img.addEventListener('error',()=>img.replaceWith(photoMissing()),{once:true});card.append(img);}
          else card.append(photoMissing());
          const copy=document.createElement('div'), h=document.createElement('strong'), state=document.createElement('span'), time=document.createElement('span'), staff=document.createElement('span');
          h.textContent=name;
          state.className='wp-inspect-state';
          const result=!i.id?'ยังไม่มีรายงานวันนี้':i.washState==='not'?'ยังไม่ได้ล้าง':i.washState==='partial'?'ล้างบางส่วน':'ล้างเสร็จแล้ว';
          state.textContent=result;
          copy.append(h,state);
          if(i.id){
            time.textContent=i.washState==='not'?'เวลารายงาน '+(i.startTime||'ไม่ระบุ'):'เริ่มล้าง '+(i.startTime||'ไม่ระบุ')+' · ล้างเสร็จ '+(inspectable?(i.time||'ไม่ระบุ'):'ยังไม่เสร็จ');
            staff.textContent=(i.washState==='not'?'ผู้รายงาน: ':'คนล้าง: ')+(i.operator||'ไม่ระบุ');
            copy.append(time,staff);
            if(inspectable&&i.status&&i.status!=='รอตรวจหลังล้าง'){const reviewStatus=document.createElement('span');reviewStatus.textContent=i.status;copy.append(reviewStatus);}
          }
          card.append(copy);
          if(inspectable)card.href='#wpr-record';
        }else{
          card.type='button';
          card.textContent=[name,i.time?'ล้างเสร็จ '+i.time+' น.':'',i.status||'รอตรวจหลังล้าง',i.reviewEnd?'ตรวจเสร็จ '+i.reviewEnd+' น.':'','ดูเคส'].filter(Boolean).join(' · ');
        }
        card.dataset.key=key(i);
        if(inspectable)card.addEventListener('click',ev=>{ev.preventDefault();if(review.getAttribute('aria-busy')==='true')return;alert.hidden=true;alert.textContent='';document.dispatchEvent(new CustomEvent('wp-feed-open',{detail:{id:i.id,site:i.site}}));});
        li.append(card);return li;
      }));
      if(focused) Array.from(list.querySelectorAll('a,button')).find(b=>b.dataset.key===focused)?.focus({preventScroll:true});
    }
    if(fresh.length){alert.hidden=false;alert.textContent=checker?'มีรายงานงานล้างใหม่ '+fresh.length+' รายการ':'มีรายงานล้างเสร็จใหม่ '+fresh.length+' จุด';}
    else if(changed.length&&document.body.dataset.view==='lead'){alert.hidden=false;alert.textContent='มีผลตรวจหรือการรับทราบอัปเดต '+changed.length+' รายการ';}
    status.textContent=checker?(items.length?'อัปเดตอัตโนมัติขณะเปิดหน้า':'ยังไม่มีรายงานงานล้างวันนี้'):items.length?'รายการล่าสุด '+items.length+' จุด · อัปเดตอัตโนมัติเมื่อเปิดหน้านี้':'ยังไม่มีรายงานล้างเสร็จของวันนี้';
  }
  function photoMissing(){const node=document.createElement('span');node.className='wp-inspect-ph';node.textContent='ไม่มีรูป';return node;}
  function photoThumb(photo){
    try{
      const url=new URL(photo);
      if(url.protocol!=='https:'||url.hostname!=='drive.google.com')return '';
      const id=url.pathname.match(/\/file\/d\/([A-Za-z0-9_-]+)/)?.[1]||url.searchParams.get('id');
      return id&&/^[A-Za-z0-9_-]{8,160}$/.test(id)?'https://drive.google.com/thumbnail?sz=w320&id='+encodeURIComponent(id):'';
    }catch{return '';}
  }
  async function poll(){
    clearTimeout(timer);
    if(!active()||running||stopped)return;
    running=true;if(refresh)refresh.disabled=true;
    try{
      const x=await WastePointRelay.request({action:'wastePointReviewFeed'},15000);
      if(active())render(x);
      failures=0;
    }catch(e){
      failures++;
      if(active()){
        if(['WASTE_POINT_SIGNIN','WASTE_POINT_ACCOUNT_CHANGED'].includes(e?.code)){clear();stopped=true;}
        status.textContent=checker?'อัปเดตไม่ได้ · ระบบกำลังลองใหม่':'อัปเดตไม่ได้ · กดรีเฟรชเพื่อลองใหม่';
      }
    }finally{running=false;if(refresh)refresh.disabled=false;schedule(failures?Math.min(60000,8000*2**Math.min(failures,3)):8000);}
  }
  const refreshNow=()=>{stopped=false;void poll();};
  refresh?.addEventListener('click',refreshNow);
  document.addEventListener('wp-feed-refresh',refreshNow);
  document.addEventListener('visibilitychange',()=>active()?void poll():clearTimeout(timer));
  if(['lead','checker'].includes(document.body.dataset.view))document.addEventListener('DOMContentLoaded',()=>void poll());
})();
