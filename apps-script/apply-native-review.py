"""Prepare exact targeted patches on a read-only export of the existing project.
Run locally with a separate output directory. This never edits or deploys live GAS.
"""
from pathlib import Path
from shutil import copy2
import sys

def once(s, old, new):
    if s.count(old) != 1:
        raise ValueError('Stop: expected exactly one original block: ' + old[:95])
    return s.replace(old, new, 1)

def patch_main(s):
    s=once(s,"      case 'wastePointFormAccess':\n      case 'wastePointFormSubmit': {", """      case 'wastePointReviewFeed': return {ok:true,result:wpReviewFeed()};
      case 'wastePointReviewRead': return {ok:true,result:wpReviewRead(request.id,request.site)};
      case 'wastePointReviewCommit': return {ok:true,result:wpReviewCommit(request.payload)};
      case 'wastePointFormAccess':
      case 'wastePointOriginalSubmit':
      case 'wastePointFormSubmit': {""")
    return once(s,"        return {ok:true,result:submitWastePoint(request.payload)};", """        if(request.action==='wastePointOriginalSubmit' && (request.payload.type!=='clean'||!wpValidTime_(request.payload.workTime)||(request.payload.cleaning==='ล้างทำความสะอาดแล้ว'&&!wpValidTime_(request.payload.workEndTime))||(request.payload.workEndTime&&(!wpValidTime_(request.payload.workEndTime)||request.payload.workEndTime<request.payload.workTime))||!Array.isArray(request.payload.originalCrew)||!Array.isArray(request.payload.sites)||!request.payload.sites.every(site=>site&&site.original)))unifiedFail_('WASTE_POINT_REQUEST','รายละเอียดจุดไม่ถูกต้อง');
        // Legacy clients cannot set the fields used by the original public form's authenticated route.
        const payload=request.action==='wastePointOriginalSubmit'?request.payload:{...request.payload,originalCrew:null,sites:Array.isArray(request.payload.sites)?request.payload.sites.map(s=>s&&({...s,original:null})):request.payload.sites};
        const receipt=submitWastePoint(payload);
        try { wpReviewPublish_(payload,receipt); } catch(e) {
          console.error('Waste point notice failed after confirmed save: '+String(e?.message||e));
          return {ok:true,result:{...receipt,noticeQueued:false}};
        }
        return {ok:true,result:receipt};""")

def patch_point(s):
    s=once(s,"seen.add(s.id);return {id:s.id,pickup:s.pickup||''};","seen.add(s.id);return {id:s.id,pickup:s.pickup||'',...(p.type==='clean'&&s.original!=null&&p.originalCrew!=null?{original:wpOriginalSite_(s,p.originalCrew,p.workTime,p.workEndTime,p.workNotes)}:{})};")
    s=once(s,"s.pickup,p.staff,...p.checks,p.cleaning","s.pickup,p.staff,...wpOriginalChecks_(s,p.checks),p.cleaning")
    return once(s,"images.after||'',p.evidence].map(wastePointSheetText_)","images.after||'',wpOriginalEvidence_(s,p.evidence)].map(wastePointSheetText_)")

def main():
    src,out=map(Path,sys.argv[1:])
    if src.resolve()==out.resolve():raise ValueError('Use a separate output directory')
    files = {'ระบบหลักและรับข้อมูล.gs':patch_main,'WastePoint.gs':patch_point}
    content={name:patch((src/name).read_text()) for name,patch in files.items()}
    out.mkdir(parents=True,exist_ok=True)
    for name,value in content.items():(out/name).write_text(value)
    copy2(Path(__file__).with_name('WastePointReview.gs'),out/'WastePointReview.gs')
if __name__=='__main__':main()
