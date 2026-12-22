# Original waste point form: wash, post-cleaning check, acknowledgement

Use the existing GitHub Pages module at `modules/waste-point-cleaning/index.html`. This change extends the real form layout on that page. It is not a separate form for people to fill in a Sheet.

## Paired release (do not merge the web branch by itself)

1. Export the **existing** central Mahidol Apps Script project source. Preserve its current owner, deployed version, permission and both the existing report and photo stores. Patch only `ระบบหลักและรับข้อมูล.gs` and `WastePoint.gs` using `python apps-script/apply-native-review.py path/to/export path/to/staging`. It fails before writing if the expected original lines changed. Add the generated `WastePointReview.gs`. Leave the native HTML route and other modules alone.
2. Configure the existing backend's private script property `WP_REVIEW_ROLES` as a JSON object with the keys `inspect`, `unit`, and `work`, each an array of verified Mahidol email addresses. Do not commit these emails or widen deployment access. The same account cannot sign both leadership roles. For isolated one-account tests, assign one role at a time and never use the production evidence table for samples.
3. Validate the existing authenticated relay. Verify rejection for signed-out and unauthorized roles, confirmation with server report ID only, original place/coworker details, original before/after photos, and duplicate prevention on retry. Run inspection, both acknowledgements and recheck without changing a historical wash record. The new server-side history tab is created in the **existing backend workbook**, not a new form or a Sheet that staff must fill manually.
4. Roll out the tested Apps Script version first, then the web branch with the original URL, and confirm the two views on a signed-in phone and PC. Preserve previous Git and Apps Script deployment versions as rollback.

`node --test tests/waste-point-review.test.cjs` uses fixture state and does not write operational records. Browser fixture tests likewise never connect to real Apps Script or Drive.
