# Calls that leave this package
Stubs stand at the real paths (do not edit or return them as changes). Signatures of planned modules: INTERFACES.md.

## `client/src/app/useCommonUi.tsx`  (existing code, unchanged)
- `useCommonUi`: `export function useCommonUi() {`
## `client/src/shared/BusyButton.tsx`  (existing code, unchanged)
- `BusyButton`: `export const BusyButton = forwardRef(function BusyButton(`
## `client/src/shared/LoadingSpinner.tsx`  (existing code, unchanged)
- `LoadingSpinner`: `export function LoadingSpinner({ label = 'Loading...' }: { label?: string }) {`
## `client/src/shared/TableSearchBox.tsx`  (existing code, unchanged)
- `TableSearchBox`: `export function TableSearchBox({ tableKey, placeholder = "Search across all fields...", totalCount, filteredCount, searches, setSearches }: {`
## `features/andon/server/index.js`  (existing code, unchanged)
- `andonRaiserRole`: `function andonRaiserRole(a) {`
- `sweepAndonSla`: `function sweepAndonSla() {`
## `features/andon/ui/AndonNotes.tsx`  (existing code, unchanged)
- `AndonNotes`: `export function AndonNotes({ notes }: { notes: any }) {`
## `features/comments/server/comments.js`  (another package, planned: see INTERFACES.md)
## `features/comments/ui/CommentDialog.tsx`  (another package, planned: see INTERFACES.md)
- `askComment`
## `features/comments/ui/CommentField.tsx`  (another package, planned: see INTERFACES.md)
- `default`
## `features/comments/ui/CommentText.tsx`  (another package, planned: see INTERFACES.md)
- `default`
## `features/comments/ui/comment.ts`  (another package, planned: see INTERFACES.md)
- `emptyComment`
- `payload`
- `withText`
## `features/five-s/server/checks.js`  (another package, planned: see INTERFACES.md)
- `placeCheck`
- `relinkCheck`
## `features/five-s/server/ms5s.js`  (existing code, unchanged)
- `typeInfo`: `function typeInfo() {`
## `features/five-s/ui/FiveS.tsx`  (existing code, unchanged)
- `FiveSBadge`: `export function FiveSBadge({ authFetch, sop }: { authFetch: AF; sop: any }) {`
- `FiveSMyResults`: `export function FiveSMyResults({ authFetch }: { authFetch: AF }) {`
- `FiveSRowResult`: `export function FiveSRowResult({ authFetch, sopId }: { authFetch: AF; sopId: string }) {`
## `features/five-s/ui/work/FlowLink.tsx`  (another package, planned: see INTERFACES.md)
- `default`
## `features/handover/ui/HandoverPanel.tsx`  (existing code, unchanged)
- `HandoverPanel`: `export function HandoverPanel({ authFetch, role }: { authFetch: AF; role?: string }) {`
## `features/kaizen/ui/Kaizen.tsx`  (another package, planned: see INTERFACES.md)
- `KaizenCommentNeed`: `export function KaizenCommentNeed({ sop }: { sop: any }) {`
- `clearKaizenComment`: `export function clearKaizenComment(rowId: string | number) { delete commentStore[String(rowId)]; }`
- `kaizenCommentDataFor`
- `kaizenCommentFor`: `export function kaizenCommentFor(rowId: string | number) { const v = commentStore[String(rowId)]; return v === undefined ? undefined : v; }`
## `features/production/server/index.js`  (existing code, unchanged)
- `finalizeStagedProduction`: `function finalizeStagedProduction(force) {`
- `sweepMissedProduction`: `function sweepMissedProduction(nowMs) {`
## `features/site-time/server/msTime.js`  (existing code, unchanged)
- `siteWallShiftMin`: `function siteWallShiftMin(site, ms) {`
- `zonedShiftSchedule`: `function zonedShiftSchedule(site, startStr, durHours, nowMs) {`
## `features/tpm/server/index.js`  (existing code, unchanged)
- `sweepTpmDue`: `function sweepTpmDue(nowMs) {`
- `tpmOrderState`: `function tpmOrderState(order, nowMs, users, me) {`
## `server/msFeatures.js`  (existing code, unchanged)
