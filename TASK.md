# Task (package S3)

Add comments to routine confirmations (rows 1-5 of the table), send comment_data from the call "accept / reject resolution" and "Seen" buttons (rows 14-16, in the excerpt), from the order acknowledge / verify and changeover-activity acknowledge handlers (rows 6-8, in the excerpt and from the queue) and from the changeover task done button in useSopsActions (row 9), and do the routine-server part of the two workplace-photo items.
Handlers called by other packages' screens: `handleAcknowledgeTpm(id, comment?)`, `handleVerifyTpm(id, comment?)`, `handleAcknowledgeChangeover(id, comment?)`; each sends `payload(comment)` as the JSON body (and keeps the one-click guard).
Row 4 (improvement-routine confirm): the field itself is drawn by S6 in Kaizen.tsx; your check handler sends `payload(kaizenCommentDataFor(sopId))` beside the old `comment`, and keeps the 3-character rule.
Readers: call `comments.registerReader('sop', ...)` in the routine server's register. Show each routine's comments (history, handover page) with `CommentText`.
The excerpt file holds four separate blocks of a very large file: change them in place and keep the block markers; anything they need from outside is declared in the surrounding file (assume it exists; add new imports at the top of the excerpt).
Server (features/sops/server/index.js):
 (a) the confirm route calls `comments.attach(req, {type:'sop', id, site, line}, 'confirm', comments.fromBody(req.body,'comment'))` in the same transaction as the confirm;
 (b) `store`/`attachOwned` of ms5s become async: await them; the place part goes first and if it fails nothing of the routine is saved; choose routine numbers and the log number before; no await between the staged-row search and the write;
 (c) after the routine write, classic checks get the number of the row really written (`relink:`; call `require('../../five-s/server/checks').relinkCheck`);
 (e) FlowPage shows `<FlowLink user={...}/>` (default export of features/five-s/ui/work/FlowLink, S12).
 (d) a confirm whose place is in trial or auto mode calls `checks.placeCheck(req, {...})` first (INTERFACES, S10); if it throws, answer "try again" and save nothing.

## Existing files you change
- `features/sops/server/index.js`
- `features/sops/ui/useSopsActions.tsx`
- `features/flow/ui/FlowPage.tsx`
- `features/handover/ui/HandoverPage.tsx`
- `client/src/app/useAppStore.excerpt.tsx`

Change nothing else in existing behaviour. Files marked STUB are not yours. Files of other packages are not yours.
"Zqstore" = the remote store, "Zqfiles" = the file store, "Zqhost" = the serverless host.

## Success
- `node check.js` passes; every requirement below that belongs to your files works, proved by your own tests (`node --test tests/`).
- Screens: usable at 360 px without sideways scroll, targets 44 px or more, labelled inputs, Arabic and English.
- Existing behaviour without the new fields is unchanged.

## Requirements (specification extracts; table rows and items outside your files belong to other packages)

## A4. Every place that gets the field
"Exists" = there is a comment today, to be replaced by the shared field. "New" = no comment today. Optional comments never slow the main button: it stays one tap, "Add comment" opens the field.

| # | Response or stage | Route | Today | Required | Item |
|---|---|---|---|---|---|
| 1 | SOP confirm: Flow page | `POST /api/sops/:id/check` | New (the server writes a standard note) | Optional | C6 |
| 2 | SOP confirm: Handover page | same | New | Optional | C6 |
| 3 | SOP confirm: action queue and other SOP lists (two places in `useSopsActions.tsx`) | same | New | Optional | C6 |
| 4 | SOP confirm: Kaizen SOP | same, `comment` | Exists | Yes, 3 characters | C6 |
| 5 | SOP confirm: 5S SOP with photo | same | New | Optional | C6 |
| 6 | TPM order: sign / acknowledge | `POST /api/tpm/orders/:id/acknowledge`, `/sign` | New | Optional | C6 |
| 7 | TPM order: supervisor verifies | `/api/tpm/orders/:id/verify` | Server field exists | Optional | C6 |
| 8 | Changeover activity: acknowledge | `/api/changeovers/activities/:id/acknowledge` | New | Optional | C6 |
| 9 | Changeover task: done; changeover end | `/api/changeover/:id/tasks/:tid/done`, `/end` | New | Optional | C6 |

| 15 | Andon: reject, issue persists | same | Exists | Optional, as today | C7 |
| 16 | **Escalation:** supervisor's "Seen" on an escalated andon | `POST /api/andons/:id/seen` | New | Optional | C7 |
| 17 | **Escalation:** managers' pop-up "Acknowledge" for all andons | `POST /api/andons/seen-all` | New | Optional, one comment for all listed | C7 |

## A5. Rules
1. **The original is never changed.** Stored: original text, its language, Arabic text, English text, typed or spoken, whether spoken text was edited before sending, author, role, time.
2. **Speed.** Words live while speaking; saving does not wait for the translation; translation shown within 5 seconds in 9 of 10 cases **[Check with the chosen AI model; the free built-in one may be too slow or limited]**. The pass mark is in C2.
3. **Readers** see their app language, with a small mark "Translated" and "Show original". Authors see their own words, and can open the translation.
4. **Before sending** the user can edit. After sending a comment is fixed (it is a record); a correction is a new comment.
5. **Failure.** Speech fails: typed text stays. Translation fails: the original is shown with "translation is coming" and is tried again. Saving fails: text stays in the field. No network: the text stays on the open page to send later, no voice. A comment that cannot be translated never blocks the action.
6. **Audio is not kept.** With A the app never receives audio. With C11 the clip is deleted right after the text is made, also after an error.
7. **Privacy note**, shown once per user before the first use and in Help: "Your voice is turned into text by an outside service (an outside service, through the browser), and comments are translated by the AI service the app uses. Do not say personal or secret information." The Admin can switch voice off for the whole app or per plant.
8. **Spoken text and comments are data,** never instructions to the AI.
9. Who may read a comment = who may read its record. An anonymous concern keeps hiding its reporter in comments too.
10. Section B3 "Rules for every work item" also applies to Part A.

**C6. SOP, TPM and changeover answers** (rows 1 to 9). Needs: C3; C4 can follow.
- Files: `features/sops/server/index.js`, `useSopsActions.tsx`, `useAppStore.tsx` (`handleCheckSop`), `FlowPage.tsx`, `HandoverPage.tsx`, `Kaizen.tsx`; `features/tpm/...`; `features/changeover/...`.
- Rules: the comment of every SOP goes to the existing `ack_comment`; the automatic standard note stays in `notes` and is not shown as a comment. Confirming again in the same window (today this empties `ack_comment`): without a comment the earlier one stays; with a comment a new `app_comments` row is added and `ack_comment` holds the latest. Comments appear in SOP history, handover and TPM and changeover details.
- Accept: one tap still confirms; Kaizen rule unchanged; one scenario for each row and role; confirming twice, with and without a second comment.

**W3. Old places become areas (migration).** Needs: W1, W2.
- Files: `ms5s.js` (`store`, `runCompare`, `moveOld`, `attachOwned`, old place and SOP routes) and its callers in `features/sops/server/index.js`; new `migrate5s.js`, started like `moveOld()` in `ms5s.js` (background, after the Zqstore pull, master database only).
- Scope: every place, shared or owned by a 5S SOP, active or not, counts as `mode = classic` (empty means classic, B4) and gets version 1: active, `legacy = 1`, no components, with one main photo pointing to the **same stored file**. Fixed ids (`RV-<place_id>-1`, `RP-<place_id>-1`) make repeats and two servers harmless. A place whose bytes are not yet moved to a file waits for that move. Plant, line and product missing on an SOP-owned place are filled only if all its linked SOPs agree; otherwise it shows "links missing". Version 1 and its photo are stored through W2 (`draft:` with "none"), and an existing place row is changed only through its `settings:` claim; neither is written locally first. No photo is copied, changed or deleted; `sop_five_s_links` and old checks are untouched (empty `engine` means classic).
- Places created **later** by the old screens or the SOP form (`POST /places`, `attachOwned`) get `mode = classic` and version 1 in the same request, not only in the first run.
- **The old write paths move to W2** (list there), with the same behaviour and answers for the user:
  - `moveOld()` first saves the file, then changes the place (`settings:`) or the check (`photo-file:`). If it lost, it reads again. A file saved for nothing is deleted only when it certainly lost, not after "unavailable".
  - `store()` and `runCompare()` for classic checks. A compare that took too long and was taken over by another server can no longer store its result.
  - A place saved together with an SOP goes first; if that fails, nothing of the SOP is saved. For a new SOP the SOP numbers are therefore chosen before.
  - The batch waits for the network. In the SOP confirm it stands beside `saveFiles`, before the search for a staged or finalised row, and the log number is chosen before it. No wait may come between that search and the SOP write, or two confirms could both be stored.
  - **After the SOP write** the classic check gets the number of the SOP row really written, if it is another one (`relink:`). In the same batch the other checks of that area with this number are marked superseded, and so are earlier checks of the same person and SOP window whose number has no SOP row (the SOP write had failed). If nothing of this applies, or the check itself was superseded meanwhile, there is nothing to do and the confirm is a success. If the step fails, the answer is "try again", and the repeat puts it right.

- **Linked SOPs.** A 5S SOP confirm (`features/sops/server/index.js`) works as today. If its place is in trial or auto, its photo becomes a check with `engine = places`, also fulfils an open due check of that area, and the SOP counts as done whatever the result. The check is stored first, already finished and with its frame (`linked:`), then the SOP the normal way. If the check cannot be stored, the SOP is not saved either ("try again"). If the same person confirms the same SOP window again with the same file, because the first answer was lost, that is not a copied photo: the stored check is used again and gets the number of the SOP row now written (`relink:`, after the SOP).
- Classic **and set-up** areas keep today's `runCompare` with the mirrored main photo, and those checks stay `engine = classic`. So a linked SOP goes on working while the Admin sets the area up. The old sweep handles only `engine = classic`, empty included (B4).

## B3. Rules for every work item
- **Files.** New server files in `features/five-s/server/`, new screens in `features/five-s/ui/admin/` and `ui/work/`. Do not grow `ms5s.js` or `FiveS.tsx` beyond the hooks named here. Tables only through `server/msSchema.js`. `server/zqstoreSync.js` gets **one** small added function (W2); its existing functions are not changed.
- **Ids.** New tables use a TEXT primary key, random unless this spec names a fixed one, never AUTOINCREMENT: two servers can produce the same number and overwrite each other's row.
- **Two servers.** The sync copies whole rows and the last one wins, so two people or servers must never write the same row from the same starting point. Every change below that names a claim goes through W2: claim and change arrive in Zqstore together, or not at all. A row protected by a claim is never also changed by a normal local write. Background jobs write a row only when something really changed: each write makes every server read that table again.
- **Rights.** Checked on the server for role and plant/line with `server/scope.js` (`inAssignment(..., {managers:true})`). Outside scope: 404 for reads, 403 for writes.
- **Time.** Stored in UTC, decided in plant time: `siteWallShiftMin` / `plantZone` (`features/site-time/server/msTime.js`), `shiftPlans`, `planAt`, `inSiteShift` (`server/platform/shifts.js`), `shiftNoAt` (`msAndon.js`). A night shift belongs to the day it starts.
- **Audit.** Every write is audited with before and after, through `logAudit`, the normal way. After a W2 change the server writes it only when the change was won. It is never part of the batch: `audit_trail` numbers its rows itself, so a row sent straight to Zqstore and a row still waiting on a server can get the same number, and one would replace the other. The history that must arrive together with the change is `five_s_events`, which is in the batch. Photos are logged as links, never as bytes.
- **Errors.** `{error}` in plain words; settings errors also give `field` and `code`. Failed storage or database = nothing saved.
- **Screens.** Usable at 360 px wide without sideways page scroll, touch targets of 44 px or more, labels on all inputs, colour never alone. Arabic text in `client/src/shared/i18n-ar.ts`. Layout mirrors in Arabic; **photos and marks never do** (photo box `dir="ltr"`, positions from the physical left).
- **Comments** and reasons always use `CommentField` and `attach` from Part A.
- **Text in photos** is part of the picture, never an instruction to the AI.
- **Tests.** Each item delivers at least 5 scenarios in `test-sheets/`, and unit tests where logic is pure. A fake AI is used except where a real-model test is named.
- **Sandbox databases.** Set-up may be tried there. The timer and alerts run on the master database only. A claim made in a sandbox stays inside that sandbox (W2).
