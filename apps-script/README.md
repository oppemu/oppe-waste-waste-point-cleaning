# Original waste point form: wash, post-cleaning check, acknowledgement

Use the existing GitHub Pages module at `modules/waste-point-cleaning/index.html`. This change extends the real form layout on that page. It is not a separate form for people to fill in a Sheet.

## File map

- `index.html` + `script.js`: wash report only.
- `review.html` + `review.js`: inspection. `lead.html` reuses the case viewer in read-only mode plus its role's acknowledge button.
- Shared: `feed.js` for notices, `image.js` for photos, `style.css` for the layout, and the existing `config.js` / `relay.js` for the connection.
- `WastePointReview.gs`: dispatches review rules, permissions, short notice queue, and same-row storage through the existing Apps Script. No new database or framework.

## Paired release (do not merge the web branch by itself)

1. Export the **existing** central Mahidol Apps Script project source. Preserve its current owner, deployed version, permission and both the existing report and photo stores. Patch only `ระบบหลักและรับข้อมูล.gs` and `WastePoint.gs` using `python apps-script/apply-native-review.py path/to/export path/to/staging`. It fails before writing if the expected original lines changed. Add the generated `WastePointReview.gs`. Leave the native HTML route and other modules alone.
2. Configure the existing backend's private script property `WP_REVIEW_ROLES` as a JSON object with the keys `inspect`, `unit`, and `work`, each an array of verified Mahidol email addresses. Do not commit these emails or widen deployment access. The same account cannot sign both leadership roles. For isolated one-account tests, assign one role at a time and never use the production evidence table for samples.
3. Validate the existing authenticated relay. Verify rejection for signed-out and unauthorized roles, confirmation with server report ID only, original place/coworker details, original before/after photos, and duplicate prevention on retry. Run two sites with before/after photos, failed inspection with owner/due date, completion with actual repairer/date/evidence, and recheck. Heads can see the wash immediately but can acknowledge only the latest confirmed inspection. Each head acts independently. Neither pending acknowledgement blocks review, repair, reinspection, or the inspection-result status. A new inspection opens its own acknowledgement; the older timestamps remain in case history. Do not overwrite a historical wash record. Review fields and its history are written to the right of the original wash row in the same tab. No second tab. For original 13-column rows, the pair is derived on the server from the original timestamp, point, work date and time. Ambiguous duplicates cannot be written. Do not deploy the separate writer until its compatibility with the 13-column live wash format and photo store is verified; the checker extension must not change columns A:M.
4. Roll out the tested Apps Script version first, then the web branch with the original URL, and confirm the two views on a signed-in phone and PC. Preserve previous Git and Apps Script deployment versions as rollback.

`node --test tests/waste-point-review.test.cjs` uses fixture state and does not write operational records. Browser fixture tests likewise never connect to real Apps Script or Drive.

### Reviewer notice feed
The separate reviewer section fetches the latest confirmed completed points for the current Bangkok work date, immediately on entry and every eight seconds while visible (with backoff on errors). It is an in-form notice, not an OS push or email. A notice opens the recorded receipt and exact point; no additional write occurs. The feed is access-gated by the same server-side role mapping and returns no personnel names or photo links. It reads a bounded daily notice queue in Script Properties, not the spreadsheet. The writer must enqueue only after a confirmed save. A legacy writer which has not been paired with this queue cannot send automatic notices. Opening the case and saving the result still validate the exact original row. Verify dates and actual updates from separate authorized accounts on the isolated deployment before release.

Inspection or reinspection requires a photo; set private WP_REVIEW_PHOTO_FOLDER_ID to the restricted evidence folder and verify access with real authorized checker/heads before release. Do not share the folder publicly.

Use the separate lead.html view for heads: in the same case, show original wash evidence where readable, actual start/finish times when recorded, the checklist, review photos, and timestamped acknowledgements. Missing historic times stay blank. The page does not contain worker/inspector forms.

Three distinct entry URLs: worker index.html, inspector review.html, and head dashboard lead.html. All use the exact same case ID and site. The dashboard updates open cases only when a confirmed change increments the notification version. Optional private WP_REVIEW_DISPLAY_NAMES maps verified account emails to official display names; otherwise the UI shows the authenticated account.

The lead page starts with a separate “งานจุดพักขยะ” section. Other forms are not queried or displayed. If added later, give them distinct source keys, links, role policies, and sections; do not insert their records into the waste-point journal.

Acknowledgements store the authorized role and timestamp only, not the head’s name or email. Inspector identification remains from the existing session. The visitor never has to type or verify a head name in these pages.

The inspector landing is a status card board, not a search form. The save hook snapshots name, times, status, and a restricted Drive photo reference from the matching confirmed rows once; the periodic notice feed reads only Script Properties. A genuine unwashed/partial report is distinct from no report today. Only a completed report can open a post-wash check.
