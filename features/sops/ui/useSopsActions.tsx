
import { AlertTriangle, CheckCircle2, Filter, Gauge, Layers, PlusCircle, RefreshCw, ShieldAlert, Square, X } from 'lucide-react';
import React from 'react';
import { useApp } from '@app/AppContext';
import { AndonNotes } from '@features/andon/ui/AndonNotes';
import { FiveSBadge, FiveSRowResult } from '@features/five-s/ui/FiveS';
import { API_BASE } from '@shared/api';
import { BusyButton } from '@shared/BusyButton';
import { DT24, HM24 } from '@shared/fmtTime';
import { pctNA, plantHm } from '@shared/format';
import { lineHitC, textHasLineC } from '@shared/lines';
import { LoadingSpinner } from '@shared/LoadingSpinner';
import { isCriticalOrHigh } from '@shared/priority';
import { TableSearchBox } from '@shared/TableSearchBox';

export function useSopsActions() {
  const {
    FIELD_EMPTY_MSG, FIELD_EMPTY_SUB, actionUrgencyFilter, activeLine, activeProduct, activeProductIdeal,
    activeSite, activeWindowEnd, activeWindowStart, allStagedList, allowedPages, andonIsEscalatedC,
    andonWaitsForMe, andonWaitsForOperator, andons, authFetch, busyKeys, cadenceByLine, cadenceMinutes,
    cadenceOutsideShift, cadenceSecondsRemaining, cadenceWindowOpen, windowLoading, calcAvailability, calcOee, calcPerformance,
    calcQuality, calcThroughput, changeoverData, concernQueue, currentUser, formatCurrentDateTime,
    handleAcknowledgeChangeover, handleAcknowledgeTpm, handleCheckSop, handleVerifyTpm, isKzSop,
    isQueueActorRole, isSopRelevantToScope, lc, lcEmpty, lcFilled, liveCalc, nextSlotStart, oeeBlockMsg,
    oeeBlocked, oeeDraftLine, oeeHintRow, oeeInput, oeeNoticeLines, prodPostReason, prodReasonLine, pushToast,
    queueFocusGuardRef, ready, refusedInRow2, renderAndonSeen, renderKaizenTask, renderSopBlocked,
    renderSopNeeds, rv, selectedLines, sopReadFailed, siteTzRef, serverOffsetRef, setActionUrgencyFilter, setActivePage, setSmedQueueTick,
    setTableSearches, slotCap, slotLenMin, smedQueue, sopCheckingIds, sopCommitBlock, sopComplianceSummary,
    sopNeedsMyAction, sopNoAnswer, sopsList, stagedNotification, submitWindowRecord, tableSearches, tpmData,
    userRole,
  } = useApp();


  const sopOwnWindow = (s: any) => {
    const we = Date.parse(s && s.window_end); if (!Number.isFinite(we)) return null;
    const ws = Date.parse(s.window_start || s.slot_start || '');
    const tz = siteTzRef.current || undefined;
    const left = Math.ceil((we - (Date.now() + (serverOffsetRef.current || 0))) / 60000);
    return (
      <div data-testid="queue-sop-window" data-sop-id={String(s.id)} style={{ fontSize: '11px', color: left > 0 ? '#fbbf24' : 'var(--text-dim)' }}>
        SOP window {Number.isFinite(ws) ? plantHm(ws, tz) + '-' : 'until '}{plantHm(we, tz)}{left > 0 ? ` - closes in ${left} min` : ' - closed'}
      </div>
    );
  };
  const cadenceText = (s: any): string => {
    const ft = String(s?.frequency_type || ''); const fv = parseInt(String(s?.frequency_value || ''), 10);
    if (isKzSop(s) || ft === 'once_per_task') return 'once per task';
    if (['once_per_shift', 'per_shift', 'shift'].includes(ft) || String(s?.frequency_value || '').toLowerCase().includes('shift')) return 'once per shift';
    if (ft === 'hours') return `every ${fv > 0 ? fv : 1} h`;
    if (ft === 'order' || ft === 'per_order') return 'per order';
    return `every ${fv > 0 ? fv : 30} min`;
  };





  const runQueueAction = (s: any, ev?: React.MouseEvent) => {
    const btn = (ev && (ev.currentTarget as HTMLElement)) || (document.activeElement as HTMLElement | null);
    const res = s.queue_action();
    try {
      if (!btn || !btn.getAttribute || btn.getAttribute('data-testid') !== 'queue-action') return res;
      const all = Array.from(document.querySelectorAll('[data-testid="queue-action"]')) as HTMLElement[];
      const ix = all.indexOf(btn);
      const myId = btn.getAttribute('data-queue-id');
      const nextId = ix >= 0 && ix + 1 < all.length ? all[ix + 1].getAttribute('data-queue-id') : ix > 0 ? all[ix - 1].getAttribute('data-queue-id') : null;
      const box = btn.closest('.table-container') as HTMLElement | null;
      const card = btn.closest('.card') as HTMLElement | null;
      const lost = () => { const a = document.activeElement; return !a || a === document.body || a.tagName === 'BODY'; };
      const q = (id: string | null) => { if (!id) return null; const x = Array.from(document.querySelectorAll('[data-testid="queue-action"]')).find(e => e.getAttribute('data-queue-id') === id); return (x as HTMLButtonElement | undefined) || null; };
      const fix = () => {
        if (!lost()) return;
        const own = q(myId); if (own && !own.disabled) { own.focus(); return; }
        const n = q(nextId); if (n && !n.disabled) { n.focus(); return; }
        let b: HTMLElement | null = box && box.isConnected ? box : null;
        if (!b && card && card.isConnected) b = (card.querySelector('.table-container') as HTMLElement | null) || card;
        if (!b) b = document.getElementById('main-content');
        if (!b) return;
        if (!b.hasAttribute('tabindex')) b.setAttribute('tabindex', '-1');
        try { b.focus({ preventScroll: true }); } catch (_) { b.focus(); }
      };
      if (queueFocusGuardRef.current) queueFocusGuardRef.current();
      const mo = new MutationObserver(fix);
      let t: any = null;
      const stop = () => {
        mo.disconnect(); if (t) clearTimeout(t);
        document.removeEventListener('pointerdown', stop, true);
        if (queueFocusGuardRef.current === stop) queueFocusGuardRef.current = null;
      };
      mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
      document.addEventListener('pointerdown', stop, true);
      t = setTimeout(stop, 8000);
      queueFocusGuardRef.current = stop;
      Promise.resolve(res).finally(() => { setTimeout(fix, 60); setTimeout(fix, 250); });
    } catch (_) {  }
    return res;
  };
  const doneSmedQueueTask = async (c: any) => {
    try {
      const r = await authFetch(`${API_BASE}/changeover/${encodeURIComponent(c.co_id)}/tasks/${encodeURIComponent(c.task_id)}/done`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      if (!r.ok) { let m = 'HTTP ' + r.status; try { const j = await r.json(); m = j.error || m; } catch (_) {  } pushToast({ key: 'smed-q-' + c.id, kind: 'error', text: 'Changeover task not done: ' + m, testid: 'smed-queue-refused' }); }
      else pushToast({ key: 'smed-q-' + c.id, kind: 'success', text: `Changeover task done: ${c.title}`, testid: 'smed-queue-done', ms: 5000 });
    } catch (e: any) { pushToast({ key: 'smed-q-' + c.id, kind: 'error', text: 'Changeover task not done: ' + (e && e.message), testid: 'smed-queue-refused' }); }
    setSmedQueueTick(n => n + 1);
  };
  const buildQueueExtras = (roleStr: string) => {
    const isOp = roleStr === 'Machine Operator', isTech = roleStr === 'Maintenance Technician', isSup = roleStr === 'Supervisor';
    const lineInMine = (ln: string) => {
      if (!ln) return true;
      if (isSup) return selectedLines.some((l: string) => lineHitC(ln, l) || textHasLineC(ln, l));
      return lineHitC(ln, activeLine) || textHasLineC(ln, activeLine);
    };
    const siteOk = (st: string) => !st || !activeSite || st === activeSite;
    const out: any[] = [];
    if (isOp || isTech) {
      (changeoverData?.activities || []).filter((a: any) => !a.acknowledged).forEach((a: any) => out.push({
        id: 'smed-' + a.id, queue_kind: 'smed', sop_id: a.changeover_id || `SMED-${a.id}`, title: a.activity, description: a.reason_observation,
        process_type: 'SMED changeover task', line: a.line_machine, product: [a.from_product, a.to_product].filter(Boolean).join(' -> '),
        standard_sec: Math.round((Number(a.duration_min) || 0) * 60), assigned_role: 'Machine Operator / Maintenance Technician', urgency_tier: 'AMBER',
        queue_action_label: 'Commit Sign-Off', queue_action: () => handleAcknowledgeChangeover(a.id)
      }));
    }
    if (isOp || isTech) {
      (smedQueue || []).filter((c: any) => siteOk(c.site) && lineInMine(c.line)).forEach((c: any) => out.push({
        id: 'smedrun-' + c.id, queue_kind: 'smed', sop_id: c.sop_id || c.co_id, title: c.title, description: c.description || `Changeover ${c.co_id}`,
        process_type: 'SMED changeover task', line: c.line, product: c.product ? `-> ${c.product}` : '', standard_sec: 0,
        assigned_role: 'Machine Operator / Maintenance Technician', urgency_tier: c.urgency_tier || 'AMBER',
        queue_action_label: 'Mark task done', queue_action: () => doneSmedQueueTask(c)
      }));
    }
    const orders = (isSup ? (tpmData?.orders || []).filter((o: any) => selectedLines.some((l: string) => lineHitC(o.line_machine, l) || textHasLineC(o.line_machine, l))) : (tpmData?.orders || []));


    orders.filter((o: any) => (isOp || isTech) ? !!o.can_sign : (isSup ? (!!o.can_verify && !o.verified) : false)).forEach((o: any) => out.push({
      id: 'tpm-' + o.id, queue_kind: 'tpm', sop_id: o.order_id || `TPM-${o.id}`, title: o.step_name, description: [o.standard, o.signoff_summary].filter(Boolean).join(' | '),
      process_type: (o.order_type || 'TPM CIL order'), line: o.line_machine, product: o.f_tag_number ? `F-tag ${o.f_tag_number}` : '',
      standard_sec: 0, assigned_role: isSup ? 'Supervisor' : (isOp ? 'Machine Operator' : 'Maintenance Technician'),
      urgency_tier: o.signoff_state === 'INCOMPLETE' ? 'RED' : o.f_tag_number ? 'RED' : 'AMBER',
      queue_action_label: isSup ? 'Verify TPM Order' : 'Commit CIL Sign-Off', queue_action: () => (isSup ? handleVerifyTpm(o.id) : handleAcknowledgeTpm(o.id))
    }));
    (andons || []).filter((a: any) => siteOk(a.site) && lineInMine(a.line) && (
      (isTech && ['Raised', 'Escalated', 'Acknowledged', 'In Progress'].includes(a.status))  || (isOp && andonWaitsForOperator(a)) || (isSup && (a.status === 'Escalated' || andonWaitsForMe(a)))
    )).forEach((a: any) => out.push({
      id: 'andon-' + a.andon_id, queue_kind: 'andon', sop_id: a.andon_id, title: `Andon ${a.status}: ${a.category || ''} ${a.workstation ? '(' + a.workstation + ')' : ''}`.trim(),
      description: a.notes, process_type: 'Andon call', line: a.line, product: a.priority ? `Priority ${a.priority}` : '', standard_sec: 0,
      assigned_role: isOp ? 'Machine Operator' : isSup ? 'Supervisor' : 'Maintenance Technician',
      urgency_tier: a.status === 'Escalated' ? 'FLICKERING_RED' : isCriticalOrHigh(a.priority) ? 'RED' : 'AMBER',




      queue_action_label: a.status === 'Resolved' && (isOp || isSup) ? 'Accept / reject fix'
        : isSup ? 'Open Andon Floor'
        : a.status === 'In Progress' ? 'Resolve on Andon Floor' : a.status === 'Acknowledged' ? 'Assign Engineer on Andon Floor' : 'Respond on Andon Floor',
      queue_action: () => setActivePage(1),

      queue_andon: isSup && andonIsEscalatedC(a) && !andonWaitsForMe(a) ? a : null
    }));

    const concernLabel: Record<string, string> = { acknowledge: 'Acknowledge concern', start: 'Start work on concern', resolve: 'Resolve concern', close: 'Close concern', follow_up: 'Follow up overdue concern' };
    (concernQueue || []).filter((c: any) => siteOk(c.site) && lineInMine(c.line)).forEach((c: any) => out.push({
      id: 'concern-' + c.id, queue_kind: 'concern', sop_id: c.id, title: c.title, description: c.overdue ? `Overdue since ${new Date(c.due_at).toLocaleString([], DT24)} (level ${c.escalated_level})` : (c.due_at ? `Due ${new Date(c.due_at).toLocaleString([], DT24)}` : ''),
      process_type: 'Concern', line: c.line, product: c.product || '', standard_sec: 0, assigned_role: roleStr, urgency_tier: c.urgency_tier || 'AMBER',
      queue_action_label: concernLabel[c.action] || 'Open concerns', queue_action: () => setActivePage(17)
    }));
    return out;
  };






  const sopHomePage = (s: any): number => {
    const pt = String(s?.process_type || '').toLowerCase();
    const pick = (id: number) => (allowedPages.includes(id) ? id : 13);
    if (/autonomous|tpm|\bcil\b|\btbm\b/.test(pt)) return pick(7);
    if (/changeover|smed/.test(pt)) return pick(5);
    if (/handover/.test(pt)) return pick(11);
    if (/quality|\bqc\b/.test(pt)) return pick(8);
    return 13;
  };
  const myWaitingSops = (): any[] => {
    const r = currentUser?.role || userRole;
    return sopsList.filter((s: any) => isSopRelevantToScope(s, activeSite, activeLine, activeProduct, r, r === 'Supervisor' ? selectedLines : undefined) && sopNeedsMyAction(s));
  };

  const renderViewSopActions = (pageId: number, heading: string) => {
    if (!isQueueActorRole) return null;
    const list = myWaitingSops().filter((s: any) => sopHomePage(s) === pageId);
    const tierCol = (t: string) => (t === 'FLICKERING_RED' ? '#dc2626' : t === 'RED' ? '#ef4444' : t === 'AMBER' ? '#f59e0b' : '#10b981');
    return (
      <div className="card" data-testid="view-sop-actions" data-page={pageId} style={{ marginBottom: '24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
          <h3 style={{ fontSize: '16px', fontWeight: 700, color: '#fff', margin: 0 }}>{heading} ({rv('sops', list.length)})</h3>
          <span className="badge badge-info">Same items as the Priority Action Queue</span>
        </div>
        {!ready('sops') ? <LoadingSpinner /> : list.length === 0 ? (
          <div style={{ fontSize: '12px', color: 'var(--text-muted)', padding: '8px 0' }}>{FIELD_EMPTY_MSG}. {FIELD_EMPTY_SUB}</div>
        ) : (
          <div className="table-container">
            <table className="sop-stack" style={{ width: '100%', fontSize: '12px' }}>
              <thead><tr><th>Type</th><th>Line / Product</th><th>Role</th><th style={{ textAlign: 'center' }}>Action</th></tr></thead>
              <tbody>
                {list.map((s: any) => (<React.Fragment key={'vsa-' + s.id}>
                  {

}
                  <tr data-testid="view-action-row" data-title={s.title} data-kind="sop" style={{ borderLeft: `4px solid ${tierCol(s.urgency_tier)}` }}>
                    <td colSpan={4} style={{ borderBottom: 'none', paddingBottom: '4px' }}><span className="mono" style={{ color: '#60a5fa', fontWeight: 700 }}>{s.sop_id || `SOP-${s.id}`}</span> <strong className="sop-title" style={{ color: '#fff' }}>{s.title}</strong> <FiveSBadge authFetch={authFetch} sop={s} />{s.description ? <div style={{ color: 'var(--text-muted)', marginTop: '2px' }}>{s.description}</div> : null}
                      {renderSopNeeds(s)}
                    </td>
                  </tr>
                  <tr data-testid="view-action-cells" style={{ borderLeft: `4px solid ${tierCol(s.urgency_tier)}` }}>
                    <td>{isKzSop(s) ? renderKaizenTask(s) : <><span className="stack-label">Type: </span>{String(s.process_type || 'standard_work').replace(/_/g, ' ')}</>}</td>
                    <td>{s.line || 'All Lines'} / {s.product || 'All Products'}</td>
                    <td><span className="badge badge-info" style={{ fontSize: '11px' }}>{s.assigned_role}</span></td>
                    <td style={{ textAlign: 'center' }}>
                      <BusyButton type="button" className={`btn btn-primary ${s.urgency_tier === 'FLICKERING_RED' ? 'flicker-alert' : ''}`} onClick={(ev) => handleCheckSop(s.id, ev)} disabled={!!sopCheckingIds[String(s.id)]}
                        data-testid="sop-confirm" data-sop-id={String(s.id)} noAnswer={!!sopNoAnswer[String(s.id)]}
                        style={{ padding: '6px 14px', fontSize: '12px', fontWeight: 700 }} title="Commit adherence sign-off for current shift cadence">
                        {!!sopCheckingIds[String(s.id)] ? 'Committing...' : 'Commit Sign-Off'}
                      </BusyButton>
                      {refusedInRow2(s)}
                    </td>
                  </tr>
                </React.Fragment>))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  };




  const renderPriorityUrgencyDashboard = (showProductionInputAtTop: boolean) => {
    const urgencyOrder: Record<string, number> = {
      'FLICKERING_RED': 1,
      'RED': 2,
      'AMBER': 3,
      'GREEN': 4
    };

    const userRoleStr = currentUser?.role || userRole;
    const isOperator = userRoleStr === 'Machine Operator';
    const isSupervisor = userRoleStr === 'Supervisor';
    const activeLineCadence = slotLenMin || cadenceByLine[activeLine] || cadenceMinutes || 30;

    const scopedSopsAll = sopsList.filter((s: any) =>
      isSopRelevantToScope(s, activeSite, activeLine, activeProduct, userRoleStr, isSupervisor ? selectedLines : undefined)
    );



    const isQueueActor = isOperator || isSupervisor || userRoleStr === 'Maintenance Technician';
    const queueItems = isQueueActor ? buildQueueExtras(userRoleStr) : [];
    const scopedSops = isQueueActor ? [...myWaitingSops(), ...queueItems] : scopedSopsAll;
    const committedHereCount = scopedSopsAll.filter((s: any) => s.is_committed_current_window || s.status === 'COMMITTED_ON_TIME' || s.status === 'STAGED').length;

    const flickeringRedCount = scopedSops.filter(s => s.urgency_tier === 'FLICKERING_RED').length;
    const redCount = scopedSops.filter(s => s.urgency_tier === 'RED').length;
    const amberCount = scopedSops.filter(s => s.urgency_tier === 'AMBER').length;
    const greenCount = isQueueActor ? committedHereCount : scopedSops.filter(s => s.urgency_tier === 'GREEN' || s.is_committed_current_window).length;

    const qAction = (tableSearches['priority_actions'] || '').toLowerCase().trim();
    const filteredSops = scopedSops.filter((s: any) => {
      if (!qAction) return true;
      return (
        (s.sop_id || '').toLowerCase().includes(qAction) ||
        (s.title || '').toLowerCase().includes(qAction) ||
        (s.description || '').toLowerCase().includes(qAction) ||
        (s.line || '').toLowerCase().includes(qAction) ||
        (s.product || '').toLowerCase().includes(qAction) ||
        (s.process_type || '').toLowerCase().includes(qAction) ||
        (s.assigned_role || '').toLowerCase().includes(qAction) ||
        (s.urgency_tier || '').toLowerCase().includes(qAction)
      );
    });

    const sortedSops = [...filteredSops].sort((a, b) => {
      const oA = urgencyOrder[a.urgency_tier] || 99;
      const oB = urgencyOrder[b.urgency_tier] || 99;
      return oA - oB;
    });


    const committedSops = scopedSopsAll.filter((s: any) => (s.is_committed_current_window || s.status === 'COMMITTED_ON_TIME' || s.status === 'STAGED')
      && (!qAction || [s.sop_id, s.title, s.description, s.line, s.product, s.process_type, s.assigned_role].some((v: any) => String(v || '').toLowerCase().includes(qAction))));
    const displaySops = (isQueueActor && actionUrgencyFilter === 'GREEN') ? committedSops : sortedSops.filter((s: any) => {
      if (isQueueActor) return actionUrgencyFilter !== 'GREEN' && (s.queue_kind ? true : sopNeedsMyAction(s)) && (!actionUrgencyFilter || s.urgency_tier === actionUrgencyFilter);
      if (!actionUrgencyFilter) return !s.is_committed_current_window && s.status !== 'COMMITTED_ON_TIME';
      if (actionUrgencyFilter === 'GREEN') return s.urgency_tier === 'GREEN' || s.is_committed_current_window;
      return s.urgency_tier === actionUrgencyFilter;
    });

    return (
      <div>
        {}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '14px', marginBottom: '24px' }}>
          {}
          <div
            className="metric-box"
            onClick={() => setActionUrgencyFilter(prev => prev === 'GREEN' ? null : 'GREEN')}
            style={{
              border: actionUrgencyFilter === 'GREEN' ? '3px solid #10b981' : '2px solid #10b981',
              background: actionUrgencyFilter === 'GREEN' ? 'rgba(16, 185, 129, 0.25)' : 'rgba(16, 185, 129, 0.10)',
              cursor: 'pointer',
              transform: actionUrgencyFilter === 'GREEN' ? 'scale(1.02)' : 'none',
              boxShadow: actionUrgencyFilter === 'GREEN' ? '0 0 12px rgba(16,185,129,0.5)' : 'none',
              transition: 'all 0.15s ease'
            }}
            title="Click to filter table by Compliant Green"
            data-balloon-title="Compliant On-Time (Click to Filter)"
            data-balloon-category="Urgency Queue"
            data-balloon-desc="Click to filter action list to SOPs successfully committed and verified for current shift window."
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="metric-title" style={{ color: '#34d399' }}>🟢 Compliant Green</span>
              {actionUrgencyFilter === 'GREEN' && <span style={{ fontSize: '10px', background: '#047857', color: '#fff', padding: '2px 6px', borderRadius: '4px' }}>FILTERED</span>}
            </div>
              <span className="metric-val mono" style={{ color: '#34d399' }}>{ready('sops') ? (sopReadFailed ? '-' : greenCount) : <RefreshCw size={18} className="animate-spin" aria-label="Loading" />}</span>
            <span className="metric-sub">{actionUrgencyFilter === 'GREEN' ? 'Click to clear filter' : 'Committed On-Time'}</span>
          </div>

          <div
            className="metric-box"
            onClick={() => setActionUrgencyFilter(prev => prev === 'AMBER' ? null : 'AMBER')}
            style={{
              border: actionUrgencyFilter === 'AMBER' ? '3px solid #f59e0b' : '2px solid #f59e0b',
              background: actionUrgencyFilter === 'AMBER' ? 'rgba(245, 158, 11, 0.25)' : 'rgba(245, 158, 11, 0.10)',
              cursor: 'pointer',
              transform: actionUrgencyFilter === 'AMBER' ? 'scale(1.02)' : 'none',
              boxShadow: actionUrgencyFilter === 'AMBER' ? '0 0 12px rgba(245,158,11,0.5)' : 'none',
              transition: 'all 0.15s ease'
            }}
            title="Click to filter table by Pending Amber"
            data-balloon-title="Pending In Window (Click to Filter)"
            data-balloon-category="Urgency Queue"
            data-balloon-desc="Click to filter action list to tasks active in current shift cadence window awaiting sign-off."
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="metric-title" style={{ color: '#fbbf24' }}>🟡 Pending Amber</span>
              {actionUrgencyFilter === 'AMBER' && <span style={{ fontSize: '10px', background: '#f59e0b', color: '#000', padding: '2px 6px', borderRadius: '4px', fontWeight: 700 }}>FILTERED</span>}
            </div>
              <span className="metric-val mono" style={{ color: '#fbbf24' }}>{ready('sops') ? (sopReadFailed ? '-' : amberCount) : <RefreshCw size={18} className="animate-spin" aria-label="Loading" />}</span>
            <span className="metric-sub">{actionUrgencyFilter === 'AMBER' ? 'Click to clear filter' : 'Active Cadence Window'}</span>
          </div>

          <div
            className="metric-box"
            onClick={() => setActionUrgencyFilter(prev => prev === 'RED' ? null : 'RED')}
            style={{
              border: actionUrgencyFilter === 'RED' ? '3px solid #ef4444' : '2px solid #ef4444',
              background: actionUrgencyFilter === 'RED' ? 'rgba(239, 68, 68, 0.25)' : 'rgba(239, 68, 68, 0.10)',
              cursor: 'pointer',
              transform: actionUrgencyFilter === 'RED' ? 'scale(1.02)' : 'none',
              boxShadow: actionUrgencyFilter === 'RED' ? '0 0 12px rgba(239,68,68,0.5)' : 'none',
              transition: 'all 0.15s ease'
            }}
            title="Click to filter table by Critical Red"
            data-balloon-title="Critical Closing Soon (Click to Filter)"
            data-balloon-category="Urgency Queue"
            data-balloon-desc="Click to filter action list to tasks approaching deadline with less than 15% window remaining."
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="metric-title" style={{ color: '#ef4444' }}>🔴 Critical Red</span>
              {actionUrgencyFilter === 'RED' && <span style={{ fontSize: '10px', background: '#b91c1c', color: '#fff', padding: '2px 6px', borderRadius: '4px' }}>FILTERED</span>}
            </div>
              <span className="metric-val mono" style={{ color: '#ef4444' }}>{ready('sops') ? (sopReadFailed ? '-' : redCount) : <RefreshCw size={18} className="animate-spin" aria-label="Loading" />}</span>
            <span className="metric-sub">{actionUrgencyFilter === 'RED' ? 'Click to clear filter' : '< 15% Window Remaining'}</span>
          </div>

          <div
            className={`metric-box ${flickeringRedCount > 0 ? 'flicker-alert' : ''}`}
            onClick={() => setActionUrgencyFilter(prev => prev === 'FLICKERING_RED' ? null : 'FLICKERING_RED')}
            style={{
              border: actionUrgencyFilter === 'FLICKERING_RED' ? '3px solid #dc2626' : '2px solid #dc2626',
              background: actionUrgencyFilter === 'FLICKERING_RED' ? 'rgba(220, 38, 38, 0.3)' : 'rgba(220, 38, 38, 0.14)',
              cursor: 'pointer',
              transform: actionUrgencyFilter === 'FLICKERING_RED' ? 'scale(1.02)' : 'none',
              boxShadow: actionUrgencyFilter === 'FLICKERING_RED' ? '0 0 12px rgba(220,38,38,0.5)' : 'none',
              transition: 'all 0.15s ease'
            }}
            title="Click to filter table by Flickering Red (Overdue items)"
            data-balloon-title="Urgent Overdue Items (Click to Filter)"
            data-balloon-category="Urgency Queue"
            data-balloon-desc="Click to filter action list to SOPs and actions whose compliance window has expired or missed deadline."
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="metric-title" style={{ color: '#f87171' }}>⚡ Flickering Red</span>
              {actionUrgencyFilter === 'FLICKERING_RED' && <span style={{ fontSize: '10px', background: '#dc2626', color: '#fff', padding: '2px 6px', borderRadius: '4px' }}>FILTERED</span>}
            </div>
              <span className="metric-val mono" style={{ color: '#f87171' }}>{ready('sops') ? (sopReadFailed ? '-' : flickeringRedCount) : <RefreshCw size={18} className="animate-spin" aria-label="Loading" />}</span>
            <span className="metric-sub">{actionUrgencyFilter === 'FLICKERING_RED' ? 'Click to clear filter' : 'Overdue / Missed Cadence'}</span>
          </div>

          <div
            className="metric-box"
            onClick={() => setActionUrgencyFilter(null)}
            style={{ border: '1px solid var(--border-color)', cursor: actionUrgencyFilter ? 'pointer' : 'default' }}
            data-balloon-title="Shift SOP Compliance Rate"
            data-balloon-category="Adherence Score"
            data-balloon-desc="Percentage of operational SOP checks committed on-time without window miss."
          >
            <span className="metric-title">Compliance Rate</span>
            <span className="metric-val mono" style={{ color: '#60a5fa' }}>{!ready('sops') ? <RefreshCw size={18} className="animate-spin" aria-label="Loading" />  : <>{sopReadFailed ? '-' : (sopComplianceSummary?.compliance_pct ?? '-')}{sopReadFailed || sopComplianceSummary?.compliance_pct == null ? '' : '%'}</>}</span>
            <span className="metric-sub">{actionUrgencyFilter ? 'Click to Reset Filters' : 'Shift Adherence Rate'}</span>
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '-14px', marginBottom: '18px' }}>
          <BusyButton type="button" data-testid="clear-urgency-filter" disabled={!actionUrgencyFilter} onClick={() => setActionUrgencyFilter(null)}
            style={{ fontSize: '11px', padding: '4px 10px', borderRadius: '4px', border: '1px solid var(--border-color)', background: 'var(--bg-secondary)', color: actionUrgencyFilter ? '#93c5fd' : 'var(--text-muted)', cursor: actionUrgencyFilter ? 'pointer' : 'not-allowed', borderStyle: actionUrgencyFilter ? 'solid' : 'dashed'  }}>
            Clear Filter{actionUrgencyFilter ? ` (${actionUrgencyFilter.replace('_', ' ').toLowerCase()})` : ''}
          </BusyButton>
        </div>

        {}
        {showProductionInputAtTop && isOperator && (
          <div style={{ marginBottom: '28px', background: 'var(--bg-secondary)', padding: '20px', borderRadius: '10px', border: '1px solid #3b82f6' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '10px' }}>
              <div style={{ fontSize: '15px', fontWeight: '800', color: '#60a5fa', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Gauge size={18} /> Frontline Production Entry (Top Priority for Operator)
              </div>
              <div style={{ fontSize: '12px', color: '#93c5fd', background: 'rgba(59, 130, 246, 0.15)', padding: '4px 10px', borderRadius: '6px' }}>
                Active Cadence: <strong>{activeLineCadence}m</strong> &bull; {cadenceOutsideShift ? <span data-testid="outside-shift-note">Outside the scheduled shift - no window open</span> : windowLoading ? 'Loading...' : cadenceWindowOpen ? `${Math.floor(cadenceSecondsRemaining / 60)}m ${String(cadenceSecondsRemaining % 60).padStart(2, '0')}s remaining` : `Window closed - next slot ${nextSlotStart} in ${Math.floor(cadenceSecondsRemaining / 60)}m ${String(cadenceSecondsRemaining % 60).padStart(2, '0')}s`}
              </div>
            </div>

            {}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '8px',
              padding: '8px 14px',
              background: 'rgba(59, 130, 246, 0.08)',
              border: '1px solid rgba(59, 130, 246, 0.25)',
              borderRadius: '6px',
              marginBottom: '14px',
              fontSize: '12px'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: '600' }}>Active Production Scope:</span>
                <span style={{ color: '#fff', fontWeight: '600' }}>🏭 Plant: <strong style={{ color: '#60a5fa' }}>{activeSite}</strong></span>
                <span style={{ color: '#fff', fontWeight: '600' }}>⚙️ Line: <strong style={{ color: '#34d399' }}>{activeLine}</strong></span>
                <span style={{ color: '#fff', fontWeight: '600' }}>📦 Product: <strong style={{ color: '#fbbf24' }}>{activeProduct}</strong> <span data-testid="scope-ideal-cycle" title="Read-only: set by the admin in the product master" style={{ color: 'var(--text-dim)', fontWeight: 500 }}>({activeProductIdeal !== null ? `ideal cycle: ${activeProductIdeal}` : 'ideal cycle: not set'})</span></span>
              </div>
              <span style={{ fontSize: '11px', color: '#93c5fd', fontStyle: 'italic' }}>
                Inputs &amp; formulas below directly apply to this Plant, Line &amp; Product
              </span>
            </div>

            {stagedNotification && (
              <div data-testid="window-record-msg" data-product={activeProduct} style={{ padding: '8px 12px', background: stagedNotification.startsWith('Not stored') ? 'rgba(239, 68, 68, 0.15)' : 'rgba(16, 185, 129, 0.15)', border: `1px solid ${stagedNotification.startsWith('Not stored') ? '#ef4444' : '#10b981'}`, borderRadius: '6px', color: stagedNotification.startsWith('Not stored') ? '#fca5a5' : '#34d399', fontSize: '12px', marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                {stagedNotification.startsWith('Not stored') ? <AlertTriangle size={15} /> : <CheckCircle2 size={15} />}
                <span>{stagedNotification}</span>
              </div>
            )}

            <form
              onKeyDown={(e) => { if (e.repeat && e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'TEXTAREA') e.preventDefault(); }}
              onSubmit={(e) => {
                e.preventDefault();
                if (prodPostReason) return;
                const stagedKey = `${activeSite}::${activeLine}::${activeProduct || 'SKU-PRO-01'}`;
                const staged = {
                  key: stagedKey,
                  planned: lcEmpty(liveCalc.planned) ? slotCap : Number(liveCalc.planned),
                  run: lcEmpty(liveCalc.run) ? '' : Number(liveCalc.run),
                  ideal: activeProductIdeal,
                  total: lcEmpty(liveCalc.total) ? '' : Number(liveCalc.total),
                  good: lcEmpty(liveCalc.good) ? '' : Number(liveCalc.good),
                  rejects: lcFilled ? Math.max(0, lc.total - lc.good) : '',
                  availability: calcAvailability,
                  performance: calcPerformance,
                  quality: calcQuality,
                  oee: calcOee,
                  throughput: calcThroughput,
                  site: activeSite,
                  line: activeLine,
                  product: activeProduct || 'SKU-PRO-01',
                  windowStart: activeWindowStart || '08:00',
                  windowEnd: activeWindowEnd || '08:30',
                  stagedAt: formatCurrentDateTime()
                };
                submitWindowRecord(staged);
              }}
              data-window-closed={cadenceWindowOpen ? undefined : 'true'}
              style={{ opacity: cadenceWindowOpen && !windowLoading ? 1 : 0.45, filter: cadenceWindowOpen && !windowLoading ? 'none' : 'grayscale(0.6)', cursor: cadenceWindowOpen && !windowLoading ? 'auto' : 'not-allowed', transition: 'opacity 0.3s', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px', marginBottom: '16px' }}
            >
            <fieldset data-testid="window-fieldset" disabled={windowLoading || !cadenceWindowOpen} style={{ display: 'contents', border: 0, margin: 0, padding: 0 }}>
              <div>
                <label htmlFor="oee-planned-input" style={{ display: 'block', fontSize: '11px', fontWeight: '600', marginBottom: '4px', color: 'var(--text-muted)' }}>Planned Time (min, whole slot, max {slotCap}; not the time left)</label>
                {oeeInput('planned', { width: '100%', padding: '8px 10px', fontSize: '12px' })}
              </div>
              <div>
                <label htmlFor="oee-run-input" style={{ display: 'block', fontSize: '11px', fontWeight: '600', marginBottom: '4px', color: 'var(--text-muted)' }}>Run Time (min)</label>
                {oeeInput('run', { width: '100%', padding: '8px 10px', fontSize: '12px' })}
              </div>
              <div>
                <label htmlFor="oee-total-input" style={{ display: 'block', fontSize: '11px', fontWeight: '600', marginBottom: '4px', color: 'var(--text-muted)' }}>Total Output (units)</label>
                {oeeInput('total', { width: '100%', padding: '8px 10px', fontSize: '12px' })}
              </div>
              <div>
                <label htmlFor="oee-good-input" style={{ display: 'block', fontSize: '11px', fontWeight: '600', marginBottom: '4px', color: 'var(--text-muted)' }}>Good Output (units)</label>
                {oeeInput('good', { width: '100%', padding: '8px 10px', fontSize: '12px' })}
              </div>

              {oeeHintRow()}
              {prodReasonLine()}
              {oeeDraftLine()}{oeeNoticeLines()}
              <div style={{ gridColumn: 'span 4', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '4px' }}>
                <span style={{ fontSize: '12px', color: 'var(--text-dim)' }}>
                  {cadenceOutsideShift ? null : <>Active Window: <strong>{activeWindowStart || '08:00'} &ndash; {activeWindowEnd || '08:30'}</strong> &bull; </>}{cadenceOutsideShift ? 'Outside the scheduled shift: no window is open' : windowLoading ? 'Loading the entry window...' : cadenceWindowOpen ? 'Edits open until the window closes' : `Window closed: the form opens at the next slot start (${nextSlotStart})`}
                </span>
                <BusyButton type="submit" data-testid="submit-window-record" disabled={!!prodPostReason || windowLoading || !cadenceWindowOpen || !!busyKeys.window || oeeBlocked} aria-disabled={!!prodPostReason || windowLoading || !cadenceWindowOpen || !!busyKeys.window || oeeBlocked} busy={!!busyKeys.window} title={prodPostReason ? prodPostReason : windowLoading ? 'Loading the entry window...' : !cadenceWindowOpen ? `Window closed: no record can be added until ${nextSlotStart}` : oeeBlocked ? oeeBlockMsg : undefined} className="btn btn-primary" style={{ padding: '6px 16px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  {busyKeys.window ? <>Submitting...</> : <><PlusCircle size={14} /> Submit Window Record</>}
                </BusyButton>
              </div>
            </fieldset>
            </form>

            {allStagedList.length > 0 && (
              <div style={{ marginTop: '14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ fontSize: '12px', fontWeight: '700', color: '#93c5fd', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span>⚡ Submitted Records in Active Window ({activeWindowStart} - {activeWindowEnd}): {allStagedList.length} Staged</span>
                </div>
                {allStagedList.map((staged) => {
                  const isCurrent = staged.site === activeSite && staged.line === activeLine && staged.product === activeProduct;
                  return (
                    <div
                      key={staged.key}
                      style={{
                        padding: '10px 14px',
                        background: isCurrent ? 'rgba(59, 130, 246, 0.18)' : 'rgba(30, 41, 59, 0.7)',
                        border: isCurrent ? '1.5px solid #3b82f6' : '1px solid rgba(255, 255, 255, 0.1)',
                        borderRadius: '8px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: '10px'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                        <span className="badge" style={{ background: isCurrent ? '#2563eb' : '#475569', color: '#fff', fontWeight: '800', fontSize: '10px' }}>
                          {isCurrent ? '⚡ ACTIVE SELECTION' : 'SUBMITTED'}
                        </span>
                        <span style={{ fontSize: '13px', fontWeight: '700', color: '#fff' }}>
                          🏭 {staged.site} &bull; ⚙️ {staged.line} &bull; 📦 <strong style={{ color: '#fbbf24' }}>{staged.product}</strong>
                        </span>
                        <span style={{ fontSize: '12px', color: '#cbd5e1' }}>
                          Planned: <strong>{staged.planned}m</strong> &bull; Run: <strong>{staged.run}m</strong> &bull; Good: <strong>{staged.good}u</strong> &bull; OEE: <strong style={{ color: '#34d399' }}>{pctNA(staged.oee)}</strong>
                        </span>
                      </div>
                    </div>
                  );
                })}
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontStyle: 'italic', marginTop: '2px' }}>
                  ℹ️ Products with no submission will automatically log an empty slot ([SYSTEM MISSED WINDOW]) when the window timer closes.
                </div>
              </div>
            )}
          </div>
        )}

        {}
        <div className="card" style={{ padding: '0', overflow: 'hidden', marginBottom: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 20px', borderBottom: '1px solid var(--border-color)', flexWrap: 'wrap', gap: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Layers size={20} color="#60a5fa" />
              <div>
                <h3 style={{ fontSize: '16px', fontWeight: '800', color: '#fff', margin: 0 }}>
                  Priority Urgency Action Queue &amp; Standard Adherence
                </h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                  Strictly prioritized: ⚡ Flickering Red (Overdue) &rarr; 🔴 Critical Red &rarr; 🟡 Active Amber &rarr; 🟢 Compliant Green
                </p>
              </div>
            </div>
            <TableSearchBox searches={tableSearches} setSearches={setTableSearches}
              tableKey="priority_actions"
              placeholder="Search task, SOP ID, line, role..."
              totalCount={scopedSops.length}
              filteredCount={displaySops.length}
            />
          </div>

          {actionUrgencyFilter && (
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '10px 20px',
              background: 'rgba(59, 130, 246, 0.12)',
              borderBottom: '1px solid rgba(59, 130, 246, 0.3)',
              fontSize: '12px',
              color: '#93c5fd'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Filter size={14} />
                <span>
                  Filtered by Urgency Tier: <strong style={{ color: '#fff' }}>{actionUrgencyFilter.replace('_', ' ')}</strong> ({displaySops.length} matching SOP{displaySops.length === 1 ? '' : 's'})
                </span>
              </div>
              <BusyButton
                type="button"
                onClick={() => setActionUrgencyFilter(null)}
                className="btn btn-outline"
                style={{ padding: '3px 8px', fontSize: '11px', color: '#f87171', borderColor: '#ef4444', display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}
              >
                <X size={12} /> Clear Filter
              </BusyButton>
            </div>
          )}

          <div className="table-container">
            <table className="sop-stack">
              <thead>
                <tr>
                  <th style={{ width: '150px' }}>Process Type</th>
                  <th style={{ width: '210px' }}>Line &amp; Target Product</th>
                  <th style={{ width: '160px' }}>Shift Window</th>
                  <th style={{ width: '110px' }}>Standard</th>
                  <th style={{ width: '160px' }}>Assigned Role</th>
                  <th style={{ textAlign: 'center', minWidth: '190px' }}>Adherence Verification</th>
                </tr>
              </thead>
              <tbody>
                {}
                {ready('sops') && displaySops.length > 0 ? (
                  displaySops.map((s: any) => {
                    const tier = s.urgency_tier || (s.is_committed_current_window ? 'GREEN' : 'AMBER');
                    let borderLeftStyle = '4px solid #10b981';
                    let rowBg = 'rgba(16, 185, 129, 0.04)';
                    let badgeClass = 'badge badge-success';
                    let badgeLabel = '🟢 COMPLIANT';
                    let isFlicker = false;

                    if (tier === 'FLICKERING_RED') {
                      borderLeftStyle = '4px solid #dc2626';
                      rowBg = 'rgba(220, 38, 38, 0.12)';
                      badgeClass = 'badge badge-danger flicker-alert';


                      const shiftLike = ['shift', 'per_shift', 'once_per_shift'].includes(String(s.frequency_type || '')) || String(s.frequency_value || '').toLowerCase().includes('shift') || String(s.process_type || '').toLowerCase().includes('handover');
                      badgeLabel = s.previous_window_missed ? (shiftLike ? '⚡ MISSED LAST SHIFT' : '⚡ PREVIOUS WINDOW MISSED') : '⚡ OVERDUE';
                      isFlicker = true;
                    } else if (tier === 'RED') {
                      borderLeftStyle = '4px solid #ef4444';
                      rowBg = 'rgba(239, 68, 68, 0.08)';
                      badgeClass = 'badge badge-danger';
                      badgeLabel = '🔴 CRITICAL';
                    } else if (tier === 'AMBER') {
                      borderLeftStyle = '4px solid #f59e0b';
                      rowBg = 'rgba(245, 158, 11, 0.05)';
                      badgeClass = 'badge badge-warning';
                      badgeLabel = '🟡 PENDING';

                      if ((s.kaizen || s.process_type === 'kaizen') && typeof s.urgency_label === 'string' && /KAIZEN/.test(s.urgency_label)) badgeLabel = s.urgency_label;
                    }

                    return (
                      <React.Fragment key={s.id || s.sop_id}>
                        {}
                        <tr
                          data-testid="queue-row" data-title={s.title} data-pt={s.process_type || ''} data-kind={s.queue_kind || 'sop'}
                          data-home={s.queue_kind === 'smed' ? 5 : s.queue_kind === 'tpm' ? 7 : s.queue_kind === 'andon' ? 1 : s.queue_kind === 'concern' ? 17 : sopHomePage(s)}
                          style={{
                            borderLeft: borderLeftStyle,
                            background: rowBg,
                            borderTop: '2px solid rgba(255, 255, 255, 0.1)'
                          }}
                        >
                          <td colSpan={6} style={{ padding: '12px 16px 8px 16px', borderBottom: 'none' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', marginBottom: '6px' }}>
                              <div className="sop-title-row" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <span className={badgeClass} style={{ fontSize: '11px', fontWeight: 800, padding: '3px 8px' }}>
                                  {badgeLabel}
                                </span>
                                <span className="mono" style={{ fontWeight: 800, color: '#93c5fd', background: 'rgba(96, 165, 250, 0.15)', padding: '3px 8px', borderRadius: '4px', fontSize: '12px' }}>
                                  {s.sop_id || `SOP-${s.id}`}
                                </span>
                                <span className="sop-title" style={{ fontWeight: 700, color: '#fff', fontSize: '14px' }}>
                                  {s.title}
                                </span>
                                {!s.queue_kind && <FiveSBadge authFetch={authFetch} sop={s} />}
                              </div>
                              {s.critical_safety && !isKzSop(s) && (
                                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: '#fbbf24', background: 'rgba(245, 158, 11, 0.15)', border: '1px solid rgba(245, 158, 11, 0.3)', padding: '2px 8px', borderRadius: '4px' }}>
                                  <ShieldAlert size={13} />
                                  <span><strong>Safety Precaution:</strong> {s.critical_safety}</span>
                                </div>
                              )}
                            </div>
                            {s.description && (
                              <div style={{ fontSize: '13px', color: '#cbd5e1', lineHeight: '1.5', background: 'rgba(0, 0, 0, 0.25)', padding: '8px 12px', borderRadius: '6px', border: '1px solid rgba(255, 255, 255, 0.05)' }}>
                                <span style={{ color: '#93c5fd', fontWeight: 600 }}>{s.queue_kind === 'concern' ? 'Concern: ' : 'Standard Work Instructions: '}</span>{}
                                {s.queue_kind === 'andon' ? <AndonNotes notes={s.description} /> : s.description}
                              </div>
                            )}
                            {!s.queue_kind && !(s.is_committed_current_window || s.status === 'COMMITTED_ON_TIME' || s.status === 'STAGED') && !sopCommitBlock(s) && renderSopNeeds(s)}
                          </td>
                        </tr>

                        {}
                        <tr
                          style={{
                            borderLeft: borderLeftStyle,
                            background: rowBg,
                            borderBottom: '2px solid rgba(255, 255, 255, 0.12)'
                          }}
                        >
                          <td>
                            <span className="badge badge-purple" style={{ textTransform: 'capitalize', fontSize: '11px' }}>
                              {s.process_type?.replace(/_/g, ' ') || 'Standard Work'}
                            </span>
                          </td>
                          <td>
                            <div style={{ fontSize: '12px', fontWeight: 600 }}>{s.line}</div>
                            <div style={{ fontSize: '11px', color: 'var(--text-dim)' }}>{s.product || 'All Products'}</div>
                          </td>
                          <td>
                            {isKzSop(s) ? renderKaizenTask(s) : s.shift_window ? (
                              <div>
                                <div style={{ fontSize: '12px', fontWeight: 600, color: '#93c5fd' }}>
                                  {s.shift_window.current_shift_name}
                                </div>
                                <div style={{ fontSize: '11px', color: 'var(--text-dim)' }}>
                                  {s.shift_window.shift_time_range}
                                </div>
                                {sopOwnWindow(s)}
                              </div>
                            ) : (
                              <span style={{ fontSize: '11px', color: 'var(--text-dim)' }}>Current Shift</span>
                            )}
                          </td>
                          <td>
                            <span className="stack-label">Standard: </span><span className="mono" style={{ fontSize: '12px' }}>{s.standard_sec ? `${s.standard_sec}s` : '-'}</span>
                          </td>
                          <td>
                            <span className="badge badge-info" style={{ fontSize: '11px' }}>
                              {s.assigned_role}
                            </span>
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            {s.queue_kind ? (
                              <div style={{ display: 'inline-flex', flexDirection: 'column', gap: '6px', alignItems: 'center' }}>
                                <BusyButton
                                  type="button"
                                  data-testid="queue-action" data-queue-id={String(s.id)} data-queue-kind={s.queue_kind}
                                  onClick={(e: React.MouseEvent) => runQueueAction(s, e)}
                                  className={`btn btn-primary ${isFlicker ? 'flicker-alert' : ''}`}
                                  style={{ padding: '6px 14px', fontSize: '12px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px', fontWeight: 700 }}
                                  title={s.queue_action_label}
                                >
                                  <Square size={13} /> {s.queue_action_label}
                                </BusyButton>
                                {s.queue_andon && renderAndonSeen(s.queue_andon, 'queue')}
                              </div>
                            ) : s.is_committed_current_window || s.status === 'COMMITTED_ON_TIME' || s.status === 'STAGED' ? (
                              <>
<span className="badge badge-success" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '6px 12px', fontSize: '11px' }}>
                                <CheckCircle2 size={14} color="#10b981" /> Compliant (Committed){s.committed_at ? ` at ${new Date(s.committed_at).toLocaleTimeString([], { ...HM24, second: '2-digit' }) }` : ''}
                              </span>
                              <FiveSRowResult authFetch={authFetch} sopId={String(s.sop_id)} /> {}
                              </>
                            ) : sopCommitBlock(s) ? renderSopBlocked(s, sopCommitBlock(s) as string, 'Commit Sign-Off')  : (
                              <>
                              <BusyButton
                                type="button"
                                onClick={(ev) => handleCheckSop(s.id, ev)}
                                disabled={!!sopCheckingIds[String(s.id)]}
                                busy={!!sopCheckingIds[String(s.id)]}
                                data-testid="sop-confirm"
                                data-sop-id={String(s.id)}
                                noAnswer={!!sopNoAnswer[String(s.id)]}
                                className={`btn btn-primary ${isFlicker ? 'flicker-alert' : ''}`}
                                style={{
                                  padding: '6px 14px',
                                  fontSize: '12px',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  gap: '6px',
                                  fontWeight: 700,
                                  background: tier === 'FLICKERING_RED' ? '#dc2626' : tier === 'RED' ? '#dc2626' : 'var(--color-primary-solid)',
                                  borderColor: tier === 'FLICKERING_RED' ? '#ef4444' : tier === 'RED' ? '#f87171' : undefined
                                }}
                                title="Commit adherence sign-off for current shift cadence"
                              >
                                {!!sopCheckingIds[String(s.id)] ? (
                                  <>
                                    Committing...
                                  </>
                                ) : (
                                  <>
                                    <Square size={13} /> Commit Sign-Off
                                  </>
                                )}
                              </BusyButton>
                              {refusedInRow2(s)}
                              </>
                            )}
                          </td>
                        </tr>
                      </React.Fragment>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: '36px 20px', color: 'var(--text-muted)' }}>
                      {!ready('sops') ? <LoadingSpinner /> : (
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '28px' }}>✨</span>
                        <div style={{ fontSize: '15px', fontWeight: 700, color: '#34d399' }}>
                          {isQueueActor ? FIELD_EMPTY_MSG : actionUrgencyFilter === 'GREEN'
                            ? 'No committed SOP records in this window.'
                            : 'All standard operating procedures & tasks are acknowledged & cleared!'}
                        </div>
                        <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                          {isQueueActor ? FIELD_EMPTY_SUB : actionUrgencyFilter === 'GREEN'
                            ? 'Complete active checks to see them here.'
                            : 'You are 100% compliant. New tasks will pop up automatically at the start of their next scheduled frequency interval.'}
                        </div>
                      </div>
                      )}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  };

  return { cadenceText, runQueueAction, doneSmedQueueTask, buildQueueExtras, sopHomePage, myWaitingSops, renderViewSopActions, renderPriorityUrgencyDashboard };
}
