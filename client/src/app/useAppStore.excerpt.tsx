// ==== block 1 begin (keep marker) ====
  const handleAcknowledgeChangeover = (id: number) => runOnce(`changeover:${id}`, () => handleAcknowledgeChangeoverNow(id), 800);
  const handleAcknowledgeChangeoverNow = async (id: number) => {
    try {
      const res = await authFetch(`${API_BASE}/changeovers/activities/${id}/acknowledge`, {
        method: 'POST'
      });
      const data = await res.json();
      if (data.success) {
        refreshAllData();
      } else {
        alert(data.error || 'Failed to acknowledge changeover activity');
      }
    } catch (err: any) {
      alert('Error acknowledging changeover: ' + err.message);
    }
  };

  useEffect(() => { setTpmMsg({}); }, [activeSite, activeLine, activeProduct]);
  const handleAcknowledgeTpm = (id: number) => runOnce(`tpm:${id}`, () => handleAcknowledgeTpmNow(id), 800);
  const handleAcknowledgeTpmNow = async (id: number) => {
    const gen = sessionGenRef.current;
    try {
      const res = await authFetch(`${API_BASE}/tpm/orders/${id}/acknowledge`, {
        method: 'POST'
      });
      const data = await res.json().catch(() => ({}));
      if (sessionEnded(gen)) return;
      setTpmMsg(prev => ({ ...prev, [String(id)]: { ok: !!(res.ok && data.success), text: res.ok && data.success ? (data.already_acknowledged ? 'Already signed by you.' : (data.message || 'Signed.')) : ('Not signed: ' + (data.error || res.status)) } }));
      refreshAllData();
    } catch (err: any) {
      if (sessionEnded(gen)) return;
      setTpmMsg(prev => ({ ...prev, [String(id)]: { ok: false, text: 'Not signed: ' + err.message } }));
    }
  };
  const handleVerifyTpm = (id: number) => runOnce(`tpmverify:${id}`, () => handleVerifyTpmNow(id), 800);
  const handleVerifyTpmNow = async (id: number) => {
    const gen = sessionGenRef.current;
    try {
      const res = await authFetch(`${API_BASE}/tpm/orders/${id}/verify`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) });
      const data = await res.json().catch(() => ({}));
      if (sessionEnded(gen)) return;
      setTpmMsg(prev => ({ ...prev, [String(id)]: { ok: !!(res.ok && data.success), text: res.ok && data.success ? (data.already_verified ? 'Already verified.' : (data.message || 'Verified.')) : (data.error || ('Not verified: ' + res.status)) } }));
      refreshAllData();
    } catch (err: any) {
      if (sessionEnded(gen)) return;
      setTpmMsg(prev => ({ ...prev, [String(id)]: { ok: false, text: 'Not verified: ' + err.message } }));
    }
  };
// ==== block 1 end ====
// ==== block 2 begin (keep marker) ====
  const handleCheckSop = (sopId: string | number, ev?: React.MouseEvent) => {
    if (ev && ev.detail > 1) return;
    const key = String(sopId);
    if (sopInFlightRef.current.has(key)) return;
    const now = Date.now();

    if (sopClickRef.current.id !== key && now - sopClickRef.current.at < 250) return;


    const px = ev && ev.detail > 0 ? ev.clientX : undefined, py = ev && ev.detail > 0 ? ev.clientY : undefined;
    const lc = sopClickRef.current;
    if (lc.id !== key && px !== undefined && lc.x !== undefined && now - lc.at < 700 && Math.abs(px - lc.x) <= 6 && Math.abs((py as number) - (lc.y as number)) <= 6) return;
    sopClickRef.current = { id: key, at: now, x: px, y: py };

    try {
      const btn = (ev && (ev.currentTarget as HTMLElement)) || (document.activeElement as HTMLElement | null);
      if (btn && btn.getAttribute && btn.getAttribute('data-testid') === 'sop-confirm') {
        const all = Array.from(document.querySelectorAll('[data-testid="sop-confirm"]')).filter(x => !(x as HTMLButtonElement).disabled || x === btn) as HTMLElement[];
        const ix = all.indexOf(btn);
        const nextId = ix >= 0 && ix + 1 < all.length ? all[ix + 1].getAttribute('data-sop-id') : null;
        const box = btn.closest('.table-container') as HTMLElement | null;
        const card = btn.closest('.card') as HTMLElement | null;
        const hadFocus = document.activeElement === btn || !!ev;
        if (hadFocus) {
          const q = (id: string | null) => (id ? (document.querySelector(`[data-testid="sop-confirm"][data-sop-id="${id}"]`) as HTMLButtonElement | null) : null);
          const lost = () => { const a = document.activeElement; return !a || a === document.body || a.tagName === 'BODY'; };


          let userMoved = false;
          const mayMove = () => { if (userMoved) return false; const a = document.activeElement; return lost() || a === btn || (!!box && a === box) || (!!card && a === card); };


          const focusBox = () => {
            let b: HTMLElement | null = box && box.isConnected ? box : null;
            if (!b && card && card.isConnected) b = (card.querySelector('.table-container') as HTMLElement | null) || card;
            if (!b) return;
            if (!b.hasAttribute('tabindex')) b.setAttribute('tabindex', '-1');
            b.focus();
          };



          const goBack = () => {
            if (!mayMove()) return;
            if (focusKzComment(key)) return;
            const r = q(key);
            if (r && !r.disabled) { r.focus(); return; }
            const n = q(nextId);
            if (n && !n.disabled) { n.focus(); return; }
            if (lost() || (box && document.activeElement === box)) focusBox();
          };
          const go = () => {
            if (!mayMove()) return;
            const n = q(nextId);
            if (n) { n.focus(); return; }
            if (!lost()) return;
            focusBox();
          };




          if (sopFocusGuardRef.current) sopFocusGuardRef.current();
          let phase: 'wait' | 'ok' | 'refused' = 'wait';
          let stopT: any = null;
          const mo = new MutationObserver(() => { if (lost()) (phase === 'wait' ? focusBox : phase === 'ok' ? go : goBack)(); });
          const stop = (e?: Event) => {
            if (e && e.type === 'pointerdown') userMoved = true;
            mo.disconnect(); if (stopT) clearTimeout(stopT);
            document.removeEventListener('pointerdown', stop, true);
            if (sopFocusGuardRef.current === stop) sopFocusGuardRef.current = null;
          };
          mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
          document.addEventListener('pointerdown', stop, true);
          stopT = setTimeout(stop, 66000);
          sopFocusGuardRef.current = stop;
          return checkSopNow(sopId).then(okRes => {
            phase = okRes ? 'ok' : 'refused';
            const run = okRes ? go : goBack;
            if (sopFocusGuardRef.current === stop) { clearTimeout(stopT); stopT = setTimeout(stop, 6000); }
            if (lost()) run();
            setTimeout(run, 60); setTimeout(() => { if (lost()) run(); }, 250);
          });
        }
      }
    } catch (_) {  }
    return checkSopNow(sopId);
  };
  const checkSopNow = async (sopId: string | number): Promise<boolean> => {
    const key = String(sopId);
    if (kzCommentRefusedRef.current === key) kzCommentRefusedRef.current = null;



    const pressEl = document.activeElement as HTMLElement | null;
    const pressBox = pressEl && pressEl !== document.body && pressEl.closest ? (pressEl.closest('.table-container') as HTMLElement | null) : null;
    const pressCard = pressEl && pressEl !== document.body && pressEl.closest ? (pressEl.closest('.card') as HTMLElement | null) : null;
    let pressMoved = false, kzFocusPending = false;
    const onPressPd = () => { pressMoved = true; };
    const endPd = () => { document.removeEventListener('pointerdown', onPressPd, true); };
    document.addEventListener('pointerdown', onPressPd, true);
    const kzMayFocus = () => {
      if (pressMoved) return false;
      const a = document.activeElement as HTMLElement | null;
      return !a || a === document.body || a.tagName === 'BODY' || a === pressEl || (!!pressBox && a === pressBox) || (!!pressCard && a === pressCard)
        || a.getAttribute('data-testid') === `kz-comment-${key}`;
    };
    const gen = sessionGenRef.current;
    let accepted = false;
    sopInFlightRef.current.add(key);
    setSopCheckingIds(prev => ({ ...prev, [key]: true }));
    setSopNoAnswer(prev => { if (!prev[key]) return prev; const n = { ...prev }; delete n[key]; return n; });
    setSopRefusedMsg(prev => { if (!prev[key]) return prev; const n = { ...prev }; delete n[key]; return n; });
    closeToast('sop-refused-' + key);
    let before: any = null;
    let timedOut = false;
    const endPress = () => {
      sopInFlightRef.current.delete(key);
      setSopCheckingIds(prev => { const n = { ...prev }; delete n[key]; return n; });
    };

    setSopsList(prev => prev.map(s => {
      if (!sopMatch(s, sopId)) return s;
      before = s;
      sopHiddenRef.current[String(s.id)] = String(s.slot_start || '');
      return { ...s, is_committed_current_window: true, status: 'STAGED', urgency_tier: 'GREEN' };
    }));
    const rollback = () => {
      Object.keys(sopHiddenRef.current).forEach(k => { if (k === key || (before && k === String(before.id))) delete sopHiddenRef.current[k]; });
      if (before) { const b = before; setSopsList(prev => prev.map(s => (sopMatch(s, sopId) ? b : s))); }
    };



    const onNoAnswer = () => {
      if (timedOut) return;
      timedOut = true;
      if (sessionEnded(gen)) { endPress(); return; }
      rollback();
      setSopNoAnswer(prev => ({ ...prev, [key]: true }));
      endPress();
      refreshSoon(0);
    };
    try {
      const res = await noAnswerFetch(signal => authFetch(`${API_BASE}/sops/${sopId}/check`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notes: `Verified adherence by ${currentUser?.name || userRole}`, photos_5s: fiveSPhotosFor(sopId), comment: kaizenCommentFor(sopId) }),
        signal
      }), onNoAnswer);
      if (timedOut) return false;
      if (sessionEnded(gen)) return false;
      if (res.ok) {
        const j: any = await res.json().catch(() => ({}));
        if (timedOut || sessionEnded(gen)) return false;
        const it = j && j.item;
        if (it) setSopsList(prev => prev.map(s => (sopMatch(s, sopId) ? { ...s, ...it, is_committed_current_window: true } : s)));
        {
          const hm = (v: any) => { const d = new Date(v); return Number.isFinite(d.getTime()) ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : ''; };
          const title = (before && (before.title || before.sop_id)) || (it && (it.title || it.sop_id)) || `SOP ${key}`;
          const at = hm(j && j.checked_at) || hm(Date.now());
          const fin = hm(j && j.final_at);
          showSopConfirmedToast(key, `SOP confirmed: ${title} at ${at}${j && j.replaced ? ' (your earlier confirm in this window is replaced)' : ''}. It is staged${fin ? ` and becomes final at ${fin}` : ' and becomes final when its window closes'}. It cannot be taken back here.${j && Array.isArray(j.five_s) && j.five_s.length ? ' The 5S photo is being compared with the optimum view; the result follows.' : ''}`);
        }


        if (j && j.comment) clearKaizenComment(sopId);
        if (j && Array.isArray(j.five_s)) {
          clearFiveSPhotos(sopId);
          const sopTitle = (before && (before.title || before.sop_id)) || '';
          compareFiveS(authFetch, j.five_s.map((c: any) => ({ ...c, sop_id: j.sop_id, sop_title: sopTitle })), c => {
            if (timedOut || sessionEnded(gen)) return;
            pushToast({ key: 'five-s-result-' + c.check_id, kind: c.status === 'done' ? (c.matches === true ? 'success' : 'error') : 'info', title: '5S check:', text: fiveSToastText(c), testid: 'five-s-result-toast', ms: 20000, data: { 'check-id': c.check_id, 'sop-id': key, status: c.status } });
          });
        }
        accepted = true;

        setSopRefusedMsg(prev => { if (!prev[key]) return prev; const n = { ...prev }; delete n[key]; return n; });
        closeToast('sop-refused-' + key);
        refreshSoon();
      } else {

        let msg = `HTTP ${res.status}`;
        let kzNeedsComment = false;
        try { const j = await res.json(); msg = j.error || msg; kzNeedsComment = !!(j && j.comment_required); } catch (_) {}
        if (timedOut || sessionEnded(gen)) return false;
        if (kzNeedsComment) kzCommentRefusedRef.current = key;
        rollback();
        if (kzNeedsComment) { kzFocusPending = true; setTimeout(() => { endPd(); if (kzMayFocus()) focusKzComment(key); }, 30); }
        refreshSoon(0);
        setSopRefusedMsg(prev => ({ ...prev, [key]: msg }));
        showSopRefusedToast(key, msg);
      }
    } catch (err: any) {
      if (timedOut) return false;
      if (sessionEnded(gen)) return false;
      if (isNoAnswerError(err)) { onNoAnswer(); return false; }
      console.error('Failed to commit SOP check:', err);
      rollback();
      refreshSoon(0);
      setSopRefusedMsg(prev => ({ ...prev, [key]: 'network error, please retry.' }));
      showSopRefusedToast(key, 'network error, please retry.');
    } finally {
      if (!timedOut) endPress();
      if (!kzFocusPending) endPd();
    }
    return accepted;
  };
// ==== block 2 end ====
// ==== block 3 begin (keep marker) ====
  const [andonRejectForm, setAndonRejectForm] = useState<{ id: string, reason: string } | null>(null);
  const [andonRespError, setAndonRespError] = useState<Record<string, string>>({});
  const clearAndonRespError = (id: string) => setAndonRespError(p => { if (!(id in p)) return p; const n = { ...p }; delete n[id]; return n; });
  const handleOperatorResponse = (id: string, action: 'accept' | 'issue_persists') => {
    if (action === 'issue_persists') {
      const f = andonRejectForm && andonRejectForm.id === id ? andonRejectForm : null;
      if (!f) { setAndonRejectForm({ id, reason: '' }); clearAndonRespError(id); return; }
    }
    runOnce('andonresp-' + id, () => handleOperatorResponseNow(id, action), 800);
  };
  const handleOperatorResponseNow = async (id: string, action: 'accept' | 'issue_persists') => {
    const notes = action === 'issue_persists' && andonRejectForm && andonRejectForm.id === id ? andonRejectForm.reason.trim() : '';
    const gen = sessionGenRef.current;
    try {
      const r = await authFetch(`${API_BASE}/andons/${id}/operator-response`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(notes ? { action, notes } : { action })
      });
      const j = await r.json().catch(() => ({}));
      if (sessionEnded(gen)) return;
      if (!r.ok) {
        setAndonRespError(p => ({ ...p, [id]: (action === 'accept' ? 'Not accepted: ' : 'Not rejected: ') + (j.error || `HTTP ${r.status}`) }));
        return;
      }
      clearAndonRespError(id);
      setAndonRejectForm(prev => (prev && prev.id === id ? null : prev));
      if (j && j.andon) setAndons(prev => prev.map((a: any) => (a.andon_id === id ? { ...a, ...j.andon } : a)));
    } catch (err: any) {
      if (sessionEnded(gen)) return;

      if (!isNoAnswerError(err)) setAndonRespError(p => ({ ...p, [id]: 'Not sent: the server could not be reached (network error). Nothing was changed; please try again.' }));
      return;
    }
    refreshAllData();
  };

// ==== block 3 end ====
// ==== block 4 begin (keep marker) ====

  const [andonSeenError, setAndonSeenError] = useState<Record<string, string>>({});
  const andonIsEscalatedC = (a: any) => !!a && (a.status === 'Escalated' || (Number(a.escalation_level) > 1 && ['Raised', 'Acknowledged', 'In Progress'].includes(a.status)));
  const handleAndonSeen = async (id: string) => {
    setAndonSeenError(p => { if (!(id in p)) return p; const n = { ...p }; delete n[id]; return n; });
    const gen = sessionGenRef.current;
    try {
      const r = await authFetch(`${API_BASE}/andons/${id}/seen`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const j: any = await r.json().catch(() => ({}));
      if (sessionEnded(gen)) return;
      if (!r.ok) { setAndonSeenError(p => ({ ...p, [id]: 'Seen not stored: ' + (j.error || `HTTP ${r.status}`) })); return; }
      const at = j && j.receipt ? j.receipt.seen_at : new Date().toISOString();
      setAndons(prev => prev.map((a: any) => (a.andon_id === id ? { ...a, seen_by_me_at: at } : a)));
    } catch (err: any) {
      if (isNoAnswerError(err) || sessionEnded(gen)) return;
      setAndonSeenError(p => ({ ...p, [id]: 'Seen not stored: the server could not be reached (network error). Nothing was changed; please try again.' }));
    }
  };
  const renderAndonSeen = (a: any, where: 'floor' | 'queue') => {
    const id = a.andon_id;
    const err = andonSeenError[id];
    const hm = (iso: string) => { const d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleTimeString([], HM24); };
    return (
      <div data-testid={`${where}-andon-seen-box`} data-andon-id={id} style={{ display: 'inline-flex', flexDirection: 'column', gap: '3px', alignItems: 'flex-start' }}>
        {a.seen_by_me_at ? (
          <span data-testid={`${where}-andon-seen-receipt`} className="badge badge-info" style={{ fontSize: '11px' }}
            title="Read-only receipt: you have seen this escalated andon. It is not a response; the technician still handles it.">
            Seen at {hm(a.seen_by_me_at)} (read-only receipt)
          </span>
        ) : (
          <BusyButton type="button" data-testid={`${where}-andon-seen`} ownErrors onClick={() => handleAndonSeen(id)}
            className="btn btn-secondary" style={{ padding: '4px 10px', fontSize: '11px', whiteSpace: 'nowrap' }}
            title="Read-only receipt that you have seen this escalated andon (not a response)">
            Seen
          </BusyButton>
        )}
        {err && <div data-testid={`${where}-andon-seen-error`} role="alert" style={{ fontSize: '11px', color: '#f87171' }}>{err}</div>}
      </div>
    );
  };
// ==== block 4 end ====
