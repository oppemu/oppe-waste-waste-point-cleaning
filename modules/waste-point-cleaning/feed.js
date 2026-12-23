(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const review=$('wpr'), list=$('wp-feed-list'), status=$('wp-feed-status'), alert=$('wp-feed-alert'), refresh=$('wp-feed-refresh');
  let timer, running=false, stopped=false, day='', signature='', seen=new Set(), failures=0;
  const active=()=>!review.hidden&&!document.hidden;
  const schedule=ms=>{clearTimeout(timer);if(active()&&!stopped)timer=setTimeout(poll,ms);};
  function clear(){
    list.replaceChildren();alert.hidden=true;alert.textContent='';signature='';day='';seen=new Set();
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
    items.forEach(i=>seen.add(key(i)));
    if(nextSignature!==signature){
      signature=nextSignature;
      const focused=document.activeElement?.dataset?.key;
      list.replaceChildren(...items.map(i=>{
        const li=document.createElement('li'), b=document.createElement('button');
        const name=CONFIG.STATIONS.find(n=>Number(n.split(' ')[0])===i.site);
        b.type='button';b.dataset.key=key(i);
        b.textContent=[name,i.time?i.time+' น.':'','เปิดตรวจ'].filter(Boolean).join(' · ');
        b.addEventListener('click',()=>{if(review.getAttribute('aria-busy')==='true')return;alert.hidden=true;alert.textContent='';document.dispatchEvent(new CustomEvent('wp-feed-open',{detail:{id:i.id,site:i.site}}));});
        li.append(b);return li;
      }));
      if(focused) Array.from(list.querySelectorAll('button')).find(b=>b.dataset.key===focused)?.focus({preventScroll:true});
    }
    if(fresh.length){alert.hidden=false;alert.textContent='มีรายงานล้างเสร็จใหม่ '+fresh.length+' จุด';}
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
  $('wp-open-review')?.addEventListener('click',()=>{stopped=false;setTimeout(poll,0);});
  $('wp-open-field')?.addEventListener('click',()=>clearTimeout(timer));
  document.addEventListener('visibilitychange',()=>active()?void poll():clearTimeout(timer));
  if(document.body.dataset.view==='lead')document.addEventListener('DOMContentLoaded',()=>void poll());
  document.addEventListener('wp-wash-saved',()=>{if(active())void poll();});
})();
