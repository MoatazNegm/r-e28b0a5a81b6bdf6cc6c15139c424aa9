
import { Activity, AlertTriangle, CheckCircle2, Clock, Filter, Search, ShieldAlert, ShieldCheck, Square, X } from 'lucide-react';
import React from 'react';
import { useApp } from '@app/AppContext';
import { useCommonUi } from '@app/useCommonUi';
import { FiveSBadge, FiveSMyResults, FiveSRowResult } from '@features/five-s/ui/FiveS';
import { useSopsActions } from '@features/sops/ui/useSopsActions';
import { BusyButton } from '@shared/BusyButton';
import { LoadingSpinner } from '@shared/LoadingSpinner';

export function FlowPage() {
  const {
    FIELD_EMPTY_MSG, FIELD_EMPTY_SUB, activeLine, activeProduct, activeSite, authFetch, currentUser,
    filteredSopLogs, flowData, handleCheckSop, isKzSop, isSopRelevantToScope, ready, refusedInRow2,
    renderKaizenTask, renderSopBlocked, renderSopNeeds, rv, selectedLines, setSopAdherenceTileFilter,
    setSopSearchQuery, sopAdherenceTileFilter, sopCheckingIds, sopCommitBlock, sopComplianceSummary,
    sopNeedsMyAction, sopNoAnswer, sopSearchQuery, sopsList, userRole,
  } = useApp();
  const { isFieldRole } = useCommonUi();
  const { cadenceText } = useSopsActions();
  return (
                <div>
                  <div style={{ marginBottom: '24px' }}>
                    <h1 style={{ fontSize: '24px', fontWeight: '800', color: '#fff' }}>Production Flow, Job Tracking & Standard Work</h1>
                    <p style={{ color: 'var(--text-muted)', fontSize: '14px', marginTop: '4px' }}>
                      WIP tracking, bottleneck management, Takt vs Cycle Time comparisons, and digital Standard Work SOPs.
                    </p>
                  </div>
                  {currentUser && ['Machine Operator', 'Maintenance Technician', 'Supervisor'].includes(currentUser.role) && <FiveSMyResults authFetch={authFetch} />} {}

                  <div className="card" style={{ marginBottom: '24px' }}>
                    <h3
                      style={{ fontSize: '16px', fontWeight: '700', marginBottom: '16px', color: '#fff' }}
                      data-balloon-title="Customer Takt Time Pacing"
                      data-balloon-category="Paced Production"
                      data-balloon-formula="Available Net Production Time / Customer Demand"
                      data-balloon-benchmark={`Target Beat: ${flowData?.takt_time_sec || 7.2} sec/unit`}
                      data-balloon-desc="Heartbeat pace of production required to satisfy customer demand without overproduction or stockouts."
                    >
                      Takt Time Pacing (Target: {flowData?.takt_time_sec || 7.2} sec/unit)
                    </h3>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px' }}>
                      {flowData?.jobs?.map((j: any, i: number) => (
                        <div
                          key={i}
                          style={{ padding: '16px', background: 'var(--bg-secondary)', borderRadius: '8px' }}
                          data-balloon-title={`Job Pacing: ${j.job_id} (${j.product})`}
                          data-balloon-category="Production Flow"
                          data-balloon-benchmark={`Status: ${j.takt_status}`}
                          data-balloon-desc={`Observed cycle time is ${j.cycle_time_sec}s vs Takt 7.2s. Current WIP buffer holds ${j.wip_buffer} units.`}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                            <span style={{ fontWeight: '700' }}>{j.job_id} &bull; {j.product}</span>
                            <span className={`badge ${j.takt_status.includes('Behind') ? 'badge-danger' : 'badge-success'}`}>{j.takt_status}</span>
                          </div>
                          <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '8px' }}>
                            Completed: <strong style={{ color: '#fff' }}>{j.completed_units}</strong> / {j.target_units} units
                          </div>
                          <div style={{ fontSize: '12px', color: '#60a5fa' }}>
                            Observed Cycle Time: <strong>{j.cycle_time_sec}s</strong> (Takt 7.2s)
                          </div>
                          <div style={{ fontSize: '12px', color: '#fbbf24', marginTop: '4px' }}>
                            WIP Buffer: {j.wip_buffer} units
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {}
                  <div className="card" style={{ marginBottom: '24px', background: 'linear-gradient(135deg, rgba(30,41,59,0.7) 0%, rgba(15,23,42,0.9) 100%)', border: '1px solid var(--border-color)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                      <div>
                        <h3 style={{ fontSize: '17px', fontWeight: '800', color: '#fff', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <ShieldCheck size={20} color="#10b981" />
                          SOP On-Time Adherence &amp; Compliance Dashboard
                        </h3>
                        <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
                          Enforces standard work compliance with active 30-min window deadlines, interactive check-offs, and failure tracking.
                        </p>
                      </div>
                      <span className="badge badge-purple" style={{ fontSize: '11px', padding: '4px 10px' }}>
                        Active Role: {currentUser?.role || userRole}
                      </span>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '14px' }}>
                      {}
                      <div
                        onClick={() => setSopAdherenceTileFilter(null)}
                        style={{
                          background: 'var(--bg-secondary)',
                          padding: '14px',
                          borderRadius: '8px',
                          borderLeft: sopComplianceSummary.compliance_pct >= 85 ? '4px solid #10b981' : sopComplianceSummary.compliance_pct >= 70 ? '4px solid #f59e0b' : '4px solid #ef4444',
                          cursor: 'pointer'
                        }}
                        title="Click to reset filters"
                      >
                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '700', textTransform: 'uppercase' }}>
                          On-Time Adherence Rate
                        </div>
                        <div style={{ fontSize: '24px', fontWeight: '800', color: sopComplianceSummary.compliance_pct >= 85 ? '#10b981' : sopComplianceSummary.compliance_pct >= 70 ? '#fbbf24' : '#ef4444', marginTop: '4px' }}>
                          {sopComplianceSummary.compliance_pct == null ? "n/a" : sopComplianceSummary.compliance_pct + "%"}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-dim)', marginTop: '2px' }}>
                          {sopAdherenceTileFilter ? 'Click to show all SOPs' : 'Target: ≥ 85.0% On-Time'}
                        </div>
                      </div>

                      {}
                      <div
                        onClick={() => setSopAdherenceTileFilter(prev => prev === 'COMMITTED' ? null : 'COMMITTED')}
                        style={{
                          background: sopAdherenceTileFilter === 'COMMITTED' ? 'rgba(16, 185, 129, 0.2)' : 'var(--bg-secondary)',
                          padding: '14px',
                          borderRadius: '8px',
                          borderLeft: '4px solid #10b981',
                          border: sopAdherenceTileFilter === 'COMMITTED' ? '2px solid #10b981' : undefined,
                          boxShadow: sopAdherenceTileFilter === 'COMMITTED' ? '0 0 10px rgba(16, 185, 129, 0.4)' : undefined,
                          cursor: 'pointer'
                        }}
                        title="Click to filter by Committed On-Time"
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '700', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <CheckCircle2 size={13} color="#10b981" /> Committed On-Time
                          </div>
                          {sopAdherenceTileFilter === 'COMMITTED' && <span style={{ fontSize: '10px', background: '#047857', color: '#fff', padding: '1px 5px', borderRadius: '3px' }}>FILTERED</span>}
                        </div>
                        <div style={{ fontSize: '24px', fontWeight: '800', color: '#10b981', marginTop: '4px' }}>
                          {rv('sops', sopComplianceSummary.committed_on_time)}{ready('sops') ? ' Checks' : ''}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-dim)', marginTop: '2px' }}>
                          {sopAdherenceTileFilter === 'COMMITTED' ? 'Click to clear filter' : 'Verified before window deadline'}
                        </div>
                      </div>

                      {}
                      <div
                        onClick={() => setSopAdherenceTileFilter(prev => prev === 'PENDING' ? null : 'PENDING')}
                        style={{
                          background: sopAdherenceTileFilter === 'PENDING' ? 'rgba(59, 130, 246, 0.2)' : 'var(--bg-secondary)',
                          padding: '14px',
                          borderRadius: '8px',
                          borderLeft: '4px solid #3b82f6',
                          border: sopAdherenceTileFilter === 'PENDING' ? '2px solid #3b82f6' : undefined,
                          boxShadow: sopAdherenceTileFilter === 'PENDING' ? '0 0 10px rgba(59, 130, 246, 0.4)' : undefined,
                          cursor: 'pointer'
                        }}
                        title="Click to filter by Pending in Window"
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '700', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <Clock size={13} color="#3b82f6" /> Pending In Window
                          </div>
                          {sopAdherenceTileFilter === 'PENDING' && <span style={{ fontSize: '10px', background: '#2563eb', color: '#fff', padding: '1px 5px', borderRadius: '3px' }}>FILTERED</span>}
                        </div>
                        <div style={{ fontSize: '24px', fontWeight: '800', color: '#60a5fa', marginTop: '4px' }}>
                          {rv('sops', sopComplianceSummary.pending_count)}{ready('sops') ? ' Due' : ''}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-dim)', marginTop: '2px' }}>
                          {sopAdherenceTileFilter === 'PENDING' ? 'Click to clear filter' : 'Awaiting user check-off'}
                        </div>
                      </div>

                      {}
                      <div
                        onClick={() => setSopAdherenceTileFilter(prev => prev === 'MISSED' ? null : 'MISSED')}
                        style={{
                          background: sopAdherenceTileFilter === 'MISSED' ? 'rgba(239, 68, 68, 0.2)' : 'var(--bg-secondary)',
                          padding: '14px',
                          borderRadius: '8px',
                          borderLeft: '4px solid #ef4444',
                          border: sopAdherenceTileFilter === 'MISSED' ? '2px solid #ef4444' : undefined,
                          boxShadow: sopAdherenceTileFilter === 'MISSED' ? '0 0 10px rgba(239, 68, 68, 0.4)' : undefined,
                          cursor: 'pointer'
                        }}
                        title="Click to filter by Missed Deadlines"
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: '700', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <AlertTriangle size={13} color="#ef4444" /> Missed Deadlines
                          </div>
                          {sopAdherenceTileFilter === 'MISSED' && <span style={{ fontSize: '10px', background: '#b91c1c', color: '#fff', padding: '1px 5px', borderRadius: '3px' }}>FILTERED</span>}
                        </div>
                        <div style={{ fontSize: '24px', fontWeight: '800', color: '#ef4444', marginTop: '4px' }}>
                          {rv('sops', sopComplianceSummary.missed_count)}{ready('sops') ? ' Missed' : ''}
                        </div>
                        <div style={{ fontSize: '11px', color: '#f87171', marginTop: '2px' }}>
                          {sopAdherenceTileFilter === 'MISSED' ? 'Click to clear filter' : 'Failed to check on time'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {}
                  {(() => {
                    const userRoleStr = currentUser?.role || userRole;
                    const scopedSops = sopsList.filter((s: any) =>
                      isSopRelevantToScope(s, activeSite, activeLine, activeProduct, userRoleStr, userRoleStr === 'Supervisor' ? selectedLines : undefined)
                    );
                    const displaySopsList = scopedSops.filter((s: any) => {
                      if (isFieldRole) {
                        if (!sopNeedsMyAction(s) || sopAdherenceTileFilter === 'COMMITTED') return false;
                        if (sopAdherenceTileFilter === 'MISSED') return s.urgency_tier === 'FLICKERING_RED' || s.status === 'MISSED_DEADLINE';
                        return true;
                      }



                      if (!sopAdherenceTileFilter && userRoleStr === 'Supervisor') return sopNeedsMyAction(s);
                      if (!sopAdherenceTileFilter) return !s.is_committed_current_window && s.status !== 'COMMITTED_ON_TIME' && s.status !== 'STAGED';
                      if (sopAdherenceTileFilter === 'COMMITTED') return s.is_committed_current_window || s.status === 'COMMITTED_ON_TIME' || s.status === 'STAGED';
                      if (sopAdherenceTileFilter === 'PENDING') return !s.is_committed_current_window && s.status !== 'MISSED_DEADLINE' && s.status !== 'STAGED';
                      if (sopAdherenceTileFilter === 'MISSED') return s.urgency_tier === 'FLICKERING_RED' || s.status === 'MISSED_DEADLINE';
                      return true;
                    });

                    return (
                      <div className="card" style={{ marginBottom: '24px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                          <div>
                            <h3 style={{ fontSize: '16px', fontWeight: '700', color: '#fff', margin: 0 }}>
                              Active Standard Operating Procedures (SOPs) &amp; Adherence Checklist ({rv('sops', displaySopsList.length)} of {rv('sops', scopedSops.length)} Active)
                            </h3>
                            <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0' }}>
                              Check off each standard work instruction within the active window to record verified adherence on time.
                            </p>
                          </div>
                          <span className="badge badge-info">
                            Cadenced: 30m Check Cycles &bull; Role Scoped
                          </span>
                        </div>

                        {sopAdherenceTileFilter && (
                          <div style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '8px 14px',
                            background: 'rgba(59, 130, 246, 0.12)',
                            border: '1px solid rgba(59, 130, 246, 0.4)',
                            borderRadius: '6px',
                            marginBottom: '14px',
                            fontSize: '12px',
                            color: '#93c5fd'
                          }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <Filter size={14} />
                              <span>Filtered by: <strong>{sopAdherenceTileFilter}</strong> ({displaySopsList.length} matching SOPs)</span>
                            </div>
                            <BusyButton
                              type="button"
                              onClick={() => setSopAdherenceTileFilter(null)}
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
                                <th style={{ width: '160px' }}>Process Type</th>
                                <th style={{ width: '220px' }}>Line &amp; Target Product</th>
                                <th style={{ width: '120px' }}>Standard Cycle</th>
                                <th style={{ width: '160px' }}>Cadence Frequency</th>
                                <th style={{ width: '160px' }}>Assigned Role</th>
                                <th style={{ textAlign: 'center', minWidth: '180px' }}>Adherence Verification</th>
                              </tr>
                            </thead>
                            <tbody>
                              {displaySopsList.length > 0 ? (
                                displaySopsList.map((s: any) => (
                                  <React.Fragment key={s.id}>
                                    {}
                                    <tr
                                      data-testid="view-action-row" data-title={s.title} data-kind="sop"
                                      style={{
                                        borderLeft: s.critical_safety ? '4px solid #ef4444' : s.is_committed_current_window ? '4px solid #10b981' : '4px solid #3b82f6',
                                        background: s.is_committed_current_window ? 'rgba(16, 185, 129, 0.08)' : 'rgba(30, 41, 59, 0.75)',
                                        borderTop: '2px solid rgba(255, 255, 255, 0.12)'
                                      }}
                                    >
                                      <td colSpan={6} style={{ padding: '12px 16px 8px 16px', borderBottom: 'none' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', marginBottom: '6px' }}>
                                          <div className="sop-title-row" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                            <span className="mono" style={{ fontWeight: 800, color: '#93c5fd', background: 'rgba(96, 165, 250, 0.15)', padding: '3px 8px', borderRadius: '4px', fontSize: '12px' }}>
                                              {s.sop_id || `SOP-${s.id}`}
                                            </span>
                                            <span className="sop-title" style={{ fontWeight: 700, color: '#fff', fontSize: '14px' }}>
                                              {s.title}
                                            </span>
                                            <FiveSBadge authFetch={authFetch} sop={s} />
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
                                            <span style={{ color: '#93c5fd', fontWeight: 600 }}>Standard Work Instructions: </span>
                                            {s.description}
                                          </div>
                                        )}
                                        {!(s.is_committed_current_window || s.status === 'COMMITTED_ON_TIME' || s.status === 'STAGED') && !sopCommitBlock(s) && renderSopNeeds(s)}
                                      </td>
                                    </tr>
                                    {}
                                    <tr
                                      style={{
                                        borderLeft: s.critical_safety ? '4px solid #ef4444' : s.is_committed_current_window ? '4px solid #10b981' : '4px solid #3b82f6',
                                        background: s.is_committed_current_window ? 'rgba(16, 185, 129, 0.04)' : undefined,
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
                                        <span className="stack-label">Standard: </span><span className="mono" style={{ fontSize: '12px' }}>{s.standard_sec ? `${s.standard_sec}s` : '-'}</span>
                                      </td>
                                      <td>
                                        {isKzSop(s) ? renderKaizenTask(s) : <span className="badge badge-info" style={{ fontSize: '10px' }} data-testid="sop-cadence">{cadenceText(s)}</span>}
                                      </td>
                                      <td>
                                        <span className="badge badge-info" style={{ fontSize: '11px' }}>
                                          {s.assigned_role}
                                        </span>
                                      </td>
                                      <td style={{ textAlign: 'center' }}>
                                        {s.is_committed_current_window || s.status === 'COMMITTED_ON_TIME' || s.status === 'STAGED'  ? (
                                          <>
    <span className="badge badge-success" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '6px 12px', fontSize: '11px' }}>
                                            <CheckCircle2 size={14} color="#10b981" /> Committed On-Time
                                          </span>
                                          <FiveSRowResult authFetch={authFetch} sopId={String(s.sop_id)} /> {}
                                          </>
                                        ) : sopCommitBlock(s) ? renderSopBlocked(s, sopCommitBlock(s) as string, 'Commit Check') : (
                                          <>
                                          <BusyButton
                                            type="button"
                                            onClick={(ev) => handleCheckSop(s.id, ev)}
                                            disabled={!!sopCheckingIds[String(s.id)]}
                                            busy={!!sopCheckingIds[String(s.id)]}
                                            data-testid="sop-confirm"
                                            data-sop-id={String(s.id)}
                                            noAnswer={!!sopNoAnswer[String(s.id)]}
                                            className="btn btn-primary"
                                            style={{
                                              padding: '6px 14px',
                                              fontSize: '12px',
                                              display: 'inline-flex',
                                              alignItems: 'center',
                                              justifyContent: 'center',
                                              gap: '6px',
                                              fontWeight: 700
                                            }}
                                          >
                                            {!!sopCheckingIds[String(s.id)] ? (
                                              <>
                                                Committing...
                                              </>
                                            ) : (
                                              <>
                                                <Square size={13} /> Commit Check
                                              </>
                                            )}
                                          </BusyButton>
                                          {refusedInRow2(s)}
                                          </>
                                        )}
                                      </td>
                                    </tr>
                                  </React.Fragment>
                                ))
                              ) : (
                                <tr>
                                  <td colSpan={6} style={{ textAlign: 'center', padding: '36px 20px', color: 'var(--text-muted)' }}>
                                    {!ready('sops') ? <LoadingSpinner /> : (
                                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                                      <span style={{ fontSize: '28px' }}>✨</span>
                                      <div style={{ fontSize: '15px', fontWeight: 700, color: '#34d399' }}>
                                        {isFieldRole ? FIELD_EMPTY_MSG : sopAdherenceTileFilter === 'COMMITTED'
                                          ? 'No committed SOP records in this window.'
                                          : 'All active SOPs have been cleared & acknowledged for this window!'}
                                      </div>
                                      <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                                        {isFieldRole ? FIELD_EMPTY_SUB : sopAdherenceTileFilter === 'COMMITTED'
                                          ? 'Check off active SOPs to record verified compliance.'
                                          : 'Tasks will pop up automatically at the start of their next scheduled frequency interval. (Click "Committed On-Time" in the KPI tile above to view completed checks).'}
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
                );
              })()}

                  {}
                  <div className="card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '12px' }}>
                      <div>
                        <h3 style={{ fontSize: '16px', fontWeight: '700', color: '#fff', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <Activity size={18} color="#3b82f6" />
                          SOP Missing vs. Committed Adherence Log
                        </h3>
                        <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0' }}>
                          Audit log of user SOP adherence. Immediately surfaces missed deadlines when a user fails to check standard work on time.
                        </p>
                      </div>

                      {}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <div style={{ position: 'relative', width: '280px' }}>
                          <Search size={14} style={{ position: 'absolute', left: '10px', top: '10px', color: 'var(--text-muted)' }} />
                          <input autoComplete="off"
                            type="text"
                            placeholder="Search SOP log by ID, title, role, status..." aria-label="Search the SOP log"
                            value={sopSearchQuery}
                            onChange={e => setSopSearchQuery(e.target.value)}
                            style={{ width: '100%', padding: '7px 10px 7px 30px', fontSize: '12px', background: 'var(--bg-secondary)', borderRadius: '6px', border: '1px solid #64748b' }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="table-container" style={{ maxHeight: '420px', overflowY: 'auto' }}>
                      <table style={{ width: '100%', fontSize: '12px' }}>
                        <thead>
                          <tr>
                            <th>Date &amp; Time</th>
                            <th>SOP ID &amp; Process</th>
                            <th>Role &amp; Operator</th>
                            <th>Cadence Window</th>
                            <th>Adherence Status</th>
                            <th>Audit Notes</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredSopLogs.map((log: any) => (
                            <React.Fragment key={log.id || log.log_id}>
                            {}
                            <tr
                              style={{
                                borderLeft: log.status === 'MISSED_DEADLINE' ? '4px solid #ef4444' : '4px solid #10b981',
                                background: log.status === 'MISSED_DEADLINE' ? 'rgba(239, 68, 68, 0.10)' : 'rgba(30, 41, 59, 0.75)',
                                borderTop: '2px solid rgba(255, 255, 255, 0.12)'
                              }}
                            >
                              <td colSpan={6} style={{ padding: '10px 16px 6px 16px', borderBottom: 'none' }}>
                                <div className="sop-title" style={{ fontWeight: 700, color: '#fff', fontSize: '13px' }}>{log.title}</div>
                                {log.description && (
                                  <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px', lineHeight: '1.4', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                                    {log.description}
                                  </div>
                                )}
                              </td>
                            </tr>
                            {}
                            <tr
                              style={{
                                borderLeft: log.status === 'MISSED_DEADLINE' ? '4px solid #ef4444' : '4px solid #10b981',
                                background: log.status === 'MISSED_DEADLINE' ? 'rgba(239, 68, 68, 0.06)' : undefined,
                                borderBottom: '2px solid rgba(255, 255, 255, 0.12)'
                              }}
                            >
                              <td className="mono" style={{ whiteSpace: 'nowrap' }}>
                                {log.checked_at || log.created_at || 'N/A'}
                              </td>
                              <td>
                                <div className="mono" style={{ fontWeight: 700, color: '#60a5fa' }}>{log.sop_id}</div>
                                <div style={{ fontSize: '10px', color: 'var(--text-dim)', textTransform: 'capitalize' }}>
                                  {String(log.process_type || 'standard_work').replace('_', ' ')}
                                </div>
                              </td>
                              <td>
                                <span className="badge badge-info" style={{ fontSize: '10px' }}>{log.assigned_role}</span>
                                <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>{log.operator_id}</div>
                              </td>
                              <td className="mono" style={{ fontSize: '11px' }}>
                                {cadenceText(log)}
                              </td>
                              <td>
                                {log.status === 'COMMITTED_ON_TIME' ? (
                                  <span className="badge badge-success" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                    <CheckCircle2 size={12} /> COMMITTED ON-TIME
                                  </span>
                                ) : log.status === 'STAGED' ? (
                                  <span className="badge" data-testid="sop-history-staged" style={{ background: '#2563eb', color: '#fff', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                    <CheckCircle2 size={12} /> &#9889; STAGED (confirmed, window open)
                                  </span>
                                ) : (
                                  <span className="badge badge-danger" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                    <AlertTriangle size={12} /> MISSED DEADLINE (Failed On-Time)
                                  </span>
                                )}
                              </td>
                              <td style={{ fontSize: '11px', color: log.status === 'MISSED_DEADLINE' ? '#f87171' : 'var(--text-dim)' }}>
                                {log.notes || 'Verified standard work routine.'}
                              </td>
                            </tr>
                            </React.Fragment>
                          ))}
                          {filteredSopLogs.length === 0 && (
                            <tr>
                              <td colSpan={6} style={{ textAlign: 'center', padding: '24px', color: 'var(--text-muted)' }}>
                                {!ready('sops') ? <LoadingSpinner /> : 'No SOP compliance records match current search criteria.'}
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
  );
}
