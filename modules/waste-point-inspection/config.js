window.APP_CONFIG = {
  endpointUrl: 'https://script.google.com/a/macros/mahidol.ac.th/s/AKfycbxree4NENfgmvwR5ins1_AEEEg0YOlGd0x_BDHaXCgf-WLgG9ogqKiD3XoGwnIl-r4Y7w/exec',
  testMode: new URLSearchParams(location.search).get('test') === '1',
  previewMode: false,
  stations: [
    { id: 2, label: 'จุด 2 วงเวียนทางออกประตู 6' },
    { id: 4, label: 'จุด 4 หน้ากองกายภาพและสิ่งแวดล้อม' },
    { id: 5, label: 'จุด 5 หลังอาคารวิจัยประชากรและสังคม' },
    { id: 6, label: 'จุด 6 หลังอาคารวิจัยภาษาและวัฒนธรรมเอเชีย' },
    { id: 7, label: 'จุด 7 หลังอาคารสำนักงานอธิการบดี' }
  ],
  checks: [
    ['clean', 'ความสะอาดพื้นและรอบจุด', 'สะอาด', 'ไม่สะอาด'],
    ['odor', 'กลิ่นผิดปกติ', 'มี', 'ไม่มี'],
    ['leftover', 'ขยะตกค้าง', 'มี', 'ไม่มี'],
    ['standingWater', 'มีน้ำขัง', 'มี', 'ไม่มี'],
    ['runoff', 'มีน้ำไหลลงดินหรือถนน', 'มี', 'ไม่มี'],
    ['hazard', 'ของมีคมหรือสิ่งกีดขวางทางเข้า', 'มี', 'ไม่มี']
  ],
  maxPhotoBytes: 1000000
};
