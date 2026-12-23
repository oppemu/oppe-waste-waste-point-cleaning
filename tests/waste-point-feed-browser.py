"""Two separate browser contexts sharing only a synthetic backend."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright,expect
import os,re,io
from PIL import Image
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*a): pass
srv=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(Path.cwd())))
Thread(target=srv.serve_forever,daemon=True).start()
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/tmp/chromium'))
 worker=b.new_context(viewport={'width':360,'height':900}); reviewer=b.new_context(viewport={'width':360,'height':900})
 completed=[]; deliveries=[]; errors=[]; entries=[]
 token='WP-'+'a'*32
 def bind(ctx,kind):
  ctx.route('https://**/*',lambda r:r.abort())
  ctx.route('**/relay.js?*',lambda r:r.fulfill(content_type='application/javascript',body='window.WastePointRelay={request:async msg=>window.mockRequest(msg)}'))
  def request(source,msg):
   action=msg['action']
   if action=='wastePointFormAccess':return {'authorized':True,'version':3,'staffName':kind,'accountProof':'a'*64}
   if action=='wastePointReviewFeed':
    assert kind in ['reviewer','unit','work']
    return {'allowed':True,'role':'inspect' if kind=='reviewer' else kind,'day':'2026-12-23','items':completed}
   if action=='wastePointOriginalSubmit':
    assert kind=='worker'
    completed.extend([{'id':token,'site':s['id'],'time':'05:30','version':0,'status':'รอตรวจหลังล้าง'} for s in msg['payload']['sites']])
    return {'ok':True,'id':token,'siteCount':len(completed),'photoCount':0}
   if action in ['wastePointReviewRead','wastePointReviewCommit']:
    data=msg.get('payload',msg);role='inspect' if kind=='reviewer' else kind
    if action=='wastePointReviewRead':deliveries.append((kind,data['id'],data['site']))
    elif kind=='reviewer':
     assert data['stage']==0 and data['reviewStart']=='06:10' and data['reviewEnd']=='06:20' and len(data['checklist'])==9 and data['inspectionPhoto']['mimeType']=='image/jpeg'
     entries.append({'stage':1,'event':'inspect','actor':'คนตรวจทดสอบ','at':'2026-12-23 06:22','result':'ผ่าน','audit':{'reviewDate':data['reviewDate'],'reviewStart':data['reviewStart'],'reviewEnd':data['reviewEnd'],'checklist':data['checklist'],'photo':'https://drive.google.com/file/d/test-fixture-photo/view'}})
    else:
     assert data['action']==kind and data['stage']==1
     entries.append({'stage':1,'event':kind,'at':'2026-12-23 06:30'})
    if action=='wastePointReviewCommit':
     item=next(i for i in completed if i['id']==data['id'] and i['site']==data['site'])
     item.update({'version':item['version']+1,'reviewEnd':'06:20','status':'ตรวจเสร็จ · ผ่าน'})
    checks=any(e['event']=='inspect' for e in entries)
    unit=any(e['event']=='unit' for e in entries);work=any(e['event']=='work' for e in entries)
    steps=[{'stage':0,'event':'wash','unit':True,'work':True}]
    if checks:steps.append({'stage':1,'event':'inspect','unit':unit,'work':work})
    return {'role':role,'base':{'id':data['id'],'site':data['site'],'location':'จุดทดสอบ','washDetails':'ล้างพื้นและราง','date':'2026-12-23','time':'05:00','washStart':'05:00','washEnd':'05:30','operator':'คนล้าง'},'state':{'stage':int(checks),'steps':steps,'unit':unit,'work':work,'canInspect':not checks,'label':'ตรวจเสร็จ · ผ่าน' if checks else 'รอตรวจหลังล้าง'},'history':entries}
   assert False,action
  ctx.expose_binding('mockRequest',request)
  pg=ctx.new_page();pg.on('pageerror',lambda e:errors.append(str(e)));pg.goto(f'http://127.0.0.1:{srv.server_port}/modules/waste-point-cleaning/'+({'unit':'lead.html','work':'lead.html','reviewer':'review.html','worker':'index.html'}[kind]));return pg
 x=bind(worker,'worker'); y=bind(reviewer,'reviewer')
 expect(y.locator('#wp-feed-status')).to_contain_text('ยังไม่มี')
 x.locator('#stationListGroup button').nth(0).click();x.locator('#stationListGroup button').nth(1).click()
 x.locator('#wp-next').click();x.locator('#workTime').fill('05:00');x.locator('#workEndTime').fill('05:30')
 x.get_by_role('button',name='ล้างทำความสะอาดแล้ว',exact=True).click();x.locator('#submitBtn').click()
 expect(x.locator('#wp-receipt')).to_contain_text(token)
 expect(y.locator('#wp-feed-alert')).to_have_text('มีรายงานงานล้างใหม่ 2 รายการ',timeout=12000)
 expect(y.locator('#wp-feed-list a')).to_have_count(2)
 y.locator('#wp-feed-list a').nth(1).click()
 expect(y.locator('#wpr-status')).to_have_text('รอตรวจหลังล้าง')
 expect(y.locator('#wpr-id')).to_have_value(token)
 assert deliveries==[('reviewer',token,4)],deliveries
 assert y.locator('#wp-feed-refresh').count()==0
 expect(y.locator('#wp-feed-alert')).not_to_be_visible()
 h=bind(b.new_context(viewport={'width':360,'height':900}),'unit')
 k=bind(b.new_context(viewport={'width':360,'height':900}),'work')
 for head in [h,k]:
  expect(head.get_by_role('heading',name='ดูการปฏิบัติงาน',exact=True)).to_be_visible()
  assert head.locator('#wpr-check').count()==0
  head.locator('#wp-feed-list button').nth(1).click()
  expect(head.locator('#wpr-wash-times')).to_contain_text('05:30')
  expect(head.locator('#wpr-wash-detail')).to_contain_text('ล้างพื้นและราง')
  expect(head.locator('#wpr-case-state')).to_have_text('รอตรวจหลังล้าง')
  expect(head.locator('#wpr-ack')).not_to_be_visible()
 for sel in y.locator('#wpr-audit-items select').all(): sel.select_option('ผ่าน')
 y.locator('[name=reviewDate]').fill('2026-12-23');y.locator('[name=reviewStart]').fill('06:10');y.locator('[name=reviewEnd]').fill('06:20')
 buffer=io.BytesIO();Image.new('RGB',(32,32),'blue').save(buffer,format='PNG')
 y.locator('#wpr-inspection-photo').set_input_files({'name':'photo.png','mimeType':'image/png','buffer':buffer.getvalue()})
 y.get_by_role('button',name='บันทึกผลตรวจ',exact=True).click()
 expect(y.locator('#wpr-case-state')).to_contain_text('ตรวจเสร็จ')
 for head, role, text in [(h,'unit','หัวหน้าหน่วย'),(k,'work','หัวหน้างาน')]:
  expect(head.locator('#wpr-history')).to_contain_text('ตรวจเสร็จ 06:20',timeout=12000)
  expect(head.locator('#wpr-history')).to_contain_text('คนตรวจทดสอบ')
  expect(head.get_by_role('link',name='เปิดรูปหลักฐานการตรวจ')).to_have_attribute('href',re.compile('drive.google.com'))
  expect(head.locator('#wpr-ack')).to_contain_text(text)
 h.locator('#wpr-ack').click()
 expect(h.locator('#wpr-ack-unit-status')).to_contain_text('รับทราบแล้ว')
 expect(h.locator('#wpr-ack-work-status')).to_contain_text('ยังไม่รับทราบ')
 expect(h.locator('#wpr-case-state')).to_have_text('ตรวจเสร็จ · ผ่าน')
 expect(k.locator('#wpr-ack-unit-status')).to_contain_text('รับทราบแล้ว',timeout=12000)
 assert not errors,errors
 print('Three separate URLs on mobile: heads see wash but cannot acknowledge before inspection; confirmed results and independent acknowledgements refresh automatically.')
