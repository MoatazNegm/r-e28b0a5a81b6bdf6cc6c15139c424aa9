



const crypto = require('crypto');
const { requireAuth, requireRole } = require('../../../server/auth');
const { inAssignment, scopedDb } = require('../../../server/scope');
const db = require('../../../server/db');
const { getShiftSchedule } = require('../../../server/db');
const ms = require('../../../server/msFeatures');
const { isCriticalOrHigh } = require('../../../server/priority');
const { andonRaiserRole, sweepAndonSla } = require('../../andon/server');
const { finalizeStagedProduction, sweepMissedProduction } = require('../../production/server');
const { sweepTpmDue, tpmOrderState } = require('../../tpm/server');
const { auditSnapshot, logAudit } = require('../../../server/platform/audit');
const { NOROLE_SYS_MISS_EXCL } = require('../../../server/platform/constants');
const { SOP_FLOOR_ROLES, SOP_PROCESS_TYPES, sopFloorUsers } = require('../../../server/platform/floorUsers');
const { lineHitAny, retiredInWindow, retiredLine, retiredProduct, sopInUserScope } = require('../../../server/platform/masterScope');
const { inSiteShift, planAt, shiftPlans } = require('../../../server/platform/shifts');
const { badText, refuseNotText, strictNum } = require('../../../server/platform/validation');






function isShiftSop(s) {
  return s.frequency_type === 'shift' || s.frequency_type === 'per_shift' || s.frequency_type === 'once_per_shift' ||
    String(s.frequency_value || '').toLowerCase().includes('shift') || (s.process_type || '').toLowerCase().includes('handover');
}



const KAIZEN_ONCE_MS = 10 * 366 * 86400000;
const isKaizenSop = s => !!s && String(s.process_type || '') === 'kaizen';




const sopZoneMemo = new Map();
function sopPlantClock(site, nowMs, startStr, durHours) {
  if (!site) return null;
  const key = `${site}|${nowMs}|${startStr}|${durHours}`;
  if (sopZoneMemo.has(key)) return sopZoneMemo.get(key);
  let v = null;
  try {
    const T = require('../../site-time/server/msTime');
    const tz = T.plantZone(site);
    if (tz) v = { tz, midMs: T.zoneMidnightMs(nowMs, tz, 0), sched: T.zonedShiftSchedule(site, startStr, durHours, nowMs) };
  } catch (e) { v = null; }
  if (sopZoneMemo.size > 500) sopZoneMemo.clear();
  sopZoneMemo.set(key, v);
  return v;
}
function sopSlotInfo(s, nowMs, cadenceMinutes, shiftSchedule, shiftDurationHours) {
  const pc = !isKaizenSop(s) ? sopPlantClock(s && s.site, nowMs, (shiftSchedule && shiftSchedule.shift_start_time) || '08:00', Number(shiftDurationHours) || 8) : null;
  if (pc && pc.sched && isShiftSop(s)) shiftSchedule = pc.sched;
  if (isKaizenSop(s)) {
    const c = sopCreatedMsOf(s);
    const kMs = Number.isFinite(c) ? c : Date.parse('2026-01-01T00:00:00.000Z');
    const kEnd = kMs + KAIZEN_ONCE_MS;
    const kMin = Math.round(KAIZEN_ONCE_MS / 60000);
    return { slotMs: kMs, windowEndMs: kEnd, open: nowMs >= kMs - 5000 && nowMs < kEnd, cadMin: kMin, winMin: kMin, closedStartMs: kMs - KAIZEN_ONCE_MS, closedEndMs: kMs,
      slotStart: new Date(kMs).toISOString(), windowEnd: new Date(kEnd).toISOString(), nextSlotStart: new Date(kEnd).toISOString(), kaizen_once: true };
  }
  let slotMs;
  let cadMin;
  if (isShiftSop(s)) {
    cadMin = Math.round((Number(shiftDurationHours) || 8) * 60);
    slotMs = new Date(shiftSchedule.current_shift.start_iso).getTime();
    if (pc && pc.sched) cadMin = Math.max(1, Math.round((Date.parse(pc.sched.current_shift.end_iso) - slotMs) / 60000));
  } else {
    const fv = parseInt(String(s.frequency_value || ''), 10);
    if (s.frequency_type === 'hours') cadMin = (fv > 0 ? fv : 1) * 60;
    else cadMin = fv > 0 ? fv : (Number(cadenceMinutes) || 30);
    cadMin = Math.min(cadMin, 1440);
    const mid = new Date(nowMs); mid.setHours(0, 0, 0, 0);
    const midMs = pc ? pc.midMs : mid.getTime();
    const idx = Math.floor((nowMs - midMs) / (cadMin * 60000));
    slotMs = midMs + idx * cadMin * 60000;
  }
  const winMin = Math.min(Number(s.duration_window_mins) > 0 ? Number(s.duration_window_mins) : 5, cadMin);
  const slotLen = cadMin * 60000;
  const winLen = winMin * 60000;
  const windowEndMs = slotMs + winLen;
  const open = nowMs >= slotMs && nowMs < windowEndMs;

  const closedStartMs = nowMs >= windowEndMs ? slotMs : slotMs - slotLen;
  return { slotMs, windowEndMs, open, cadMin, winMin, closedStartMs, closedEndMs: closedStartMs + winLen,
    slotStart: new Date(slotMs).toISOString(), windowEnd: new Date(windowEndMs).toISOString(),
    nextSlotStart: new Date(slotMs + slotLen).toISOString() };
}





function sopCreatedMsOf(sop) {
  return sop && sop.created_at ? Date.parse(String(sop.created_at).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(sop.created_at)) ? '' : 'Z')) : NaN;
}
function sopCreatedAfterSlot(sop, slotStartMs, windowEndMs, nowMs) {
  const createdMs = sopCreatedMsOf(sop);
  if (!Number.isFinite(createdMs) || createdMs > nowMs + 5000) return false;
  if (createdMs >= windowEndMs) return true;
  return isShiftSop(sop) && createdMs > slotStartMs;
}

function sopStagedIn(sopId, slotStart, username) {
  if (username) return !!db.prepare("SELECT 1 FROM sop_compliance_logs WHERE sop_id = ? AND status = 'STAGED' AND window_start = ? AND operator_id = ? LIMIT 1").get(sopId, slotStart, username);
  return !!db.prepare("SELECT 1 FROM sop_compliance_logs WHERE sop_id = ? AND status = 'STAGED' AND window_start = ? LIMIT 1").get(sopId, slotStart);
}
function sopCommittedIn(sopId, fromIso, toIso, username) {
  if (username) return !!db.prepare("SELECT 1 FROM sop_compliance_logs WHERE sop_id = ? AND status = 'COMMITTED_ON_TIME' AND checked_at >= ? AND checked_at <= ? AND operator_id = ? LIMIT 1").get(sopId, fromIso, toIso, username);
  return !!db.prepare("SELECT 1 FROM sop_compliance_logs WHERE sop_id = ? AND status = 'COMMITTED_ON_TIME' AND checked_at >= ? AND checked_at <= ? LIMIT 1").get(sopId, fromIso, toIso);
}


function scopeGrants(username) {
  try { const r = db.prepare('SELECT value FROM system_settings WHERE key = ?').get('scope_since:' + username); return r ? JSON.parse(r.value) || {} : {}; } catch (e) { return {}; }
}
function noteScopeGrant(username, diff, nowMs) {
  const g = scopeGrants(username); const at = new Date(nowMs).toISOString();
  g.products = g.products || {}; g.lines = g.lines || {};
  for (const p of diff.added.products || []) g.products[p] = at;
  for (const l of diff.added.lines || []) g.lines[l] = at;
  if (diff.added.plants || diff.added.site || diff.role_changed) g.all = at;
  db.prepare("INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP").run('scope_since:' + username, JSON.stringify(g));
}

function scopeGrantMs(grants, sop) {
  let t = 0; const at = v => { const x = Date.parse(v || ''); if (Number.isFinite(x) && x > t) t = x; };
  if (!grants) return 0;
  at(grants.all);
  for (const [p, v] of Object.entries(grants.products || {})) if (/^all\b/i.test(p) || String(p) === String(sop.product || '')) at(v);
  for (const [l, v] of Object.entries(grants.lines || {})) if (/^all\b/i.test(l) || lineHitAny(l, sop.line)) at(v);
  return t;
}


function onShiftFor(username, sop, startMs, assignRows) {
  const mine = assignRows.filter(r => r.username === username && (!r.site || !sop.site || r.site === sop.site) && (!r.line || !sop.line || lineHitAny(r.line, sop.line)));
  if (!mine.length) return true;
  let no = 0; try { let sh = 0; try { sh = require('../../site-time/server/msTime').siteWallShiftMin(sop.site, startMs); } catch (e) { sh = 0; } no = ms.shiftNoAt(startMs + sh * 60000); } catch (e) { return true; }
  return mine.some(r => Number(r.shift_no) === 0 || Number(r.shift_no) === Number(no));
}


function roleSinceMs(sopId) {
  try {
    const r = db.prepare('SELECT value FROM system_settings WHERE key = ?').get('role_since:' + sopId);
    const t = r ? Date.parse(r.value) : NaN;
    return Number.isFinite(t) ? t : 0;
  } catch (e) { return 0; }
}
function noteRoleChange(sopId, nowMs) {
  db.prepare("INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP").run('role_since:' + sopId, new Date(nowMs).toISOString());
}
function sopAssignees(sop, users) {
  if (!sop.assigned_role) return [];

  return (users || sopFloorUsers()).filter(u => (sop.assigned_role === 'All Roles' || u.role === sop.assigned_role) && sopInUserScope(u, sop) && (!sop.assigned_user || u.username === sop.assigned_user));
}









let lastSopSweepMs = 0;
let nextSopDueMs = 0;
const GAP_FIRST_RUN_KEY = 'sop_gap_first_run';
const gapPointKey = sopId => 'sop_gap_point:' + sopId;
const GAP_MAX_WINDOWS = 50000;
const GAP_MAX_ROWS = 2500;
function settingIsoMs(key) {
  try { const r = db.prepare('SELECT value FROM system_settings WHERE key = ?').get(key); const t = r ? Date.parse(r.value) : NaN; return Number.isFinite(t) ? t : NaN; } catch (e) { return NaN; }
}
function putSettingIso(key, ms) {
  db.prepare("INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP").run(key, new Date(ms).toISOString());
}

function userCreatedMs(v, nowMs) {
  const t = v ? Date.parse(String(v).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(v)) ? '' : 'Z')) : NaN;
  return Number.isFinite(t) && t <= nowMs + 5000 ? t : NaN;
}
function sweepClosedSopWindows(force) {
  const nowMs = Date.now();
  if (!force && nowMs >= lastSopSweepMs && nowMs - lastSopSweepMs < 30000 && nowMs < nextSopDueMs) return 0;
  lastSopSweepMs = nowMs;

  const closedStaged = db.prepare("SELECT * FROM sop_compliance_logs WHERE status = 'STAGED' AND window_end <= ?").all(new Date(nowMs).toISOString());
  for (const row of closedStaged) {
    db.prepare("UPDATE sop_compliance_logs SET status = 'COMMITTED_ON_TIME' WHERE log_id = ?").run(row.log_id);
    try {
      db.prepare(`INSERT INTO events (event_id, event_type, event_timestamp, server_received_at, operator_id, device_id, site, line, workstation, reason_code, source, sync_status, verification_status, notes)
        VALUES (?, 'SOP_COMPLIANCE_COMMITTED', ?, ?, ?, 'ShopfloorApp', ?, ?, 'Workstation', 'StandardWorkCheck', 'WebClient', 'Synced', 'Verified', ?)`)
        .run(`EVT-SOP-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, row.checked_at, new Date(nowMs).toISOString(), row.operator_id, row.site || 'Plant A - Detroit', row.line, `Finalised SOP: ${row.title} [${row.sop_id}] window ${row.window_start}`);
    } catch (evtErr) { console.error('SOP event failed:', evtErr.message); }
  }
  try { finalizeStagedProduction(); } catch (e) { console.error('finalize staged production failed:', e.message); }
  try { sweepMissedProduction(nowMs); } catch (e) { console.error('missed production sweep failed:', e.message); }
  const get = k => db.prepare('SELECT value FROM system_settings WHERE key = ?').get(k)?.value;
  const cadenceMinutes = Number(get('production_cadence_minutes')) || 30;
  const shiftDur = Number(get('shift_duration_hours')) || 8;
  const shiftStartStr = get('shift_start_time') || '08:00';
  const shiftSchedule = getShiftSchedule(shiftStartStr, shiftDur, new Date(nowMs));
  const sops = db.prepare('SELECT * FROM standard_work_instructions WHERE active = 1').all();
  const floorUsers = sopFloorUsers();
  let n = 0;
  let nextDue = nowMs + 30000;

  let firstRunMs = settingIsoMs(GAP_FIRST_RUN_KEY);
  if (!Number.isFinite(firstRunMs)) { firstRunMs = nowMs; putSettingIso(GAP_FIRST_RUN_KEY, nowMs); }


  const wins = sops.map(sop => {
    const w = sopSlotInfo(sop, nowMs, cadenceMinutes, shiftSchedule, shiftDur);

    const point = settingIsoMs(gapPointKey(sop.sop_id));
    let fromMs; let alwaysLast = false;
    if (Number.isFinite(point)) fromMs = point + 1;
    else { const c = sopCreatedMsOf(sop); fromMs = Math.max(firstRunMs, Number.isFinite(c) && c <= nowMs + 5000 ? c : 0); alwaysLast = true; }
    return { sop, w, point, fromMs, alwaysLast };
  });
  const closedStarts = wins.filter(x => !x.w.kaizen_once && x.w.closedEndMs <= nowMs).map(x => Math.min(x.fromMs, x.w.closedStartMs));
  const minWs = closedStarts.length ? new Date(Math.min(...closedStarts)).toISOString() : null;
  const commitBy = new Map();
  const missKeys = new Set();
  if (minWs) {
    for (const r of db.prepare("SELECT sop_id, operator_id, checked_at FROM sop_compliance_logs WHERE status = 'COMMITTED_ON_TIME' AND checked_at >= ?").all(minWs)) {
      if (!commitBy.has(r.sop_id)) commitBy.set(r.sop_id, []);
      commitBy.get(r.sop_id).push({ op: r.operator_id, at: r.checked_at });
    }
    for (const r of db.prepare("SELECT sop_id, operator_id, window_start FROM sop_compliance_logs WHERE status = 'MISSED_DEADLINE' AND window_start >= ?").all(minWs)) missKeys.add(r.sop_id + '|' + r.window_start + '|' + r.operator_id);
  }
  const committedPre = (sopId, from, to, un) => (commitBy.get(sopId) || []).some(c => c.at >= from && c.at <= to && (!un || c.op === un));


  const plans = shiftPlans();
  const cal = ms.calendarFor();
  let shiftRows = []; try { shiftRows = db.prepare('SELECT username, site, line, shift_no FROM tech_shift_assignments').all(); } catch (e) { shiftRows = []; }
  const grantCache = new Map(); const grantsOf = un => { if (!grantCache.has(un)) grantCache.set(un, scopeGrants(un)); return grantCache.get(un); };

  const userCreated = new Map();
  try { for (const u of db.masterDb.prepare('SELECT username, created_at FROM users').all()) userCreated.set(u.username, userCreatedMs(u.created_at, nowMs)); } catch (e) {  }

  const infoAt = (sop, t) => sopSlotInfo(sop, t, cadenceMinutes, isShiftSop(sop) ? getShiftSchedule(shiftStartStr, shiftDur, new Date(t)) : shiftSchedule, shiftDur);
  const nextInfo = (sop, info) => { const nx = infoAt(sop, info.slotMs + Math.max(1, info.cadMin) * 60000); return nx.slotMs > info.slotMs ? nx : null; };

  const gapWindows = function* (sop, w, fromMs, alwaysLast) {
    let info = fromMs < w.closedStartMs ? infoAt(sop, fromMs) : null;
    while (info && info.slotMs < fromMs) info = nextInfo(sop, info);
    while (info && info.slotMs < w.closedStartMs && info.windowEndMs <= nowMs) { yield { s: info.slotMs, e: info.windowEndMs }; info = nextInfo(sop, info); }
    if (alwaysLast || w.closedStartMs >= fromMs) yield { s: w.closedStartMs, e: w.closedEndMs };
  };
  for (const { sop, w, point, fromMs, alwaysLast } of wins) {

    const due = w.windowEndMs > nowMs ? w.windowEndMs : w.slotMs + w.cadMin * 60000 + w.winMin * 60000;
    if (due < nextDue) nextDue = due;
    if (w.kaizen_once) continue;
    if (w.closedEndMs > nowMs) continue;
    const savePoint = ms0 => { if (Number.isFinite(ms0) && (!Number.isFinite(point) || ms0 > point)) putSettingIso(gapPointKey(sop.sop_id), ms0); };





    const people = sopAssignees(sop, floorUsers);

    if (!people.length) { savePoint(w.closedStartMs); continue; }

    const retiredNow = retiredProduct(sop.product, sop.line) || retiredLine(sop.line);
    const roleSince = roleSinceMs(sop.sop_id);
    const who = people.map(u => u.username);
    let examined = NaN; let winCount = 0; let rowCount = 0;
    for (const win of gapWindows(sop, w, fromMs, alwaysLast)) {
      if (winCount >= GAP_MAX_WINDOWS || rowCount >= GAP_MAX_ROWS) { nextDue = nowMs; break; }
      winCount++; examined = win.s;
      if (retiredNow && win.s === w.closedStartMs) continue;
      const ws = new Date(win.s).toISOString();
      const we = new Date(win.e).toISOString();
      if (!inSiteShift(win.s, planAt(win.e, plans), sop.site)) continue;
      if (cal.any && cal(win.s, sop.site, sop.line)) continue;

      if (sopCreatedAfterSlot(sop, win.s, win.e, nowMs)) continue;


      if (retiredInWindow(sop, ws, we)) continue;
      if (roleSince > win.s) continue;
      for (const un of who) {
        if (un !== 'SYSTEM' && !onShiftFor(un, sop, win.s, shiftRows)) continue;
        if (un !== 'SYSTEM' && scopeGrantMs(grantsOf(un), sop) > win.s) continue;
        if (userCreated.get(un) > win.s) continue;
        if (un === 'SYSTEM' ? committedPre(sop.sop_id, ws, we) : committedPre(sop.sop_id, ws, we, un)) continue;
        if (missKeys.has(sop.sop_id + '|' + ws + '|' + un)) continue;
        if (un !== 'SYSTEM' && missKeys.has(sop.sop_id + '|' + ws + '|SYSTEM')) continue;
        db.prepare(`INSERT INTO sop_compliance_logs (site, log_id, sop_id, line, product, process_type, title, description, assigned_role, operator_id, frequency_type, frequency_value, window_start, window_end, status, checked_at, notes, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'MISSED_DEADLINE', NULL, ?, ?)`).run(
          sop.site || 'Plant A - Detroit', `SOP-LOG-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, sop.sop_id, sop.line, sop.product || 'All Products',
          sop.process_type, sop.title, sop.description || sop.title, sop.assigned_role || 'All Roles', un, sop.frequency_type || 'interval_minutes',
          sop.frequency_value || 30, ws, we, `Window ${ws} - ${we} closed without a confirm${un === 'SYSTEM' ? '' : ' by ' + un}.`, new Date(nowMs).toISOString());
        missKeys.add(sop.sop_id + '|' + ws + '|' + un);
        n++; rowCount++;
      }
    }
    savePoint(examined);
  }
  nextSopDueMs = nextDue;
  return n;
}














const QUEUE_ROLE_PAGES = {
  'Machine Operator': [2, 1, 3, 5, 7, 8, 11, 12, 13, 15, 16], 'Maintenance Technician': [1, 3, 5, 7, 11, 12, 13, 15, 16],
  'Supervisor': [1, 2, 3, 7, 8, 9, 11, 12, 13, 15, 16]
};
const QUEUE_VIEW_NAMES = { 1: 'Digital Andon Floor', 5: 'SMED & Changeovers', 7: 'TPM Autonomous Maint', 8: 'Quality & First-Time-Right', 11: 'Shift Handover Pack', 13: 'Flow & Standard Work' };
function sopQueueSource(s) {
  const pt = String((s && s.process_type) || '').toLowerCase();
  if (/autonomous|tpm|\bcil\b|\btbm\b/.test(pt)) return 'tpm';
  if (/changeover|smed/.test(pt)) return 'smed';
  if (/handover/.test(pt)) return 'handover';
  if (/quality|\bqc\b/.test(pt)) return 'qc';
  if (pt === 'kaizen') return 'kaizen';
  return isShiftSop(s) ? 'shift' : 'interval';
}
function sopQueueView(role, src) {
  const pages = QUEUE_ROLE_PAGES[role] || [];
  const want = { tpm: 7, smed: 5, handover: 11, qc: 8 }[src];
  return want && pages.includes(want) ? want : 13;
}

function queueQueryOf(SD) {
  const sc = (SD && SD.scope) || {};
  const one = v => (Array.isArray(v) && v.length === 1 ? v[0] : undefined);
  return { site: one(sc.sites), line: one(sc.lines), product: one(sc.products) };
}

function kaizenTaskOrder(a, b) {
  const ka = a.kaizen || {}, kb = b.kaizen || {};
  if (!!ka.overdue !== !!kb.overdue) return ka.overdue ? -1 : 1;
  const da = ka.due_date || '9999-99-99', db2 = kb.due_date || '9999-99-99';
  return da < db2 ? -1 : da > db2 ? 1 : 0;
}
function actionQueueFor(SD, user, nowMs, query) {
  const role = user && user.role;
  const floor = SOP_FLOOR_ROLES.includes(role);
  const comp = sopComplianceFor(SD, user, (query && (query.site || query.line || query.product)) ? query : queueQueryOf(SD), nowMs);
  const isOp = role === 'Machine Operator', isTech = role === 'Maintenance Technician', isSup = role === 'Supervisor';
  const items = [];
  if (!floor) {






    const open = comp.active_sops.filter(s => !s.is_committed_current_window && s.status !== 'COMMITTED_ON_TIME' && s.status !== 'STAGED');


    const ownKaizen = open.filter(s => s.kaizen && s.status !== 'STAGED' && (s.assigned_user ? s.assigned_user === user.username : s.assigned_role === role))
      .map(s => ({ kind: 'sop', source: 'kaizen', id: s.sop_id, sop_db_id: s.id, title: s.title, line: s.line, product: s.product, process_type: s.process_type,
        urgency_tier: s.urgency_tier, window_end: s.window_end, window_end_ms: Date.parse(s.window_end), kaizen: s.kaizen }))
      .sort(kaizenTaskOrder);
    return { personal: false, role, total: 0, items: [], own_kaizen: ownKaizen, open_sop_windows: open.length, open_sop_titles: open.map(s => s.title),
      by_source: {}, by_view: {}, andons_waiting_decision: 0, missed: { this_shift: 0, titles: [], waiting_after_miss: 0, tpm_signatures: 0, andons_escalated: 0 } };
  }
  for (const s of comp.active_sops) {
    if (!(s.window_open === true && !s.is_committed_current_window && s.status !== 'COMMITTED_ON_TIME' && s.status !== 'STAGED')) continue;
    const src = sopQueueSource(s);
    items.push({ kind: 'sop', source: src, id: s.sop_id, sop_db_id: s.id, title: s.title, line: s.line, product: s.product, process_type: s.process_type,
      frequency_type: s.frequency_type, frequency_value: s.frequency_value,
      urgency_tier: s.urgency_tier, previous_window_missed: !!s.previous_window_missed, window_end: s.window_end,
      window_end_ms: Date.parse(s.window_end), view: sopQueueView(role, src), kaizen: s.kaizen || undefined });
  }
  if (isOp || isTech) {
    for (const a of SD.prepare('SELECT * FROM changeover_studies WHERE COALESCE(acknowledged, 0) = 0 ORDER BY id ASC').all()) {
      items.push({ kind: 'smed', source: 'smed', id: a.changeover_id || `SMED-${a.id}`, title: a.activity, line: a.line_machine,
        product: [a.from_product, a.to_product].filter(Boolean).join(' -> '), urgency_tier: 'AMBER', view: 5 });
    }
  }
  for (const it of ms.queueExtras(user)) items.push(it);
  const users = sopFloorUsers();
  for (const r of SD.prepare('SELECT * FROM tpm_orders ORDER BY id ASC').all()) {
    const st = tpmOrderState(r, nowMs, users, user);
    const wait = (isOp || isTech) ? !!st.can_sign : (isSup ? (!!st.can_verify && !st.verified) : false);
    if (!wait) continue;
    items.push({ kind: 'tpm', source: 'tpm', id: r.order_id || `TPM-${r.id}`, title: r.step_name, line: r.line_machine, action: isSup ? 'verify' : 'sign', late: st.signoff_state === 'INCOMPLETE',
      urgency_tier: st.signoff_state === 'INCOMPLETE' ? 'RED' : r.f_tag_number ? 'RED' : 'AMBER', view: 7 });
  }
  for (const a0 of SD.prepare("SELECT * FROM andons WHERE status != 'Closed' ORDER BY id ASC").all()) {
    const a = { ...a0, raised_by_role: andonRaiserRole(a0) };
    const opDecides = a.status === 'Resolved' && a.raised_by_role !== 'Supervisor';
    const supDecides = a.status === 'Resolved' && a.raised_by_role === 'Supervisor' && a.operator_id === user.username;
    const wait = (isTech && ['Raised', 'Escalated', 'Acknowledged', 'In Progress'].includes(a.status)) || (isOp && opDecides) || (isSup && (a.status === 'Escalated' || supDecides));
    if (!wait) continue;
    items.push({ kind: 'andon', source: 'andon', id: a.andon_id, title: `Andon ${a.status}: ${a.category || ''}`.trim(), line: a.line, status: a.status, reopened: Number(a.reopened_count) || 0,
      action: a.status === 'Resolved' ? 'accept_reject' : (isTech ? (a.status === 'In Progress' ? 'resolve' : a.status === 'Acknowledged' ? 'assign' : 'respond') : 'watch'),
      urgency_tier: a.status === 'Escalated' ? 'FLICKERING_RED' : isCriticalOrHigh(a.priority) ? 'RED' : 'AMBER', view: 1 });
  }
  const by_source = {}, by_view = {};
  for (const it of items) { by_source[it.source] = (by_source[it.source] || 0) + 1; by_view[it.view] = (by_view[it.view] || 0) + 1; }


  const shiftFrom = comp.shift_schedule.current_shift.start_iso;
  const missRows = SD.prepare("SELECT title, sop_id FROM sop_compliance_logs WHERE status = 'MISSED_DEADLINE' AND "+NOROLE_SYS_MISS_EXCL+" AND COALESCE(window_end, '') > ? AND COALESCE(window_end, '') <= ? AND (operator_id = ? OR ((operator_id IS NULL OR operator_id = 'SYSTEM') AND assigned_role IN (?, 'All Roles'))) ORDER BY window_end DESC")
    .all(shiftFrom, new Date(nowMs).toISOString(), user.username, role);
  let tpmMissed = 0;
  for (const r of SD.prepare('SELECT * FROM tpm_orders').all()) { const st = tpmOrderState(r, nowMs, users, user); if (st.my_sign_state === 'MISSING' && !st.verified) tpmMissed++; }
  return {
    personal: true, role, total: items.length, items, by_source, by_view,
    andons_waiting_decision: items.filter(i => i.kind === 'andon' && i.action === 'accept_reject').length,
    missed: { this_shift: missRows.length, titles: Array.from(new Set(missRows.map(r => r.title))), waiting_after_miss: items.filter(i => i.previous_window_missed).length,
      tpm_signatures: tpmMissed, andons_escalated: items.filter(i => i.kind === 'andon' && i.status === 'Escalated').length },
    shift_start: shiftFrom
  };
}

function waitingSopsFor(SD, user, nowMs) {
  return actionQueueFor(SD, user, nowMs).items.filter(i => i.kind === 'sop')
    .sort((a, b) => a.window_end_ms - b.window_end_ms);
}






function visibleSopsFor(SD, user, query) {
  const { site, line, product } = query || {};
  let sopsQuery = 'SELECT * FROM standard_work_instructions WHERE active = 1';
  const sopsParams = [];


  if (user.role === 'Machine Operator' || user.role === 'Maintenance Technician') {
    sopsQuery += " AND (assigned_role = ? OR assigned_role = 'All Roles')";
    sopsParams.push(user.role);
  } else if (user.role === 'Supervisor') {
    sopsQuery += " AND (assigned_role = 'Supervisor' OR assigned_role = 'All Roles')";
  }

  if (site && site !== 'All Sites') {
    sopsQuery += " AND (site = ? OR site = 'All Sites' OR site IS NULL OR site = '')";
    sopsParams.push(site);
  }
  if (line && line !== 'All Lines') {


    sopsQuery += " AND (line = ? OR line LIKE ? OR ? LIKE line || ' %' OR line = 'All Lines' OR line IS NULL OR line = '')";
    sopsParams.push(line, line + ' %', line);
  }
  if (product && product !== 'All Products') {
    sopsQuery += " AND (product = ? OR product = 'All Products' OR product IS NULL OR product = '')";
    sopsParams.push(product);
  }
  sopsQuery += ' ORDER BY line, step ASC';


  const lineGone = new Map(); const productGone = new Map();
  const goneLine = l => { if (!lineGone.has(l)) lineGone.set(l, retiredLine(l)); return lineGone.get(l); };
  const goneProduct = (p, l) => { let m = productGone.get(l); if (!m) productGone.set(l, m = new Map()); if (!m.has(p)) m.set(p, retiredProduct(p, l)); return m.get(p); };
  return SD.prepare(sopsQuery).all(...sopsParams).filter(x => sopInUserScope(user, x) && !goneLine(x.line) && !goneProduct(x.product, x.line) && (!x.assigned_user || x.assigned_user === user.username));
}


function liveShiftSchedule(site, startStr, durHours, nowMs) {
  let z = null; try { z = require('../../site-time/server/msTime').zonedShiftSchedule(site, startStr, durHours, nowMs); } catch (e) { z = null; }
  return z || getShiftSchedule(startStr, durHours, new Date(nowMs));
}
function sopComplianceFor(SD, user, query, nowMs) {

  const shiftStartRow = SD.prepare("SELECT value FROM system_settings WHERE key = 'shift_start_time'").get();
  const shiftDurRow = SD.prepare("SELECT value FROM system_settings WHERE key = 'shift_duration_hours'").get();
  const cadenceMinRow = SD.prepare("SELECT value FROM system_settings WHERE key = 'production_cadence_minutes'").get();

  const shiftStartTime = shiftStartRow?.value || '08:00';
  const shiftDurationHours = Number(shiftDurRow?.value) || 8;
  const cadenceMinutes = Number(cadenceMinRow?.value) || 30;




  const compSite = (() => {
    const want = query && query.site ? String(query.site) : null;
    const ss = SD && SD.scope && Array.isArray(SD.scope.sites) ? SD.scope.sites : null;
    let ok = false;
    if (want) { try { ok = ss ? ss.includes(want) : (['System Administrator', 'Admin'].includes(user && user.role) || inAssignment(user, { site: want, line: null }, { managers: true })); } catch (e) { ok = false; } }
    return (ok ? want : null) || (ss && ss.length === 1 ? ss[0] : null) || (user && user.site) || null;
  })();
  const shiftSchedule = liveShiftSchedule(compSite, shiftStartTime, shiftDurationHours, nowMs);


  const activeSops = visibleSopsFor(SD, user, query);


  let logQuery = 'SELECT * FROM sop_compliance_logs WHERE 1=1';
  const logParams = [];
  if (user.role === 'Machine Operator') {
    logQuery += " AND (operator_id = ? OR (operator_id = 'SYSTEM' AND assigned_role = 'Machine Operator'))";
    logParams.push(user.username);
  } else if (user.role === 'Maintenance Technician') {
    logQuery += " AND (operator_id = ? OR (operator_id = 'SYSTEM' AND assigned_role = 'Maintenance Technician'))";
    logParams.push(user.username);
  }
  logQuery += ' ORDER BY id DESC LIMIT 150';
  const historyLogs = SD.prepare(logQuery).all(...logParams);




  const ownOnly = user.role === 'Machine Operator' || user.role === 'Maintenance Technician';
  const cnt = SD.prepare("SELECT SUM(status IN ('COMMITTED_ON_TIME', 'STAGED')) AS c, SUM(status = 'MISSED_DEADLINE' AND "+NOROLE_SYS_MISS_EXCL+") AS m FROM sop_compliance_logs WHERE 1=1"
    + (ownOnly ? " AND (operator_id = ? OR (operator_id = 'SYSTEM' AND assigned_role = ?))" : '')).get(...(ownOnly ? [user.username, user.role] : [])) || {};
  const committedCount = Number(cnt.c) || 0;
  const missedCount = Number(cnt.m) || 0;
  const totalEvaluated = committedCount + missedCount;
  const compliancePct = totalEvaluated > 0 ? Number(((committedCount / totalEvaluated) * 100).toFixed(1)) : null;


  const cadenceThreshold = new Date(nowMs - cadenceMinutes * 60000).toISOString();
  const shiftStartThreshold = shiftSchedule.current_shift.start_iso;


  const checkedInCadenceWindow = new Set();
  const checkedInShiftWindow = new Set();

  historyLogs.forEach(l => {
    if (l.status === 'COMMITTED_ON_TIME' && l.checked_at) {
      if (l.checked_at >= cadenceThreshold) checkedInCadenceWindow.add(l.sop_id);
      if (l.checked_at >= shiftStartThreshold) checkedInShiftWindow.add(l.sop_id);
    }
  });




  const floorMe = SOP_FLOOR_ROLES.includes(user.role);
  const recentMissedSopIds = new Set(
    SD.prepare("SELECT DISTINCT sop_id FROM sop_compliance_logs WHERE status = 'MISSED_DEADLINE' AND "+NOROLE_SYS_MISS_EXCL+" AND COALESCE(window_end, checked_at, '') > ?"
      + (floorMe ? " AND (operator_id IS NULL OR operator_id = 'SYSTEM' OR operator_id = ?)" : ''))
      .all(...[shiftStartThreshold].concat(floorMe ? [user.username] : [])).map(r => r.sop_id)
  );




  const prevShiftStartIso = new Date(new Date(shiftStartThreshold).getTime() - shiftDurationHours * 3600000).toISOString();
  const prevShiftMissedSopIds = new Set(
    SD.prepare("SELECT DISTINCT sop_id FROM sop_compliance_logs WHERE status = 'MISSED_DEADLINE' AND "+NOROLE_SYS_MISS_EXCL+" AND COALESCE(window_end, checked_at, '') > ? AND COALESCE(window_end, checked_at, '') <= ?"
      + (floorMe ? " AND (operator_id IS NULL OR operator_id = 'SYSTEM' OR operator_id = ?)" : ''))
      .all(...[prevShiftStartIso, shiftStartThreshold].concat(floorMe ? [user.username] : [])).map(r => r.sop_id)
  );


  const openAndons = SD.prepare("SELECT * FROM andons WHERE status != 'Closed'").all();
  const openAndonCount = openAndons.length;






  let countFlickering = 0;
  let countRed = 0;
  let countAmber = 0;
  let countGreen = 0;



  const me = user && ['Machine Operator', 'Maintenance Technician', 'Supervisor'].includes(user.role) ? user.username : undefined;



  const sopPlans = shiftPlans();
  const calOpen = ms.calendarFor();

  const shiftMemo = new Map();
  const inShiftOnce = (slotMs, windowEndMs, site) => { let m = shiftMemo; for (const k of [site, slotMs]) { if (!m.has(k)) m.set(k, new Map()); m = m.get(k); } if (!m.has(windowEndMs)) m.set(windowEndMs, inSiteShift(slotMs, planAt(windowEndMs, sopPlans), site)); return m.get(windowEndMs); };
  const openSlots = activeSops.map(s => ({ s, slot: sopSlotInfo(s, nowMs, cadenceMinutes, shiftSchedule, shiftDurationHours) }))
    .filter(x => x.slot.open && (x.slot.kaizen_once || (inShiftOnce(x.slot.slotMs, x.slot.windowEndMs, x.s.site) && !(calOpen.any && calOpen(x.slot.slotMs, x.s.site, x.s.line)))));

  const kzInfo = new Map();
  try {
    const kIds = [...new Set(openSlots.filter(x => x.slot.kaizen_once && x.s.kaizen_phase_id).map(x => x.s.kaizen_phase_id))];
    if (kIds.length) {
      const d = new Date(nowMs); const td = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      for (const r of db.prepare(`SELECT ph.phase_id, ph.name, ph.stage, ph.due_date, k.project_id, k.title FROM kaizen_phases ph JOIN kaizen_projects k ON k.project_id = ph.project_id WHERE ph.phase_id IN (${kIds.map(() => '?').join(',')})`).all(...kIds))
        kzInfo.set(r.phase_id, { project_id: r.project_id, project_title: r.title, task: r.name, stage: r.stage || null, due_date: r.due_date || null, overdue: !!r.due_date && r.due_date < td });
    }
  } catch (e) {  }
  const confirmsBy = new Map();
  if (openSlots.length) {
    const minSlot = new Date(Math.min(...openSlots.map(x => x.slot.slotMs))).toISOString();
    const rows = db.prepare("SELECT sop_id, operator_id, status, checked_at, window_start FROM sop_compliance_logs WHERE status IN ('STAGED', 'COMMITTED_ON_TIME') AND (checked_at >= ? OR window_start >= ?)" + (me ? ' AND operator_id = ?' : ''))
      .all(...[minSlot, minSlot].concat(me ? [me] : []));
    for (const r of rows) { if (!confirmsBy.has(r.sop_id)) confirmsBy.set(r.sop_id, []); confirmsBy.get(r.sop_id).push(r); }
  }
  const enrichedActiveSops = openSlots.map(({ s, slot }) => {
    const isShiftFrequency = isShiftSop(s);

    const mine = confirmsBy.get(s.sop_id) || [];
    const isCommitted = mine.some(r => r.status === 'COMMITTED_ON_TIME' && r.checked_at && r.checked_at >= slot.slotStart && r.checked_at <= slot.windowEnd);

    let urgencyTier = 'AMBER';
    let urgencyLabel = '🟡 PENDING IN ACTIVE WINDOW';
    const isStaged = !isCommitted && mine.some(r => r.status === 'STAGED' && r.window_start === slot.slotStart);
    const myConfirm = (isCommitted || isStaged) ? mine.filter(r => r.window_start === slot.slotStart).sort((a, b) => String(b.checked_at || '').localeCompare(String(a.checked_at || '')))[0] || null : null;
    let status = isCommitted ? 'COMMITTED_ON_TIME' : (isStaged ? 'STAGED' : 'PENDING');
    let previousWindowMissed = false;

    const kz = slot.kaizen_once ? (kzInfo.get(s.kaizen_phase_id) || { project_id: s.kaizen_project_id || null, stage: null, due_date: null, overdue: false }) : null;
    if (kz) {
      if (isCommitted || isStaged) { urgencyTier = 'GREEN'; urgencyLabel = '🟢 KAIZEN TASK ACKNOWLEDGED'; countGreen++; }
      else { urgencyTier = 'AMBER'; urgencyLabel = kz.overdue ? `🟡 KAIZEN TASK OPEN (due ${kz.due_date}, overdue)` : `🟡 KAIZEN TASK OPEN${kz.due_date ? ` (due ${kz.due_date})` : ''}`; countAmber++; }
    } else if (isCommitted || isStaged) {
      urgencyTier = 'GREEN';
      urgencyLabel = isShiftFrequency ? '🟢 SHIFT COMPLIANT (ON-TIME)' : '🟢 CADENCE COMPLIANT (ON-TIME)';
      countGreen++;
    } else {

      if (recentMissedSopIds.has(s.sop_id) || (isShiftFrequency && prevShiftMissedSopIds.has(s.sop_id))) {
        urgencyTier = 'FLICKERING_RED';


        urgencyLabel = isShiftFrequency ? '⚡ MISSED LAST SHIFT WINDOW' : '⚡ PREVIOUS WINDOW MISSED';


        status = 'PENDING';
        previousWindowMissed = true;
        countFlickering++;
      } else {





        const wStart = Date.parse(slot.slotStart), wEnd = Date.parse(slot.windowEnd);
        const leftPct = wEnd > wStart ? ((wEnd - nowMs) / (wEnd - wStart)) * 100 : 100;
        const leftMin = Math.max(0, Math.ceil((wEnd - nowMs) / 60000));
        if (leftPct <= 15) {
          urgencyTier = 'RED';
          urgencyLabel = isShiftFrequency ? `🔴 CRITICAL: SHIFT SOP WINDOW CLOSING (${leftMin}m left)` : `🔴 CRITICAL: WINDOW CLOSING (${leftMin}m left)`;
          countRed++;
        } else {
          urgencyTier = 'AMBER';
          urgencyLabel = isShiftFrequency ? `🟡 PENDING IN SHIFT SOP WINDOW (${leftMin}m left)` : '🟡 PENDING IN ACTIVE CADENCE WINDOW';
          countAmber++;
        }
      }
    }

    return {
      ...s,
      window_open: true,
      slot_start: slot.slotStart,
      window_end: slot.windowEnd,
      next_slot_start: slot.nextSlotStart,
      window_minutes: slot.winMin,
      is_committed_current_window: isCommitted,
      previous_window_missed: previousWindowMissed,
      committed_at: myConfirm ? myConfirm.checked_at : null,
      kaizen: kz || undefined,
      ...(kz ? { critical_safety: null, standard_sec: null } : {}),
      status,
      urgency_tier: urgencyTier,
      urgency_label: urgencyLabel,
      shift_window: {
        current_shift_name: shiftSchedule.current_shift.name,
        shift_time_range: `${shiftSchedule.current_shift.start_time} → ${shiftSchedule.current_shift.end_time}`,
        next_shift_name: shiftSchedule.next_shift.name,
        handover_summary: shiftSchedule.handover_summary
      }
    };
  }).filter(Boolean);



  const tierWeight = {
    'FLICKERING_RED': 0,
    'RED': 1,
    'AMBER': 2,
    'GREEN': 3
  };

  enrichedActiveSops.sort((a, b) => {
    const wa = tierWeight[a.urgency_tier] ?? 2;
    const wb = tierWeight[b.urgency_tier] ?? 2;
    if (wa !== wb) return wa - wb;
    return a.step - b.step;
  });

  const pendingCount = enrichedActiveSops.filter(s => !s.is_committed_current_window && s.status !== 'STAGED').length;









  let doneInSlot = false;
  if (activeSops.length && pendingCount === 0) {
    const openIds = new Set(openSlots.map(x => x.s.sop_id));
    const closedCur = activeSops.filter(s => !openIds.has(s.sop_id))
      .map(s => ({ s, slot: sopSlotInfo(s, nowMs, cadenceMinutes, shiftSchedule, shiftDurationHours) }))
      .filter(x => !x.slot.open && inSiteShift(x.slot.slotMs, planAt(x.slot.windowEndMs, sopPlans), x.s.site) && !(calOpen.any && calOpen(x.slot.slotMs, x.s.site, x.s.line))
        && !sopCreatedAfterSlot(x.s, x.slot.slotMs, x.slot.windowEndMs, nowMs));
    if (openSlots.length + closedCur.length > 0) {
      let allClosedDone = true;
      if (closedCur.length) {
        const minCur = new Date(Math.min(...closedCur.map(x => x.slot.slotMs))).toISOString();
        const cRows = db.prepare("SELECT sop_id, status, checked_at, window_start FROM sop_compliance_logs WHERE status IN ('STAGED', 'COMMITTED_ON_TIME') AND (checked_at >= ? OR window_start >= ?)" + (me ? ' AND operator_id = ?' : ''))
          .all(...[minCur, minCur].concat(me ? [me] : []));
        const bySop = new Map();
        for (const r of cRows) { if (!bySop.has(r.sop_id)) bySop.set(r.sop_id, []); bySop.get(r.sop_id).push(r); }
        allClosedDone = closedCur.every(({ s, slot }) => (bySop.get(s.sop_id) || []).some(r => r.window_start === slot.slotStart
          || (r.status === 'COMMITTED_ON_TIME' && r.checked_at && r.checked_at >= slot.slotStart && r.checked_at <= slot.windowEnd)));
      }
      doneInSlot = allClosedDone;
    }
  }

  return {
    summary: {
      compliance_pct: compliancePct,
      committed_on_time: committedCount,
      missed_count: missedCount,
      pending_count: pendingCount,
      total_active_sops: enrichedActiveSops.length,


      assigned_sops: activeSops.length,

      done_in_slot: doneInSlot,
      flickering_red_count: countFlickering,
      red_count: countRed,
      amber_count: countAmber,
      green_count: countGreen,
      open_andons_count: openAndonCount
    },
    shift_schedule: liveShiftSchedule(compSite, shiftStartTime, shiftDurationHours, nowMs),
    active_sops: enrichedActiveSops,
    not_scheduled_message: (!enrichedActiveSops.length && calOpen.any && activeSops.length && activeSops.every(s => calOpen.day(nowMs, s.site, s.line))) ? 'Not scheduled today' : null,
    history_log: historyLogs
  };
}











function navRingItems(SD, user, nowMs, query) {
  if (!user || user.role !== 'Supervisor') return [];
  const Q = actionQueueFor(SD, user, nowMs, query);
  const out = [];
  for (const i of Q.items) {
    let key = null;
    if (i.kind === 'sop' && (i.urgency_tier === 'RED' || i.urgency_tier === 'FLICKERING_RED')) key = `sop:${i.id}:${i.window_end}:${i.urgency_tier}`;



    else if (i.kind === 'andon' && i.status === 'Escalated') key = `andon:${i.id}:Escalated` + (i.reopened ? `:r${i.reopened}` : '');
    else if (i.kind === 'tpm' && i.late) key = `tpm:${i.id}:late`;
    if (!key) continue;
    out.push({ view: i.view, key, title: i.title }); out.push({ view: 15, key, title: i.title });
  }
  const shiftFrom = Q.shift_start;
  if (shiftFrom) {
    const rows = SD.prepare("SELECT log_id, sop_id, title, process_type, frequency_type, frequency_value FROM sop_compliance_logs WHERE status = 'MISSED_DEADLINE' AND "+NOROLE_SYS_MISS_EXCL+" AND COALESCE(window_end, '') > ? AND COALESCE(window_end, '') <= ? AND (operator_id = ? OR ((operator_id IS NULL OR operator_id = 'SYSTEM') AND assigned_role IN ('Supervisor', 'All Roles')))")
      .all(shiftFrom, new Date(nowMs).toISOString(), user.username);
    for (const r of rows) out.push({ view: sopQueueView(user.role, sopQueueSource(r)), key: `miss:${r.log_id}`, title: r.title });
  }
  return out;
}
function navRingSeen(username) {
  const m = {};
  try { for (const r of db.prepare('SELECT view_id, seen_keys FROM nav_ring_seen WHERE username = ?').all(username)) { try { m[r.view_id] = new Set(JSON.parse(r.seen_keys || '[]')); } catch (e) { m[r.view_id] = new Set(); } } } catch (e) {}
  return m;
}
function navRingsFor(SD, user, nowMs, query) {
  const items = navRingItems(SD, user, nowMs, query);
  const seen = navRingSeen(user.username);
  const views = {};
  for (const it of items) {
    if (seen[it.view] && seen[it.view].has(it.key)) continue;
    (views[it.view] = views[it.view] || []).push(it.key);
  }
  const counts = {};
  Object.keys(views).forEach(v => { counts[v] = new Set(views[v]).size; });
  return { role: user.role, rings: counts, keys: views };
}



function sopCheckItem(sop, slot, checkedAt) {
  return { id: sop.id, sop_id: sop.sop_id, status: 'STAGED', is_committed_current_window: false, urgency_tier: 'GREEN',
    committed_at: checkedAt, slot_start: slot.slotStart, window_end: slot.windowEnd, next_slot_start: slot.nextSlotStart, window_open: true };
}

function register(app) {

  app.get('/api/config/sops', requireAuth, (req, res) => {
    const SD = scopedDb(req, res); if (!SD) return;
    const { line, process_type } = req.query;
    let sql = 'SELECT * FROM standard_work_instructions WHERE active = 1';
    const params = [];

    if (process_type) { sql += ' AND process_type = ?'; params.push(process_type); }
    sql += ' ORDER BY line, process_type, step ASC';
    const rows = SD.prepare(sql).all(...params);

    const t5 = require('../../five-s/server/ms5s').typeInfo();
    res.json(rows.map(r => (t5[r.sop_id] ? Object.assign(r, { sop_type: '5S', five_s_places: t5[r.sop_id].places, optimum_place_id: t5[r.sop_id].optimum_place_id }) : Object.assign(r, { sop_type: 'normal' }))));
  });

  app.post('/api/config/sops', requireAuth, requireRole(['System Administrator', 'Admin', 'Continuous Improvement Lead']), async (req, res) => {
    const { step, title, description, standard_sec, critical_safety, process_type, frequency_type, frequency_value, duration_window_mins } = req.body;



    const sopTypeIn = req.body.sop_type === undefined || req.body.sop_type === null || req.body.sop_type === '' ? 'normal' : req.body.sop_type;
    const sopType = typeof sopTypeIn === 'string' && sopTypeIn.trim().toLowerCase() === '5s' ? '5S' : typeof sopTypeIn === 'string' && sopTypeIn.trim().toLowerCase() === 'normal' ? 'normal' : null;


    const ciAuthor = req.user.role === 'Continuous Improvement Lead';
    if (ciAuthor && sopType !== '5S') return res.status(403).json({ error: "Forbidden: the CI Lead creates only 5S SOPs (SOP type '5S' with its optimum photo); normal SOPs are authored by the admin." });
    if (!sopType) return res.status(400).json({ error: "Validation Error: sop_type must be 'normal' or '5S'." });
    const five = require('../../five-s/server/ms5s');
    if (sopType === 'normal' && req.body.optimum_photo !== undefined && req.body.optimum_photo !== null && req.body.optimum_photo !== '') return res.status(400).json({ error: 'Validation Error: optimum_photo is only for a 5S SOP (choose the SOP type 5S).' });
    if (sopType === '5S') {
      if (String(process_type || '') === 'kaizen') return res.status(400).json({ error: 'Validation Error: a Kaizen SOP cannot be a 5S SOP.' });
      const why = five.photoProblem(req.body.optimum_photo);
      if (why) return res.status(400).json({ error: `Validation Error: a 5S SOP needs its optimum photo (${why}).` });
    }

    if (process_type !== undefined && process_type !== null && process_type !== '' && !SOP_PROCESS_TYPES.includes(String(process_type))) {
      return res.status(400).json({ error: `Validation Error: process_type must be one of ${SOP_PROCESS_TYPES.join(', ')}.` });
    }
    if (!title || typeof title !== 'string' || !title.trim()) return res.status(400).json({ error: 'title is required.' });

    const csFlag = typeof critical_safety === 'boolean' || critical_safety === 0 || critical_safety === 1;
    const csValue = csFlag ? (critical_safety ? 1 : 0) : critical_safety;
    if (title.length > 200 || badText(description, 5000) || (!csFlag && badText(critical_safety, 1000))) return res.status(400).json({ error: 'title, description or critical_safety exceed the allowed length.' });
    if (frequency_type !== undefined && !['interval_minutes', 'hours', 'once_per_shift', 'per_shift', 'shift'].includes(frequency_type)) return res.status(400).json({ error: 'Invalid frequency_type. Allowed: interval_minutes, hours, once_per_shift, per_shift, shift.' });
    if (frequency_value !== undefined && (frequency_type === undefined || frequency_type === 'interval_minutes' || frequency_type === 'hours') && !(Number.isInteger(strictNum(frequency_value)) && strictNum(frequency_value) >= 1 && strictNum(frequency_value) <= 1440)) return res.status(400).json({ error: 'frequency_value must be a whole number from 1 to 1440.' });
    if (duration_window_mins !== undefined && !(Number.isInteger(strictNum(duration_window_mins)) && strictNum(duration_window_mins) >= 1 && strictNum(duration_window_mins) <= 1440)) return res.status(400).json({ error: 'duration_window_mins must be a whole number from 1 to 1440.' });
    if (standard_sec !== undefined && !(strictNum(standard_sec) >= 0 && strictNum(standard_sec) <= 86400)) return res.status(400).json({ error: 'standard_sec must be a non-negative number.' });


    const arr = v => Array.isArray(v) ? v.filter(Boolean) : (v ? [v] : []);
    const roles = arr(req.body.roles).length ? arr(req.body.roles) : arr(req.body.assigned_role);
    const SOP_ROLES = ['Machine Operator', 'Maintenance Technician', 'Supervisor', 'All Roles'];
    if (!roles.length) return res.status(400).json({ error: 'SOP not created: a role is required (choose at least one of ' + SOP_ROLES.join(', ') + ').' });
    if (roles.some(r => !SOP_ROLES.includes(r))) return res.status(400).json({ error: 'Invalid roles. Allowed: ' + SOP_ROLES.join(', ') });
    const md = {
      sites: db.prepare('SELECT DISTINCT name FROM master_sites WHERE active = 1').all().map(r => r.name),
      lines: db.prepare('SELECT DISTINCT site_name, name FROM master_lines WHERE active = 1').all(),
      products: db.prepare('SELECT DISTINCT line_name, name FROM master_products WHERE active = 1').all()
    };
    if (ciAuthor) {
      md.lines = md.lines.filter(l => five.mayAuthor(req.user, { site: l.site_name, line: l.name }));
      md.sites = md.sites.filter(n => md.lines.some(l => l.site_name === n));
      const outS = req.body.sites === 'ALL' ? [] : arr(req.body.sites || req.body.site).filter(n => !md.sites.includes(n));
      const lr = req.body.lines || req.body.line;
      const outL = lr === 'ALL' ? [] : arr(lr).filter(n => !md.lines.some(l => l.name === n));
      if (outS.length || outL.length) return res.status(403).json({ error: `Forbidden: outside your plants/lines: ${outS.concat(outL).join(', ')}. The CI Lead creates 5S SOPs only for his assigned plants and lines; nothing was created.` });
    }
    let sites = req.body.sites === 'ALL' ? md.sites : arr(req.body.sites || req.body.site);

    if (!sites.length) return res.status(400).json({ error: 'SOP not created: at least one site (plant) is required.' });


    if (md.sites.length) {
      const unknownSites = sites.filter(n => !md.sites.includes(n));
      if (unknownSites.length) {
        const retiredS = unknownSites.filter(n => { try { return !!db.prepare('SELECT 1 FROM master_sites WHERE name = ? AND active = 0').get(String(n)); } catch (e) { return false; } });
        return res.status(400).json({ error: `SOP not created: unknown plant ${unknownSites.map(n => `'${n}'`).join(', ')}${retiredS.length ? ` (retired: ${retiredS.join(', ')})` : ''}; choose plants of the master data (Sites, Lines & SKUs). Nothing was created.`, unknown_sites: unknownSites });
      }
    }
    const lineReq = req.body.lines || req.body.line;
    const combos = [];


    const lineRowsQ = db.prepare('SELECT COUNT(*) AS n, SUM(CASE WHEN active = 1 THEN 1 ELSE 0 END) AS a FROM master_lines WHERE site_name = ? AND name = ?');
    const isRetiredLine = (site, line) => {
      if (typeof site !== 'string' || typeof line !== 'string') return false;
      const r = lineRowsQ.get(site, line);
      return !!r && r.n > 0 && !r.a;
    };
    const retiredCombos = new Set();
    for (const site of sites) {
      const siteLines = md.lines.filter(l => l.site_name === site).map(l => l.name);
      const lines = lineReq === 'ALL' ? siteLines : arr(lineReq).filter(l => siteLines.includes(l) || isRetiredLine(site, l) || !siteLines.length);
      for (const line of lines) {
        const lineProducts = md.products.filter(p => p.line_name === line).map(p => p.name);
        const prodReq = req.body.products || req.body.product;
        const products = prodReq === 'ALL' ? lineProducts : arr(prodReq).filter(p => lineProducts.includes(p) || !lineProducts.length);
        for (const product of (products.length ? products : [])) {
          for (const role of roles) {
            const c = { site, line, product, role };
            if (lineReq !== 'ALL' && !siteLines.includes(line) && isRetiredLine(site, line)) retiredCombos.add(c);
            combos.push(c);
          }
        }
      }
    }
    if (!combos.length) return res.status(400).json({ error: 'The chosen roles, sites, lines and products give no valid combination.' });
    if (ciAuthor && combos.some(c => !five.mayAuthor(req.user, c))) return res.status(403).json({ error: 'Forbidden: the CI Lead creates 5S SOPs only for his assigned plants and lines; nothing was created.' });
    {
      const dupQ = db.prepare('SELECT 1 FROM standard_work_instructions WHERE (active = 1 OR line_retired = 1) AND title = ? AND site = ? AND line = ? AND product = ? AND assigned_role = ? AND frequency_type = ? AND frequency_value = ? LIMIT 1');
      const fresh = combos.filter(c => !dupQ.get(title, c.site, c.line, c.product, c.role, frequency_type || 'interval_minutes', Number(frequency_value || 30)));
      if (!fresh.length) return res.status(409).json({ error: 'An active SOP with this title, scope and frequency already exists.' });
      combos.length = 0; combos.push(...fresh);
    }
    if (combos.length > 500) return res.status(400).json({ error: `Scope expands to ${combos.length} rows; the limit is 500. Narrow the selection.` });
    let optimumFile = null;
    if (sopType === '5S') {
      optimumFile = await five.saveOptimum(req.body.optimum_photo, 'sop-' + crypto.randomUUID().slice(0, 8));
      if (!optimumFile.ok) return res.status(503).json({ error: `The optimum photo could not be stored (${optimumFile.reason}). The SOP was not created; please try again.` });
    }
    const cleanPrefix = (process_type || 'SW').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4) || 'SOP';
    const stmt = db.prepare(`
    INSERT INTO standard_work_instructions (site, sop_id, process_type, line, product, step, title, description, frequency_type, frequency_value, assigned_role, standard_sec, critical_safety, duration_window_mins, active, kaizen_paused, line_retired, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
  `);


    const createdIso = new Date().toISOString();
    const ids = [];
    for (const c of combos) {
      const sopId = `SOP-${cleanPrefix}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
      const result = stmt.run(c.site, sopId, process_type || 'standard_work', c.line, c.product, step || 1, title, description || '',
        frequency_type || 'interval_minutes', frequency_value || 30, c.role, standard_sec || 60, csValue || 'Standard PPE required',
        Number(duration_window_mins) || 5, retiredCombos.has(c) ? 0 : 1, retiredCombos.has(c) ? 1 : 0, createdIso);
      ids.push(sopId);
      const { optimum_photo: _op, ...auditBody } = req.body;
      logAudit('standard_work_instructions', result.lastInsertRowid, 'CREATE', req.user.username, null, { ...auditBody, sop_type: sopType, expanded: c });
    }
    let optimumPlaceId = null;
    if (optimumFile) optimumPlaceId = five.attachOwned(ids.map((sid, i) => ({ sop_id: sid, site: combos[i].site, line: combos[i].line })), title, description, optimumFile, req.user.username);
    res.status(201).json({ success: true, created: ids.length, sop_ids: ids, sop_id: ids[0], id: undefined, sop_type: sopType, optimum_place_id: optimumPlaceId });
  });

  app.delete('/api/config/sops/:id', requireAuth, requireRole(['System Administrator', 'Admin']), (req, res) => {
    if (!db.prepare('SELECT 1 FROM standard_work_instructions WHERE (id = ? OR sop_id = ?) AND (active = 1 OR line_retired = 1 OR kaizen_paused = 1)').get(req.params.id, req.params.id)) return res.status(404).json({ error: 'SOP not found.' });

    const sopBefore = db.prepare('SELECT * FROM standard_work_instructions WHERE (id = ? OR sop_id = ?) AND active = 1').all(req.params.id, req.params.id).map(auditSnapshot);
    const r = db.prepare('UPDATE standard_work_instructions SET active = 0, kaizen_paused = 0, line_retired = 0 WHERE id = ? OR sop_id = ?').run(req.params.id, req.params.id);
    logAudit('standard_work_instructions', req.params.id, 'DELETE', req.user.username,
      sopBefore.length === 1 ? sopBefore[0] : (sopBefore.length ? { rows: sopBefore } : null), { deleted_id: req.params.id, active: 0, deleted: r.changes });
    res.json({ success: true, deleted: r.changes });
  });



  app.patch('/api/config/sops/:id', requireAuth, requireRole(['System Administrator', 'Admin']), (req, res) => {
    const SOP_ROLES = ['Machine Operator', 'Maintenance Technician', 'Supervisor', 'All Roles'];
    const body = req.body || {};
    const extra = Object.keys(body).filter(k => k !== 'assigned_role');
    if (extra.length) return res.status(400).json({ error: 'Only assigned_role can be changed here; not allowed: ' + extra.join(', ') });
    const role = body.assigned_role;
    if (typeof role !== 'string' || !SOP_ROLES.includes(role)) return res.status(400).json({ error: 'Invalid role. Allowed: ' + SOP_ROLES.join(', ') });
    if (!/^\d+$/.test(String(req.params.id))) return res.status(400).json({ error: 'SOP id must be a number.' });
    const row = db.prepare('SELECT id, sop_id, assigned_role FROM standard_work_instructions WHERE id = ?').get(Number(req.params.id));
    if (!row) return res.status(404).json({ error: 'SOP not found.' });
    if (row.assigned_role === role) return res.json({ success: true, id: row.id, sop_id: row.sop_id, assigned_role: role, changed: 0 });
    db.prepare('UPDATE standard_work_instructions SET assigned_role = ? WHERE id = ?').run(role, row.id);
    noteRoleChange(row.sop_id, Date.now());
    logAudit('standard_work_instructions', row.id, 'UPDATE_ROLE', req.user.username, { assigned_role: row.assigned_role }, { assigned_role: role });
    res.json({ success: true, id: row.id, sop_id: row.sop_id, previous_role: row.assigned_role, assigned_role: role, changed: 1 });
  });

  app.get('/api/sops/compliance', requireAuth, (req, res) => {
    const SD = scopedDb(req, res); if (!SD) return;
    try { sweepClosedSopWindows(false); } catch (e) { console.error('SOP sweep failed:', e.message); }
    try { sweepTpmDue(Date.now()); } catch (e) { console.error('TPM due sweep failed:', e.message); }
    res.json(sopComplianceFor(SD, req.user, req.query, Date.now()));
  });
  app.get('/api/nav-rings', requireAuth, (req, res) => {
    const SD = scopedDb(req, res); if (!SD) return;
    const nowMs = Date.now();
    try { sweepClosedSopWindows(false); } catch (e) { console.error('SOP sweep failed:', e.message); }
    try { sweepTpmDue(nowMs); } catch (e) { console.error('TPM due sweep failed:', e.message); }
    try { sweepAndonSla(); } catch (e) { console.error('andon SLA sweep failed:', e.message); }
    if (req.user.role !== 'Supervisor') return res.json({ role: req.user.role, rings: {}, keys: {} });
    res.json(navRingsFor(SD, req.user, nowMs, req.query));
  });

  app.post('/api/nav-rings/seen', requireAuth, (req, res) => {
    const SD = scopedDb(req, res); if (!SD) return;
    const view = parseInt(String((req.body && req.body.view) ?? ''), 10);
    if (!Number.isInteger(view) || view < 1 || view > 99) return res.status(400).json({ error: 'view must be a page number' });
    if (req.user.role !== 'Supervisor') return res.json({ success: true, rings: {} });
    const nowMs = Date.now();
    const sel = (req.body && req.body.scope) || req.query;
    const present = navRingItems(SD, req.user, nowMs, sel).filter(i => i.view === view).map(i => i.key);
    const prev = navRingSeen(req.user.username)[view] || new Set();
    const keep = Array.from(new Set([...present, ...[...prev].filter(k => k.startsWith('miss:'))])).slice(-500);
    db.prepare("INSERT INTO nav_ring_seen (username, view_id, seen_keys, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(username, view_id) DO UPDATE SET seen_keys = excluded.seen_keys, updated_at = excluded.updated_at")
      .run(req.user.username, view, JSON.stringify(keep), new Date(nowMs).toISOString());
    res.json({ success: true, ...navRingsFor(SD, req.user, nowMs, sel) });
  });



  app.get('/api/action-queue', requireAuth, (req, res) => {
    const SD = scopedDb(req, res); if (!SD) return;
    const nowMs = Date.now();
    try { sweepClosedSopWindows(false); } catch (e) { console.error('SOP sweep failed:', e.message); }
    try { sweepTpmDue(nowMs); } catch (e) { console.error('TPM due sweep failed:', e.message); }
    try { sweepAndonSla(); } catch (e) { console.error('andon SLA sweep failed:', e.message); }
    res.json(actionQueueFor(SD, req.user, nowMs, req.query));
  });

  app.post('/api/sops/:id/check', requireAuth, async (req, res) => {
    const sopIdParam = req.params.id;
    const user = req.user;
    if (refuseNotText(res, req.body, ['notes', 'comment'])) return;

    const sop = db.prepare('SELECT * FROM standard_work_instructions WHERE (id = ? OR sop_id = ?) AND active = 1').get(sopIdParam, sopIdParam);
    if (!sop) {
      return res.status(404).json({ error: 'SOP not found or inactive.' });
    }
    if (!sopInUserScope(user, sop)) {
      return res.status(403).json({ error: 'Forbidden: this SOP is outside your assigned site, line or product.' });
    }

    const floorRoles = ['Machine Operator', 'Maintenance Technician', 'Supervisor'];
    const sopRole = sop.assigned_role;

    if (!sopRole) return res.status(403).json({ error: 'Forbidden: this SOP has no role yet; the admin must assign one before it can be confirmed.' });
    if (!(sopRole !== 'All Roles' ? sopRole === user.role : floorRoles.includes(user.role))) {
      return res.status(403).json({ error: `Forbidden: this SOP is assigned to ${sopRole || 'All Roles'}; your role ${user.role} cannot confirm it.` });
    }

    if (sop.assigned_user && sop.assigned_user !== user.username) return res.status(403).json({ error: `Forbidden: this Kaizen SOP is assigned to ${sop.assigned_user}; only that person confirms it.` });


    if (retiredLine(sop.line)) {
      return res.status(409).json({ error: `SOP not confirmed: line ${String(sop.line).trim()} is retired (no longer active); nothing was staged.`, retired: 'line' });
    }
    if (retiredProduct(sop.product, sop.line)) {
      return res.status(409).json({ error: `SOP not confirmed: product ${String(sop.product).trim()} on ${String(sop.line || '').trim()} is retired (no longer active); nothing was staged.`, retired: 'product' });
    }

    const get = k => db.prepare('SELECT value FROM system_settings WHERE key = ?').get(k)?.value;
    const shiftDur = Number(get('shift_duration_hours')) || 8;
    const slot = sopSlotInfo(sop, Date.now(), Number(get('production_cadence_minutes')) || 30,
      getShiftSchedule(get('shift_start_time') || '08:00', shiftDur, new Date()), shiftDur);
    if (!slot.open) {
      return res.status(409).json({ error: 'Window closed: this SOP can only be confirmed inside its window.', window_open: false, next_slot_start: slot.nextSlotStart });
    }


    if (!slot.kaizen_once && !inSiteShift(slot.slotMs, planAt(slot.windowEndMs, shiftPlans()), sop.site)) {
      return res.status(409).json({ error: 'Outside the scheduled shift: no SOP window is open now.', window_open: false, in_scheduled_shift: false, next_slot_start: slot.nextSlotStart });
    }


    let ackComment = null;
    if (sop.process_type === 'kaizen') {
      ackComment = typeof req.body.comment === 'string' ? req.body.comment.trim() : '';
      if (ackComment.length < 3) return res.status(400).json({ error: 'This Kaizen SOP needs a progress comment: write what you did for the project (at least 3 characters), then confirm again.', comment_required: true });
      if (ackComment.length > 1000) return res.status(400).json({ error: 'The progress comment is too long (1000 characters at most).', comment_required: true });
    }

    const five = require('../../five-s/server/ms5s');
    const need5s = five.required(sop.sop_id);
    let photos5s = null;
    if (need5s.length) {
      const v5 = five.validatePhotos(need5s, req.body.photos_5s);
      if (v5.error) return res.status(400).json({ error: v5.error, five_s_required: need5s });
      photos5s = v5.list;
    }




    if (photos5s) {
      if (sopCommittedIn(sop.sop_id, slot.slotStart, slot.windowEnd, user.username)) {
        return res.status(409).json({ error: 'Already finalised in this window.', window_open: true, slot_start: slot.slotStart, next_slot_start: slot.nextSlotStart });
      }
      const sv = await five.saveFiles(photos5s, sop);
      if (sv.error) return res.status(503).json({ error: sv.error, five_s_required: need5s });
      photos5s = sv.list;
    }


    const stagedRow = db.prepare("SELECT log_id FROM sop_compliance_logs WHERE sop_id = ? AND status = 'STAGED' AND window_start = ? AND operator_id = ? LIMIT 1").get(sop.sop_id, slot.slotStart, user.username);
    if (stagedRow) {
      const nowRe = new Date().toISOString();
      db.prepare("UPDATE sop_compliance_logs SET operator_id = ?, checked_at = ?, notes = ?, ack_comment = ? WHERE log_id = ?")
        .run(user.username, nowRe, req.body.notes || `Staged check by ${user.name} (${user.role}), replaced ${nowRe}.`, ackComment, stagedRow.log_id);
      logAudit('sop_compliance_logs', stagedRow.log_id, 'CHECK_RESTAGED', user.username, null, { sop_id: sop.sop_id, checked_at: nowRe });
      const five5r = photos5s ? five.store(sop, stagedRow.log_id, user, photos5s) : undefined;
      return res.json({ five_s: five5r, comment: ackComment || undefined, success: true, staged: true, replaced: true, log_id: stagedRow.log_id, sop_id: sop.sop_id, status: 'STAGED', checked_at: nowRe, final_at: slot.windowEnd, item: sopCheckItem(sop, slot, nowRe) });
    }
    if (sopCommittedIn(sop.sop_id, slot.slotStart, slot.windowEnd, user.username)) {
      return res.status(409).json({ error: 'Already finalised in this window.', window_open: true, slot_start: slot.slotStart, next_slot_start: slot.nextSlotStart });
    }
    const now = new Date().toISOString();
    const thirtyMinsAgo = slot.slotStart;
    const logId = `SOP-LOG-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;


    const stmt = db.prepare(`
    INSERT INTO sop_compliance_logs (site, log_id, sop_id, line, product, process_type, title, description, assigned_role, operator_id, frequency_type, frequency_value, window_start, window_end, status, checked_at, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'STAGED', ?, ?, ?)
  `);
    stmt.run(
      sop.site || 'Plant A - Detroit',
      logId,
      sop.sop_id,
      sop.line,
      sop.product || 'All Products',
      sop.process_type,
      sop.title,
      sop.description || sop.title,
      sop.assigned_role || user.role,
      user.username,
      sop.frequency_type || 'interval_minutes',
      sop.frequency_value || 30,
      thirtyMinsAgo,
      slot.windowEnd,
      now,
      req.body.notes || `Committed on-time check by ${user.name} (${user.role}). Verified adherence to standard work instructions.`,
      now
    );

    if (ackComment) db.prepare('UPDATE sop_compliance_logs SET ack_comment = ? WHERE log_id = ?').run(ackComment, logId);
    logAudit('sop_compliance_logs', logId, 'CHECK_STAGED', user.username, null, { sop_id: sop.sop_id, checked_at: now, comment: ackComment || undefined });
    const five5 = photos5s ? five.store(sop, logId, user, photos5s) : undefined;

    res.json({
      five_s: five5,
      comment: ackComment || undefined,
      success: true,
      log_id: logId,
      sop_id: sop.sop_id,
      status: 'STAGED',
      staged: true,
      checked_at: now,
      final_at: slot.windowEnd,
      item: sopCheckItem(sop, slot, now),
      message: slot.kaizen_once ? `Kaizen task ${sop.sop_id} acknowledged with your progress comment; it is final when the project leaves this stage.` : `SOP ${sop.sop_id} staged; it can be resent until ${slot.windowEnd}, then it is final.`
    });
  });

  app.post('/api/sops/auto-missed-sweep', requireAuth, (req, res) => {

    const swept = sweepClosedSopWindows(true);
    sweepAndonSla();
    let tpmMissed = 0;
    try { tpmMissed = sweepTpmDue(Date.now()); } catch (e) { console.error('TPM due sweep failed:', e.message); }
    res.json({ success: true, swept_missed_count: swept, tpm_missing_signers_recorded: tpmMissed });
  });
}

module.exports = { register, actionQueueFor, kaizenTaskOrder, liveShiftSchedule, noteScopeGrant, queueQueryOf, sopComplianceFor, sweepClosedSopWindows, visibleSopsFor, waitingSopsFor };
