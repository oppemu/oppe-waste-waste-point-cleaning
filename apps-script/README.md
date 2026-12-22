# Waste point review — deployment candidate

This module extends the existing **authenticated** Mahidol WastePoint service. It is not a replacement for the existing staff login, photo permissions, or work log. Never deploy it with public/anonymous access. GitHub contains code only.

1. Add `WastePointReview.gs` and `WastePointReview.html` to the existing Apps Script project.
2. In `wastePointFormPage_`, keep the existing `wastePointIdentity_()` gate. Construct the page from the existing form and append the new section at its final HTML tag:
   ```js
   const page = HtmlService.createHtmlOutputFromFile('WastePointForm').getContent();
   const review = HtmlService.createHtmlOutputFromFile('WastePointReview').getContent();
   return HtmlService.createHtmlOutput(page.replace(/<\/html>\s*$/, () => review + '</html>'))
     .setTitle('ตรวจสภาพและทำความสะอาดจุดพักขยะ')
     .addMetaTag('viewport','width=device-width,initial-scale=1');
   ```
3. In the existing form, after validating the successful receipt (never before), emit:
   ```js
   document.dispatchEvent(new CustomEvent('wp-wash-saved', {detail: {id: receipt.id, sites: body.sites}}));
   ```
4. Configure script property `WP_REVIEW_ROLES` separately for staging and production. It is JSON with arrays `inspect`, `unit`, and `work`; assign verified Mahidol accounts only. An account listed under more than one role is denied to keep acknowledgements independent. Do not put emails in Git. A one-account test may verify one role at a time in a sandbox, using only synthetic records. Do not relabel sandbox entries as operational evidence.
5. Before updating the live deployment or publishing a link to it, verify recorded wash IDs and photo permissions, the three roles, a denied user, the same point and report through initial and recheck, retry without duplicate events, and that unrelated functions still use their current version/settings. Keep a rollback version. This branch does not change the existing live route.
