(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const review=$('wpr'), list=$('wp-feed-list'), status=$('wp-feed-status'), alert=$('wp-feed-alert'), refresh=$('wp-feed-refresh');
  let timer, running=false, stopped=false, day='', signature='', seen=new Set(), versions=new Map(), failures=0;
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
      list.replaceChildren(...items.map(i=>{
        const li=document.createElement('li'), b=document.createElement('button');
        const name=CONFIG.STATIONS.find(n=>Number(n.split(' ')[0])===i.site);
        b.type='button';b.dataset.key=key(i);
        b.textContent=[name,i.time?'ล้างเสร็จ '+i.time+' น.':'',i.status||'รอตรวจหลังล้าง',i.reviewEnd?'ตรวจเสร็จ '+i.reviewEnd+' น.':'',document.body.dataset.view==='lead'?'ดูเคส':'เปิดตรวจ'].filter(Boolean).join(' · ');
        b.addEventListener('click',()=>{if(review.getAttribute('aria-busy')==='true')return;alert.hidden=true;alert.textContent='';document.dispatchEvent(new CustomEvent('wp-feed-open',{detail:{id:i.id,site:i.site}}));});
        li.append(b);return li;
      }));
      if(focused) Array.from(list.querySelectorAll('button')).find(b=>b.dataset.key===focused)?.focus({preventScroll:true});
    }
    if(fresh.length){alert.hidden=false;alert.textContent='มีรายงานล้างเสร็จใหม่ '+fresh.length+' จุด';}
    else if(changed.length&&document.body.dataset.view==='lead'){alert.hidden=false;alert.textContent='มีผลตรวจหรือการรับทราบอัปเดต '+changed.length+' รายการ';}
    status.textContent=items.length?'รายการล่าสุด '+items.length+' จุด · อัปเดตอัตโนมัติเมื่อเปิดหน้านี้':'ยังไม่มีรายงานล้างเสร็จของวันนี้';
  }
  async function poll(){
    clearTimeout(timer);
    if(!active()||running||stopped)return;
    running=true;refresh.disabled=true;
    try{
      const x=await WastePointRelay.request({action:'wastePointReviewFeed'},15000);
      if(active())render(x);
      failures=0;
    }catch(e){
      failures++;
      if(active()){
        if(['WASTE_POINT_SIGNIN','WASTE_POINT_ACCOUNT_CHANGED'].includes(e?.code)){clear();stopped=true;}
        status.textContent='อัปเดตไม่ได้ · กดรีเฟรชเพื่อลองใหม่';
      }
    }finally{running=false;refresh.disabled=false;schedule(failures?Math.min(60000,8000*2**Math.min(failures,3)):8000);}
  }
  refresh.addEventListener('click',()=>{stopped=false;void poll();});
  document.addEventListener('visibilitychange',()=>active()?void poll():clearTimeout(timer));
  if(['lead','checker'].includes(document.body.dataset.view))document.addEventListener('DOMContentLoaded',()=>void poll());
})();
