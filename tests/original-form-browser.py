"""Test the original GitHub form layout and handoff with synthetic backend only."""
import os,io
from PIL import Image
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright, expect
mock = """
const photo = 'javascript:never()';
const record='WP-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
let firstAttempt, attempt=0;
window.WastePointRelay={request: async msg=>{
 if(msg.action==='wastePointFormAccess')return {
  authorized:true,version:3,staffName:'ผู้ทดสอบ',accountProof:'a'.repeat(64)};
 if(msg.action==='wastePointOriginalSubmit'){
  const {payload:p,accountProof}=msg;
  if(p.sites.length!==2||p.sites[0].id!==2||p.sites[1].id!==4||
     p.sites[0].original.overflow!=='ขยะล้นถัง'||p.sites[0].original.water!=='มีน้ำขัง'||
     p.sites[0].pickup!=='เก็บ'||accountProof!=='a'.repeat(64))throw Error('wrong original data');
  const photos=p.sites.flatMap(s=>[s.before,s.after]);
  if(photos.length!==4||photos.some(x=>x?.mimeType!=='image/jpeg'||!(x.base64.length>40&&x.base64.length<=75100)))throw Error('photo payload omitted or invalid');
  if(new Set(photos.map(x=>x.base64)).size!==4)throw Error('photos reused across points');
  if(attempt++===0){firstAttempt=p.requestId;throw Error('จำลองเน็ตหลุด');}
  if(p.requestId!==firstAttempt)throw Error('duplicate request id');
  return {ok:true,id:record,siteCount:2,photoCount:4};
 }
 if(msg.action==='wastePointReviewRead'){
   if(msg.id!==record||msg.site!==2)throw Error('different source record');
   return {role:'inspect',base:{id:record,site:2,location:'วงเวียนทางออกประตู 6',date:'2026-12-22',time:'05:00',operator:'ข้อมูลจำลอง',photo},state:{stage:0,unit:true,work:true,canInspect:true,label:'รอตรวจหลังล้าง'},history:[]};
 }
 throw Error('unexpected request');
}};
"""
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),partial(Quiet,directory=str(Path.cwd())))
Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as p:
    binary=os.environ.get('CHROMIUM_PATH')
    browser=p.chromium.launch(**({'executable_path':binary} if binary else {}))
    for width in (360,1280):
        page=browser.new_page(viewport={'width':width,'height':900})
        errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.route('https://**/*',lambda route:route.abort())
        page.route('**/relay.js?*',lambda route:route.fulfill(content_type='application/javascript',body=mock))
        page.goto(f'http://127.0.0.1:{server.server_port}/modules/waste-point-cleaning/index.html')
        expect(page.locator('#wp-field-picker')).to_be_visible()
        expect(page.locator('#wp-field-detail')).not_to_be_visible()
        expect(page.locator('#wpr')).not_to_be_visible()
        expect(page.locator('#wp-next')).to_be_disabled()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.get_by_role('button',name='2 วงเวียนทางออกประตู 6',exact=True).click()
        page.get_by_role('button',name='4 หน้ากองกายภาพและสิ่งแวดล้อม',exact=True).click()
        expect(page.locator('#wp-count')).to_have_text('เลือกแล้ว 2 จุด')
        page.locator('#wp-next').click()
        expect(page.get_by_text('พร้อมบันทึก')).to_be_visible()
        expect(page.locator('#operatorName')).to_have_value('ผู้ทดสอบ')
        zone=page.locator('.station-detail-card').first
        zone.get_by_role('button',name='เก็บ',exact=True).click()
        zone.get_by_role('button',name='ขยะล้นถัง',exact=True).click()
        zone.get_by_role('button',name='มีน้ำขัง',exact=True).click()
        expect(zone.get_by_text('รูปภาพก่อนทำ',exact=True)).to_be_visible()
        expect(zone.get_by_text('รูปภาพหลังทำ',exact=True)).to_be_visible()
        for i,color in enumerate(['red','green','blue','yellow']):
            buffer=io.BytesIO()
            Image.new('RGB',(32,32),color).save(buffer,format='PNG')
            page.locator('.station-detail-card input[type=file]').nth(i).set_input_files({'name':f'fixture-{i}.png','mimeType':'image/png','buffer':buffer.getvalue()})
        expect(page.get_by_text('แนบแล้ว',exact=False)).to_have_count(4)
        page.locator('#wp-back').click()
        expect(page.locator('#wp-count')).to_have_text('เลือกแล้ว 2 จุด')
        page.locator('#wp-next').click()
        expect(page.get_by_text('แนบแล้ว',exact=False)).to_have_count(4)
        page.locator('#wp-open-review').click()
        expect(page.locator('#wasteStationForm')).not_to_be_visible()
        expect(page.locator('#wpr-find')).not_to_be_visible()
        page.locator('#wp-open-field').click()
        expect(page.get_by_text('แนบแล้ว',exact=False)).to_have_count(4)
        page.locator('#workTime').fill('05:00')
        page.locator('#workEndTime').fill('05:30')
        page.get_by_role('button',name='ล้างทำความสะอาดแล้ว',exact=True).click()
        page.get_by_role('button',name='บันทึกข้อมูล',exact=True).click()
        expect(page.locator('#wp-save-status')).to_contain_text('จำลองเน็ตหลุด')
        expect(page.locator('#successPopup')).not_to_be_visible()
        page.get_by_role('button',name='บันทึกข้อมูล',exact=True).click()
        expect(page.locator('#wp-receipt')).to_contain_text('WP-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')
        page.locator('#successPopup .popup-content').click()
        expect(page.locator('#wpr-id')).to_have_value('WP-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')
        page.locator('#wp-open-review').click()
        page.locator('#wp-review-points').get_by_role('button',name='2 วงเวียนทางออกประตู 6',exact=True).click()
        expect(page.locator('#wp-review-point-label')).to_contain_text('วงเวียนทางออกประตู 6')
        page.get_by_role('button',name='เปิดรายการ').click()
        expect(page.locator('#wpr-case-state')).to_have_text('รอตรวจหลังล้าง')
        expect(page.locator('#wpr-check')).to_be_visible()
        expect(page.locator("#wpr-ack-unit-status")).to_have_text("หัวหน้าหน่วย · รับทราบครบแล้ว")
        expect(page.locator("#wpr-ack-work-status")).to_have_text("หัวหน้างาน · รับทราบครบแล้ว")
        expect(page.locator('#wpr-photo')).not_to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert not errors,errors
        page.close()
print('Original form: preserved controls, failure/retry, receipt and same-record handoff at 360px and 1280px.')
