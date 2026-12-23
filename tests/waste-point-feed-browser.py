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
    completed.extend([{'id':token,'site':s['id'],'time':'05:00'} for s in msg['payload']['sites']])
    return {'ok':True,'id':token,'siteCount':len(completed),'photoCount':0}
   if action in ['wastePointReviewRead','wastePointReviewCommit']:
    data=msg.get('payload',msg);role='inspect' if kind=='reviewer' else kind
    if action=='wastePointReviewRead':deliveries.append((kind,data['id'],data['site']))
    elif kind=='reviewer':
     assert data['stage']==0 and data['reviewStart']=='06:10' and data['reviewEnd']=='06:20' and len(data['checklist'])==9 and data['inspectionPhoto']['mimeType']=='image/jpeg'
     entries.append({'event':'inspect','at':'2026-12-23 06:22','result':'ผ่าน','audit':{'reviewDate':data['reviewDate'],'reviewStart':data['reviewStart'],'reviewEnd':data['reviewEnd'],'checklist':data['checklist'],'photo':'https://drive.google.com/file/d/test-fixture-photo/view'}})
    else:
     assert data['action']==kind and data['stage']==1
     entries.append({'event':kind,'at':'2026-12-23 06:30'})
    checks=any(e['event']=='inspect' for e in entries)
    unit=any(e['event']=='unit' for e in entries);work=any(e['event']=='work' for e in entries)
    steps=[{'stage':0,'event':'wash','unit':True,'work':True}]
    if checks:steps.append({'stage':1,'event':'inspect','unit':unit,'work':work})
    return {'role':role,'base':{'id':data['id'],'site':data['site'],'location':'จุดทดสอบ','date':'2026-12-23','time':'05:00','washStart':'05:00','washEnd':'05:30','operator':'คนล้าง'},'state':{'stage':int(checks),'steps':steps,'unit':unit,'work':work,'canInspect':not checks,'label':'ผ่านและรับทราบครบ' if unit and work else 'รอตรวจหลังล้าง' if not checks else 'ตรวจผ่าน · ยังมีขั้นที่รอรับทราบ'},'history':entries}
   assert False,action
  ctx.expose_binding('mockRequest',request)
  pg=ctx.new_page();pg.on('pageerror',lambda e:errors.append(str(e)));pg.goto(f'http://127.0.0.1:{srv.server_port}/modules/waste-point-cleaning/'+('lead.html' if kind in ['unit','work'] else 'index.html'));return pg
 x=bind(worker,'worker'); y=bind(reviewer,'reviewer')
 y.locator('#wp-open-review').click()
 expect(y.locator('#wp-feed-status')).to_contain_text('ยังไม่มี')
 x.locator('#stationListGroup button').nth(0).click();x.locator('#stationListGroup button').nth(1).click()
 x.locator('#wp-next').click();x.locator('#workTime').fill('05:00');x.locator('#workEndTime').fill('05:30')
 x.get_by_role('button',name='ล้างทำความสะอาดแล้ว',exact=True).click();x.locator('#submitBtn').click()
 expect(x.locator('#wp-receipt')).to_contain_text(token)
 expect(y.locator('#wp-feed-alert')).to_have_text('มีรายงานล้างเสร็จใหม่ 2 จุด',timeout=12000)
 expect(y.locator('#wp-feed-list button')).to_have_count(2)
 y.locator('#wp-feed-list button').nth(1).click()
 expect(y.locator('#wpr-status')).to_have_text('รอตรวจหลังล้าง')
 expect(y.locator('#wpr-id')).to_have_value(token)
 assert deliveries==[('reviewer',token,4)],deliveries
 y.locator('#wp-feed-refresh').click()
 expect(y.locator('#wp-feed-alert')).not_to_be_visible()
 assert y.get_by_role('link',name='ดูการปฏิบัติงาน').get_attribute('href')=='lead.html'
 for sel in y.locator('#wpr-audit-items select').all(): sel.select_option('ผ่าน')
 y.locator('[name=reviewDate]').fill('2026-12-23');y.locator('[name=reviewStart]').fill('06:10');y.locator('[name=reviewEnd]').fill('06:20')
 buffer=io.BytesIO();Image.new('RGB',(32,32),'blue').save(buffer,format='PNG')
 y.locator('#wpr-inspection-photo').set_input_files({'name':'photo.png','mimeType':'image/png','buffer':buffer.getvalue()})
 y.get_by_role('button',name='บันทึกผลตรวจ',exact=True).click()
 expect(y.locator('#wpr-case-state')).to_contain_text('ตรวจผ่าน')
 for kind, caption in [('unit','หัวหน้าหน่วย'),('work','หัวหน้างาน')]:
  h=bind(b.new_context(viewport={'width':360,'height':900}),kind)
  expect(h.get_by_role('heading',name='ดูการปฏิบัติงาน',exact=True)).to_be_visible()
  assert h.locator('#wpr-check').count()==0
  h.locator('#wp-feed-list button').nth(1).click()
  expect(h.locator('#wpr-wash-times')).to_contain_text('05:30')
  expect(h.locator('#wpr-history')).to_contain_text('ตรวจเสร็จ 06:20')
  expect(h.get_by_role('link',name='เปิดรูปหลักฐานการตรวจ')).to_have_attribute('href',re.compile('drive.google.com'))
  expect(h.locator('#wpr-ack')).to_contain_text(caption)
  h.locator('#wpr-ack').click()
  expect(h.locator('#wpr-ack-'+kind+'-status')).to_contain_text('รับทราบล่าสุด 2026-12-23 06:30')
  expect(h.locator('#wpr-case-state')).to_contain_text('ตรวจผ่าน' if kind=='unit' else 'ผ่านและรับทราบครบ')
 assert not errors,errors
 print('Mobile flow: separate worker, reviewer and each head; notification to exact case, inspection photo, four times and individual acknowledgement.')
