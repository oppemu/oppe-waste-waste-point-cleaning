"""Synthetic, local-only Chromium test; no Google or live data."""
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from threading import Thread
from playwright.sync_api import sync_playwright
fragment = Path('apps-script/WastePointReview.html').read_text()
mock = """
<script>
const state={stage:0, canInspect:true, unit:true, work:true,label:'รอตรวจหลังล้าง'};
const base={id:'WP-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',site:2,location:'จุดทดสอบ',date:'2026-12-22',time:'05:00',operator:'ข้อมูลจำลอง',photo:'javascript:alert(1)'};
window.__error = '';
window.google={script:{run:{withSuccessHandler(ok){return {withFailureHandler(fail){return {
  wpReviewRead(id,site){ if(id===base.id && site===2)ok({base,state,role:'inspect',history:[]}); else fail(new Error('ไม่พบรายการ')); },
  wpReviewCommit(p){
    if(p.notes.length===0&&p.result==='ต้องแก้ไข') return fail(new Error('กรอกข้อเสนอแนะ'));
    ok({base,state:{...state,stage:1,canInspect:false,label:'พบปัญหา · รอหัวหน้ารับทราบ'},role:'inspect',history:[{at:'เวลาเทส',event:'inspect',method:p.method,result:p.result,notes:p.notes}]});
  }
};}};}}}};
</script>
"""
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.end_headers()
        self.wfile.write(('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><html lang="th">'+mock+fragment+'</html>').encode())
    def log_message(self,*args): pass
server=HTTPServer(('127.0.0.1',0),Handler)
Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=__import__('os').environ.get('CHROMIUM_PATH'))
    for width in [360,1280]:
        page=browser.new_page(viewport={'width':width,'height':850})
        errors=[]
        page.on('pageerror',lambda error: errors.append(str(error)))
        page.goto(f'http://127.0.0.1:{server.server_port}')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.evaluate("document.dispatchEvent(new CustomEvent('wp-wash-saved',{detail:{id:'WP-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',sites:[{id:2}]}}))")
        page.get_by_role('button',name='เปิดรายการ').click()
        assert page.get_by_text('จุด 2 · จุดทดสอบ').is_visible()
        assert not page.get_by_text('เปิดรูปหลังล้าง').is_visible()
        page.get_by_label('ผลตรวจ').select_option('ต้องแก้ไข')
        page.get_by_label('ผู้รับผิดชอบแก้ไข').fill('ช่างทดสอบ')
        page.get_by_label('กำหนดแก้ไขเสร็จ').fill('2026-12-23')
        page.get_by_role('button',name='บันทึกผลตรวจ').click()
        assert page.get_by_text('กรอกข้อเสนอแนะ',exact=True).is_visible()
        page.get_by_label('ข้อสังเกตหรือข้อเสนอแนะ').fill('ประตูชำรุด')
        page.get_by_role('button',name='บันทึกผลตรวจ').click()
        assert page.get_by_text('พบปัญหา · รอหัวหน้ารับทราบ',exact=True).is_visible()
        assert page.get_by_text('ประตูชำรุด',exact=False).is_visible()
        assert not errors, errors
        page.close()
print('Chromium browser workflow passed at 360 px and 1280 px')
