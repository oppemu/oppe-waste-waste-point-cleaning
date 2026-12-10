'use strict';
const labels=['ขยะล้นหรือมีขยะตกค้าง','คราบน้ำขยะหรือน้ำขัง','รางระบายน้ำและบ่อดักตะกอน','การคัดแยกขยะและของมีคม','สภาพถัง ฝาปิด และพื้นที่รอบจุด','กลิ่นหรือสัตว์พาหะ'];
const f=document.querySelector('#form'),get=n=>f.elements.namedItem(n),id=n=>document.getElementById(n);
labels.forEach((label,i)=>{const e=document.createElement('label');e.textContent=label;const s=document.createElement('select');s.name='check'+i;['','ปกติ','พบปัญหา','ไม่เกี่ยวข้อง'].forEach(v=>s.add(new Option(v||'เลือกผลตรวจ',v)));e.append(s);id('checks').append(e);});
const choices=Object.create(null);
let groupCount=0;
for(const select of f.querySelectorAll('select')){
 const name=select.name, parent=select.parentElement;
 const wrapped=parent.tagName==='LABEL';
 const title=wrapped?parent.textContent.slice(0,parent.textContent.indexOf(select.textContent)).trim():select.getAttribute('aria-label');
 const control=document.createElement('div');
 control.className='choice-control';
 if(wrapped&&parent.id)control.id=parent.id;
 const heading=document.createElement('div');heading.className='choice-title';heading.id='choice-'+(++groupCount);heading.textContent=title;
 const bar=document.createElement('div');
 bar.className='choice-bar'+(name==='site'||name==='type'?' stacked':'');
 bar.setAttribute('role','radiogroup');bar.setAttribute('aria-labelledby',heading.id);
 const selected=select.value;
 choices[name]=[];
 for(const option of [...select.options].filter(o=>o.value)){
  const label=document.createElement('label');label.className='pickup-option';
  const input=document.createElement('input');
  input.type='radio';input.name=name;input.value=option.value;input.defaultChecked=option.value===selected;input.checked=input.defaultChecked;input.required=select.required;
  input.dataset.choiceTitle=title;input.dataset.choiceText=option.textContent;
  label.append(input,document.createTextNode(option.textContent));bar.append(label);choices[name].push(input);
 }
 control.append(heading,bar);
 (wrapped?parent:select).replaceWith(control);
}
const chosen=name=>choices[name].find(n=>n.checked)?.value||'';
const requireChoice=(name,required)=>choices[name].forEach(n=>n.required=required);
const siteChoices=[...f.querySelectorAll('[name="sites"]')];
const pickupRows=siteChoices.map((site,index)=>{
 const row=document.createElement('div');row.className='pickup-site';row.setAttribute('role','group');row.setAttribute('aria-labelledby','pickup-title-'+index);row.hidden=true;
 const title=document.createElement('div');title.className='pickup-title';title.id='pickup-title-'+index;title.textContent=site.value;row.append(title);
 const question=document.createElement('div');question.className='pickup-question';question.id='pickup-question-'+index;question.textContent='เทศบาลมาเก็บไหม';row.append(question);
 const options=document.createElement('div');options.className='pickup-options';options.setAttribute('role','radiogroup');options.setAttribute('aria-labelledby',question.id);
 ['เก็บ','ไม่เก็บ'].forEach(value=>{
  const label=document.createElement('label');label.className='pickup-option';
  const input=document.createElement('input');input.type='radio';input.name='pickup-'+index;input.value=value;input.disabled=true;
  label.append(input,document.createTextNode(value));options.append(label);
 });
 const photos=document.createElement('div');photos.className='grid site-photos';
 for(const [phase,label] of [['before','รูปก่อนทำ'],['after','รูปหลังทำ']]){
  const wrap=document.createElement('label');wrap.textContent=label;
  const picker=document.createElement('input');picker.type='file';picker.accept='image/*';picker.name='photo-'+index+'-'+phase;picker.disabled=true;
  wrap.append(picker);photos.append(wrap);
 }
 row.append(options,photos);id('pickup-sites').append(row);return row;
});
function group(key,visible){const e=id(key);e.hidden=!visible;e.querySelectorAll('input,textarea,select').forEach(n=>n.disabled=!visible);}
function adjust(){
 const t=chosen('type'), multi=t==='clean', sites=[...f.querySelectorAll('[name="sites"]')];
 group('singleSite',!multi); requireChoice('site',!multi);
 group('multiSite',multi);
 sites[0].setCustomValidity(multi&&!sites.some(n=>n.checked)?'เลือกจุดที่ทำความสะอาดอย่างน้อย 1 จุด':'');
 const selected=new Set(multi?sites.filter(n=>n.checked).map(n=>n.value):[chosen('site')]);
 let hasPickupRow=false;
 pickupRows.forEach((row,index)=>{
  const show=selected.has(siteChoices[index].value);
  hasPickupRow||=show;
  row.hidden=!show;row.querySelectorAll('input').forEach(n=>n.disabled=!show);
 });
 id('municipality').hidden=!hasPickupRow;
 const inspect=t!=='clean', clean=t==='clean'||t==='both';
 group('inspection',inspect); labels.forEach((_,i)=>requireChoice('check'+i,inspect));
 group('cleaning-section',clean);requireChoice('cleaning',clean);
 const reason=clean&&['เก็บกวาดหรือทำความสะอาดบางส่วน','ยังไม่ได้ทำ'].includes(chosen('cleaning'));group('reason',reason);get('reason').required=reason;
 const follow=t==='followup';group('previous',follow);get('previous').required=follow;
 const issue=inspect&&labels.some((_,i)=>chosen('check'+i)==='พบปัญหา'), fix=follow||issue;
 group('correction',fix);
 const statusClosed=choices.status.find(n=>n.value==='closed'), mayClose=follow&&!issue;
 if(!mayClose&&statusClosed.checked)statusClosed.checked=false;
 statusClosed.disabled=!fix||!mayClose;statusClosed.closest('label').hidden=!mayClose;
 ['action','owner'].forEach(n=>get(n).required=fix);requireChoice('status',fix);
 const open=fix&&chosen('status')==='open', closed=fix&&chosen('status')==='closed';
 group('due',open);get('due').required=open;group('closed',closed);group('checkedBy',closed);get('closed').required=closed;get('checkedBy').required=closed;

}
function bangkokDate() {
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(part=>[part.type,part.value]));
 return parts.year+'-'+parts.month+'-'+parts.day;
}
const workDate=get('workDate');let dateEdited=false;
function setDefaultDate(){if(!dateEdited)workDate.value=bangkokDate();}
workDate.addEventListener('input',()=>{dateEdited=true;});
window.addEventListener('pageshow',setDefaultDate);
window.addEventListener('focus',setDefaultDate);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)setDefaultDate();});
setDefaultDate();
f.addEventListener('input',adjust);f.addEventListener('change',adjust);adjust();

const save=id('save'),statusBox=id('save-status');
let requestId=crypto.randomUUID(),saving=false,finished=false;
const accessStatus=id('access-status'),retryAccess=id('retry-access'),connection=id('connection');
const staffField=get('staff'),staffNote=id('staff-account-note');
let accessProof='',checkedEndpoint='',verifying=false;
function messageFor(error){
 return ({
  CONNECT_TIMEOUT:'เชื่อมต่อบัญชีมหิดลไม่ได้ ลองลงชื่อเข้าใช้ Google ด้วยบัญชีมหิดล แล้วกดตรวจบัญชีอีกครั้ง',
  ACTION_DENIED:'ฟอร์มนี้ยังไม่ได้เปิดให้บันทึก กรุณาแจ้งผู้ดูแล',
  OUTCOME_UNCERTAIN:'ยังยืนยันการบันทึกไม่ได้ กรุณาลองส่งรายการเดิมโดยไม่แก้ข้อมูล',
 })[error?.code]||error?.message||'ส่งไม่สำเร็จ กรุณาลองอีกครั้ง';
}
function updateSave(){save.disabled=!accessProof||!staffField.value||saving||finished;}
function clearStaff(){staffField.value='';staffNote.hidden=true;staffNote.textContent='';}
async function verifyAccount(){
 if(verifying||saving||finished)return;
 verifying=true;accessProof='';checkedEndpoint='';clearStaff();updateSave();
 connection.hidden=false;accessStatus.textContent='กำลังตรวจบัญชีมหิดล…';retryAccess.hidden=true;
 try{
  const api=window.UnifiedApi,endpoint=api.endpoint();
  const r=await api.request({action:'wastePointFormAccess',draftId:requestId},endpoint,20000);
  if(r?.authorized!==true||r.version!==3||!(/^[a-f0-9]{64}$/.test(r.accountProof))||
    typeof r.staffName!=='string'||!r.staffName.trim()||r.staffName.length>120||
    !['directory','verified-email'].includes(r.staffSource))throw Error('ยังยืนยันบัญชีมหิดลไม่ได้ กรุณาตรวจอีกครั้ง');
  staffField.value=r.staffName;
  if(r.staffSource==='verified-email'){
   staffNote.textContent='ไม่พบชื่อในรายชื่อบุคลากร แสดงอีเมลมหิดลที่ลงชื่อเข้าใช้';
   staffNote.hidden=false;
  }
  accessProof=r.accountProof;checkedEndpoint=endpoint;connection.hidden=true;
 }catch(error){
  accessStatus.textContent=messageFor(error);retryAccess.hidden=false;
 }finally{
  verifying=false;updateSave();
 }
}
retryAccess.addEventListener('click',()=>void verifyAccount());
void verifyAccount();
function send(payload){
 const api=window.UnifiedApi;
 return api.request({action:'wastePointFormSubmit',accountProof:accessProof,payload},checkedEndpoint,120000);
}
f.addEventListener('submit',async ev=>{
 ev.preventDefault();if(saving||finished||!accessProof)return;
 adjust();if(!f.reportValidity())return;
 const data=new FormData(f),pairs=Object.fromEntries(data.entries()), names=data.has('sites')?data.getAll('sites'):[data.get('site')];
 const selected=names.map(name=>siteChoices.findIndex(x=>x.value===name));
 const body={...pairs,requestId,payloadVersion:2,sites:[],checks:labels.map((_,i)=>data.get('check'+i)||'')};
 for (const key of Object.keys(body))if(key.startsWith('pickup-')||key.startsWith('photo-')||/^check[0-5]$/.test(key)||key==='site'||key==='staff')delete body[key];
 saving=true;save.disabled=true;f.setAttribute('aria-busy','true');statusBox.textContent='กำลังบันทึก…';
 const lockControls=[...f.querySelectorAll('input,textarea,button')].filter(el=>!el.disabled);lockControls.forEach(el=>el.disabled=true);
 try{
   let photoCount=0;
   for(const i of selected){
    const site={id:Number(siteChoices[i].value.split(' ')[0]),pickup:data.get('pickup-'+i)||'',before:null,after:null};
    for(const [phase,label] of [['before','รูปก่อนทำ'],['after','รูปหลังทำ']]){
     const file=data.get('photo-'+i+'-'+phase);
     if(!file?.size)continue;
     try{site[phase]=await HubFormPhoto.read(file);photoCount++;}
     catch(error){throw Error(siteChoices[i].value+' · '+label+': '+messageFor(error));}
    }
    body.sites.push(site);
   }
   const receipt=await send(body);
   if(!receipt?.ok||receipt.siteCount!==body.sites.length||receipt.photoCount!==photoCount||!/^WP-[0-9a-f]{32}$/.test(receipt.id))throw Error('ยังยืนยันการบันทึกไม่ได้ ลองส่งซ้ำโดยไม่แก้ข้อมูล');
   finished=true;statusBox.textContent='บันทึกแล้ว '+receipt.siteCount+' จุด · เลขบันทึก '+receipt.id;
   const next=document.createElement('button');next.type='button';next.textContent='เริ่มบันทึกใหม่';next.addEventListener('click',()=>{
     f.reset();finished=false;requestId=crypto.randomUUID();dateEdited=false;setDefaultDate();lockControls.forEach(el=>el.disabled=false);adjust();statusBox.textContent='';next.remove();void verifyAccount();f.querySelector('input:not([disabled])')?.focus();
   });statusBox.after(next);next.focus();
 }catch(error){
  statusBox.textContent=String(messageFor(error)).replace(/^Error:\s*/,'');
  if(['WASTE_POINT_SIGNIN','WASTE_POINT_ACCOUNT_CHANGED','CONFIG_CHANGED'].includes(error?.code)){
   accessProof='';checkedEndpoint='';clearStaff();connection.hidden=false;
   accessStatus.textContent=messageFor(error);retryAccess.hidden=false;
  }
 }
 finally{
  saving=false;f.removeAttribute('aria-busy');
  if(!finished){lockControls.forEach(el=>el.disabled=false);adjust();updateSave();}
 }
});
