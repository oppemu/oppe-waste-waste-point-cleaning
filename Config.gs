const FOOD_QA_POINTS = Object.freeze(["หอพักศึกษา 10","คณะสิ่งแวดล้อม","ศูนย์การเรียนรู้ MLC","คณะสังคม","สำนักงานอธิการบดี OP","กองกายภาพ","คณะพยาบาล","งานจราจร","วิทยาศาสตร์","หอประชุมมหิดลสิทธาคาร"]);
const FOOD_QA_HEADERS = Object.freeze(["ชุดทดสอบ","เวลาทดสอบ","บัญชีผู้ทดสอบ","วันที่เก็บ","จำนวนจุด","น้ำหนักรวม (กก.)","จำนวนถังรวม","รายละเอียดรายจุดและผู้ร่วมงาน (JSON ทดสอบ)"]);
function foodQaTarget_(){ const s=PropertiesService.getScriptProperties(), bookId=s.getProperty('QA_WORKBOOK_ID'), tabId=s.getProperty('QA_SHEET_ID'); if(!bookId || !/^\d+$/.test(tabId||''))throw Error('QA_CONFIG_REQUIRED'); return {bookId,tabId:Number(tabId)}; }

