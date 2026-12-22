/* Same relay contract as the existing Mahidol application. Only use the configured /exec. */
(() => {
    'use strict';
    const googleFrame = /^https:\/\/(?:[a-z0-9-]+\.)?script\.googleusercontent\.com$|^https:\/\/[a-z0-9-]+-script\.googleusercontent\.com$/;
    const endpoint = CONFIG.WEB_APP_URL;
    const random = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), a=>a.toString(16).padStart(2,'0')).join('');
    let session;
    function connect() {
        if (session) return session;
        session = new Promise((resolve,reject)=>{
            const url=new URL(endpoint);
            if(url.protocol!=='https:' || url.hostname!=='script.google.com' || !url.pathname.endsWith('/exec') || location.origin==='null') throw Error('ลิงก์เชื่อมต่อไม่ถูกต้อง');
            const channel=random();
            url.search=new URLSearchParams({mode:'relay',origin:location.origin,channel});
            const frame=document.createElement('iframe');frame.hidden=true;frame.title='เชื่อมต่อบัญชีมหิดล';frame.referrerPolicy='no-referrer';
            const cleanup=()=>{clearTimeout(timer);window.removeEventListener('message',ready);};
            const timer=setTimeout(()=>{cleanup();frame.remove();reject(Error('เชื่อมต่อไม่ได้ กรุณาลงชื่อเข้าใช้บัญชีมหิดลแล้วลองใหม่'));},20000);
            function ready(event){
                const m=event.data;
                if(!event.source||!googleFrame.test(event.origin)||m?.channel!==channel||!['mu:ready','mu:error'].includes(m.type))return;
                cleanup();
                if(m.type==='mu:error'){frame.remove();reject(Error(m.error?.message||'เชื่อมต่อไม่ได้'));return;}
                resolve({peer:event.source,origin:event.origin,channel});
            }
            window.addEventListener('message',ready);
            frame.src=url.href;document.body.append(frame);
        }).catch(e=>{session=null;throw e;});
        return session;
    }
    async function request(req, wait=30000){
        const {peer,origin,channel}=await connect();
        return new Promise((resolve,reject)=>{
            const id=random();
            const cleanup=()=>{clearTimeout(timer);window.removeEventListener('message',receive);};
            const timer=setTimeout(()=>{cleanup();reject(Error('ยังยืนยันผลไม่ได้ ลองกดใหม่โดยไม่แก้ข้อมูล'));},wait);
            function receive(event){
                const m=event.data;
                if(event.source!==peer||event.origin!==origin||m?.channel!==channel||m.type!=='mu:response'||m.id!==id)return;
                cleanup();
                if(m.response?.ok===true)resolve(m.response.result);
                else{const e=Error(m.response?.error?.message||'ระบบไม่ยืนยันรายการ');e.code=m.response?.error?.code;reject(e);}
            }
            window.addEventListener('message',receive);
            try{peer.postMessage({type:'mu:request',channel,id,request:req},origin);}catch(e){cleanup();reject(e);}
        });
    }
    window.WastePointRelay=Object.freeze({request});
})();
