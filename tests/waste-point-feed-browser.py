"""Two separate browser contexts sharing only a synthetic backend."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright,expect
import os,re
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*a): pass
srv=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(Path.cwd())))
Thread(target=srv.serve_forever,daemon=True).start()
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/tmp/chromium'))
 worker=b.new_context(viewport={'width':360,'height':900}); reviewer=b.new_context(viewport={'width':360,'height':900})
 completed=[]; deliveries=[]; errors=[]; ports=[]
 token='WP-'+'a'*32
 def bind(ctx,kind):
  ctx.route('https://**/*',lambda r:r.abort())
  ctx.route('**/relay.js?*',lambda r:r.fulfill(content_type='application/javascript',body='window.WastePointRelay={request:async msg=>window.mockRequest(msg)}'))
  def request(source,msg):
   action=msg['action']
   if action=='wastePointFormAccess':return {'authorized':True,'version':3,'staffName':kind,'accountProof':'a'*64}
   if action=='wastePointReviewFeed':
    assert kind=='reviewer'
    return {'allowed':True,'day':'2026-12-23','items':completed}
   if action=='wastePointOriginalSubmit':
    assert kind=='worker'
    completed.extend([{'id':token,'site':s['id'],'time':'05:00'} for s in msg['payload']['sites']])
    return {'ok':True,'id':token,'siteCount':len(completed),'photoCount':0}
   if action=='wastePointReviewRead':
    deliveries.append((kind,msg['id'],msg['site']))
    return {'role':'inspect','base':{'id':msg['id'],'site':msg['site'],'location':'จุดทดสอบ','date':'2026-12-23','time':'05:00','operator':'คนล้าง'},'state':{'stage':0,'unit':False,'work':False,'canInspect':True,'label':'รอตรวจหลังล้าง'},'history':[]}
   assert False,action
  ctx.expose_binding('mockRequest',request)
  pg=ctx.new_page();pg.on('pageerror',lambda e:errors.append(str(e)));pg.goto(f'http://127.0.0.1:{srv.server_port}/modules/waste-point-cleaning/index.html');return pg
 x=bind(worker,'worker'); y=bind(reviewer,'reviewer')
 y.locator('#wp-open-review').click()
 expect(y.locator('#wp-feed-status')).to_contain_text('ยังไม่มี')
 x.locator('#stationListGroup button').nth(0).click();x.locator('#stationListGroup button').nth(1).click()
 x.locator('#wp-next').click();x.locator('#workTime').fill('05:00')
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
 assert not errors,errors
 print('Two separate browser sessions: worker saves, checker sees two new completed points and opens correct receipt/site.')
