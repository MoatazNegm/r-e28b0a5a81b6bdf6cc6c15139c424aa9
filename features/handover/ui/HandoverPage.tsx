
import { CheckCircle2, CheckSquare, Clock, ShieldAlert, Square } from 'lucide-react';
import React from 'react';
import { useApp } from '@app/AppContext';
import { useCommonUi } from '@app/useCommonUi';
import { FiveSBadge, FiveSRowResult } from '@features/five-s/ui/FiveS';
import { useSopsActions } from '@features/sops/ui/useSopsActions';
import { BusyButton } from '@shared/BusyButton';
import { HM24 } from '@shared/fmtTime';
import { LoadingSpinner } from '@shared/LoadingSpinner';
import { TableSearchBox } from '@shared/TableSearchBox';
import { HandoverPanel } from './HandoverPanel';

export function HandoverPage() {
  const {
    activeLine, activeProduct, activeSite, authFetch, currentUser, handleCheckSop, isKzSop, isQueueActorRole,
    isSopRelevantToScope, ready, refusedInRow2, renderSopBlocked, renderSopNeeds, selectedLines,
    setTableSearches, shiftHandover, shiftSchedule, sopCheckingIds, sopCommitBlock, sopNeedsMyAction,
    sopNoAnswer, sopsList, tableSearches, userRole,
  } = useApp();
  const { fieldEmptyCell, getProcessedTableData, isFieldRole } = useCommonUi();
  const { cadenceText } = useSopsActions();
  return (
                <div>
                  <div style={{ marginBottom: '24px' }}>
                    <h1 style={{ fontSize: '24px', fontWeight: '800', color: '#fff' }}>Shift Handover & Daily Management Pack</h1>
                    <p style={{ color: 'var(--text-muted)', fontSize: '14px', marginTop: '4px' }}>
                      Shift-to-shift transition pack with carry-over actions and digital supervisor verification.
                    </p>
                  </div>
                  <HandoverPanel authFetch={authFetch} role={currentUser?.role} />

                  {}
                  <div style={{
                    background: 'linear-gradient(90deg, rgba(59, 130, 246, 0.18), rgba(99, 102, 241, 0.18))',
                    border: '1px solid #3b82f6',
                    borderRadius: '8px',
                    padding: '14px 20px',
                    marginBottom: '20px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '12px'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <Clock size={20} color="#60a5fa" />
                      <div>
                        <div style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#93c5fd', fontWeight: 700 }}>
                          Active Shift Handover Cycle
                        </div>
                        <div style={{ fontSize: '15px', fontWeight: 800, color: '#fff' }}>
                          {shiftSchedule?.handover_summary || shiftHandover?.shift_schedule?.handover_summary || 'Shift schedule not loaded yet'}
                        </div>
                      </div>
                    </div>
                    <span className="badge badge-success" style={{ padding: '6px 12px', fontSize: '12px' }}>
                      {shiftSchedule?.duration_hours || 8}h Shift Standard Cadence (SOPs Reset per Shift)
                    </span>
                  </div>

                  <div className="card" style={{ marginBottom: '24px' }}>
                    <h3 style={{ fontSize: '16px', fontWeight: '700', marginBottom: '12px', color: '#60a5fa' }}>
                      {shiftHandover?.shift || 'Shift Handover Briefing'}
                    </h3>
                    {}
                    {!ready('handover') ? <LoadingSpinner /> : (shiftHandover?.handover_checklist || []).length === 0 ? (
                      <div style={{ padding: '14px', color: 'var(--text-muted)', fontSize: '13px', background: 'var(--bg-secondary)', borderRadius: '8px' }}>
                        No handover records in this shift yet. Confirmed handover SOPs appear here.
                      </div>
                    ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '12px' }}>
                      {(shiftHandover?.handover_checklist || []).map((c: any, i: number) => (
                        <div key={i} style={{ padding: '12px', background: 'var(--bg-secondary)', borderRadius: '8px' }}>
                          <div style={{ fontSize: '13px', fontWeight: '600', marginBottom: '4px' }}>{c.item}</div>
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '6px' }}>{[c.line, c.by, c.at ? new Date(c.at).toLocaleTimeString([], HM24) : ''].filter(Boolean).join(' | ')}</div>
                          <span className={`badge ${c.status === 'Checked' ? 'badge-success' : c.status === 'Missed' ? 'badge-danger' : 'badge-warning'}`}>
                            {c.status}
                          </span>
                        </div>
                      ))}
                    </div>
                    )}
                  </div>

                  {}
                  <div className="card" style={{ marginBottom: '24px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                      <div>
                        <h3 style={{ fontSize: '16px', fontWeight: '700', color: '#fff', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <CheckSquare size={18} color="#10b981" /> Shift Handover SOPs &amp; Compliance Sign-off
                        </h3>
                        <p style={{ color: 'var(--text-muted)', fontSize: '12px', margin: '4px 0 0 0' }}>
                          Non-manager shift transition protocol: Operator, Maintenance, and Supervisor review and digitally acknowledge standard handover SOPs.
                        </p>
                      </div>
                      <span className="badge badge-success">
                        Signed Off as: {currentUser?.name || currentUser?.username || userRole} ({currentUser?.role || userRole})
                      </span>
                    </div>

                    {(() => {
                      const handoverSops = sopsList.filter(s =>
                        String(s.process_type || '').toLowerCase().includes('handover') &&
                        (!isQueueActorRole || sopNeedsMyAction(s)) &&
                        !s.is_committed_current_window &&
                        s.status !== 'COMMITTED_ON_TIME' &&
                        s.status !== 'STAGED' &&
                        isSopRelevantToScope(s, activeSite, activeLine, activeProduct, currentUser?.role || userRole, (currentUser?.role || userRole) === 'Supervisor' ? selectedLines : undefined)
                      );
                      const processedHandoverSops = getProcessedTableData(handoverSops, 'handover_sops');
                      return (
                        <>
                          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '12px' }}>
                            <TableSearchBox searches={tableSearches} setSearches={setTableSearches}
                              tableKey="handover_sops"
                              placeholder="Search handover SOP, title, line, role..."
                              totalCount={handoverSops.length}
                              filteredCount={processedHandoverSops.length}
                            />
                          </div>
                          <div className="table-container">
                            <table className="sop-stack" style={{ width: '100%', fontSize: '12px' }}>
                              <thead>
                                <tr>
                                  <th style={{ width: '220px' }}>Line &amp; Target Cell</th>
                                  <th style={{ width: '180px' }}>Cadence / Duration</th>
                                  <th style={{ width: '180px' }}>Assigned Role</th>
                                  <th style={{ textAlign: 'center', minWidth: '180px' }}>Verification Status</th>
                                </tr>
                              </thead>
                              <tbody>
                                {processedHandoverSops.map((s: any) => (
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
                                      <td colSpan={4} style={{ padding: '12px 16px 8px 16px', borderBottom: 'none' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', marginBottom: '6px' }}>
                                          <div className="sop-title-row" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                            <span className="mono" style={{ fontWeight: 800, color: '#93c5fd', background: 'rgba(96, 165, 250, 0.15)', padding: '3px 8px', borderRadius: '4px', fontSize: '12px' }}>
                                              {s.sop_id || `SOP-HO-${s.id}`}
                                            </span>
                                            <span className="sop-title" style={{ fontWeight: 700, color: '#fff', fontSize: '14px' }}>
                                              {s.title}
                                            </span>
                                            <FiveSBadge authFetch={authFetch} sop={s} />
                                          </div>
                                          {s.critical_safety === 1 && (
                                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: '#fbbf24', background: 'rgba(245, 158, 11, 0.15)', border: '1px solid rgba(245, 158, 11, 0.3)', padding: '2px 8px', borderRadius: '4px' }}>
                                              <ShieldAlert size={13} />
                                              <span>Critical Safety Protocol</span>
                                            </div>
                                          )}
                                        </div>
                                        {s.description && (
                                          <div style={{ fontSize: '13px', color: '#cbd5e1', lineHeight: '1.5', background: 'rgba(0, 0, 0, 0.25)', padding: '8px 12px', borderRadius: '6px', border: '1px solid rgba(255, 255, 255, 0.05)' }}>
                                            <span style={{ color: '#93c5fd', fontWeight: 600 }}>Handover Instructions &amp; Checkpoints: </span>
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
                                        <div style={{ fontWeight: 600 }}>{s.line}</div>
                                        <div style={{ fontSize: '11px', color: 'var(--text-dim)' }}>{s.product || 'All Products'}</div>
                                      </td>
                                      <td className="mono">
                                        {isKzSop(s) ? '-' : `${s.standard_sec}s`} &bull; <span className="badge badge-purple">{cadenceText(s)}</span>
                                      </td>
                                      <td>
                                        <span className="badge badge-info">{s.assigned_role || 'Supervisor / Operator'}</span>
                                      </td>
                                      <td style={{ textAlign: 'center' }}>
                                        {s.is_committed_current_window || s.status === 'COMMITTED_ON_TIME' || s.status === 'STAGED'  ? (
                                          <>
    <span className="badge badge-success" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '6px 12px', fontSize: '11px' }}>
                                            <CheckCircle2 size={13} /> Verified &bull; Committed On-Time
                                          </span>
                                          <FiveSRowResult authFetch={authFetch} sopId={String(s.sop_id)} /> {}
                                          </>
                                        ) : sopCommitBlock(s) ? renderSopBlocked(s, sopCommitBlock(s) as string, 'Commit Handover Check') : (
                                          <>
                                          <BusyButton
                                            onClick={(ev) => handleCheckSop(s.id, ev)}
                                            disabled={!!sopCheckingIds[String(s.id)]}
                                            busy={!!sopCheckingIds[String(s.id)]}
                                            data-testid="sop-confirm"
                                            data-sop-id={String(s.id)}
                                            noAnswer={!!sopNoAnswer[String(s.id)]}
                                            className="btn btn-primary"
                                            style={{ padding: '6px 14px', fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                                          >
                                            {!!sopCheckingIds[String(s.id)] ? null : <Square size={12} />}
                                            Commit Handover Check
                                          </BusyButton>
                                          {refusedInRow2(s)}
                                          </>
                                        )}
                                      </td>
                                    </tr>
                                  </React.Fragment>
                                ))}
                                {processedHandoverSops.length === 0 && (
                                  <tr>
                                    <td colSpan={4} style={{ textAlign: 'center', padding: '20px', color: 'var(--text-muted)' }}>
                                      {!ready('sops') ? <LoadingSpinner /> : handoverSops.length === 0
                                        ? (isFieldRole ? fieldEmptyCell('handover') : 'All shift handover procedures verified for active production cadence.')
                                        : 'No shift handover SOPs match your search.'}
                                    </td>
                                  </tr>
                                )}
                              </tbody>
                            </table>
                          </div>
                        </>
                      );
                    })()}
                  </div>
                </div>
  );
}
