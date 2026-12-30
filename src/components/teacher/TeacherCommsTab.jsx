import React, { useState, useEffect, useCallback } from 'react';
import { Megaphone, CalendarCheck, DollarSign, Plus, Trash2, FileText, Send, Loader2 } from 'lucide-react';
import { api } from '../../api/client';
import { StatusBadge } from '../ConfirmModal';
import { exportSalarySlipPDF } from '../../utils/exportUtils';

export default function TeacherCommsTab({ initialSection = 'notices', user, notify }) {
  const [section, setSection] = useState(initialSection);
  const [notices, setNotices] = useState([]);
  const [batches, setBatches] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [payroll, setPayroll] = useState([]);
  const [loading, setLoading] = useState(true);

  const [noticeForm, setNoticeForm] = useState({ title: '', body: '', target_batch_ids: [], priority: 'normal', expires_at: '' });
  const [leaveForm, setLeaveForm] = useState({ leave_type: 'Casual Leave', start_date: '', end_date: '', reason: '' });

  useEffect(() => { setSection(initialSection); }, [initialSection]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [nRes, bRes, lRes, pRes] = await Promise.allSettled([
        api.get('/api/notices'),
        api.get('/api/academics/batches'),
        api.get('/api/staff/leaves'),
        api.get('/api/staff/payroll'),
      ]);
      if (nRes.status === 'fulfilled' && nRes.value?.success) setNotices(nRes.value.data || []);
      if (bRes.status === 'fulfilled' && bRes.value?.success) setBatches(bRes.value.data || []);
      if (lRes.status === 'fulfilled' && lRes.value?.success) setLeaves(lRes.value.data || []);
      if (pRes.status === 'fulfilled' && pRes.value?.success) setPayroll(pRes.value.data || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);

  const toggleBatch = (id) => {
    setNoticeForm((f) => ({
      ...f,
      target_batch_ids: f.target_batch_ids.includes(id)
        ? f.target_batch_ids.filter((x) => x !== id)
        : [...f.target_batch_ids, id],
    }));
  };

  const publishNotice = async (e) => {
    e.preventDefault();
    if (noticeForm.target_batch_ids.length === 0) {
      notify?.('error', 'Select at least one assigned batch.');
      return;
    }
    try {
      const res = await api.post('/api/notices', { ...noticeForm, target_type: 'batches' });
      if (res.success) {
        notify?.('success', 'Notice sent to your batch(es)!');
        setNoticeForm({ title: '', body: '', target_batch_ids: [], priority: 'normal', expires_at: '' });
        loadAll();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const deleteNotice = async (id) => {
    try {
      await api.delete(`/api/notices/${id}`);
      notify?.('success', 'Notice removed.');
      loadAll();
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const applyLeave = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/api/staff/leaves', leaveForm);
      if (res.success) {
        notify?.('success', 'Leave application submitted to admin.');
        setLeaveForm({ leave_type: 'Casual Leave', start_date: '', end_date: '', reason: '' });
        loadAll();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        {[
          { id: 'notices', label: 'Notices', icon: Megaphone },
          { id: 'leaves', label: 'Leave Requests', icon: CalendarCheck },
          { id: 'salary', label: 'Salary & Slips', icon: DollarSign },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button key={t.id} onClick={() => setSection(t.id)} className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${section === t.id ? 'bg-emerald-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {loading ? <div className="py-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-emerald-600" /></div> :
        section === 'notices' ? (
          <div className="space-y-5">
            <form onSubmit={publishNotice} className="space-y-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <h3 className="text-sm font-bold">Send Notice to My Assigned Batches</h3>
              <div className="grid sm:grid-cols-3 gap-3">
                <input required placeholder="Title *" value={noticeForm.title} onChange={(e) => setNoticeForm({ ...noticeForm, title: e.target.value })} className="sm:col-span-2 px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
                <select value={noticeForm.priority} onChange={(e) => setNoticeForm({ ...noticeForm, priority: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs">
                  <option value="normal">Normal</option>
                  <option value="important">Important</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
              <div className="flex flex-wrap gap-2 text-xs">
                {batches.length === 0 ? <span className="text-slate-400">No batches assigned.</span> : batches.map((b) => (
                  <label key={b.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 cursor-pointer">
                    <input type="checkbox" checked={noticeForm.target_batch_ids.includes(b.id)} onChange={() => toggleBatch(b.id)} /> {b.name}
                  </label>
                ))}
              </div>
              <textarea required rows={2} placeholder="Message *" value={noticeForm.body} onChange={(e) => setNoticeForm({ ...noticeForm, body: e.target.value })} className="w-full px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
              <div className="flex items-center justify-between gap-2">
                <input type="date" value={noticeForm.expires_at} onChange={(e) => setNoticeForm({ ...noticeForm, expires_at: e.target.value })} className="px-3 py-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg text-xs" />
                <button type="submit" disabled={batches.length === 0} className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"><Plus className="w-3.5 h-3.5" /> Publish</button>
              </div>
            </form>
            <div className="space-y-2.5">
              {notices.length === 0 ? <p className="text-sm text-slate-400 text-center py-6">No notices available.</p> : notices.map((n) => (
                <div key={n.id} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex justify-between gap-3 text-xs">
                  <div>
                    <p className="font-bold text-sm text-slate-900 dark:text-white">{n.title}</p>
                    <p className="text-slate-600 dark:text-slate-300 mt-0.5">{n.body}</p>
                    <span className="text-[10px] text-slate-400 block mt-1">By {n.created_by_name} • {new Date(n.created_at).toLocaleDateString()}</span>
                  </div>
                  {n.created_by === user?.id && <button onClick={() => deleteNotice(n.id)} className="text-rose-500 cursor-pointer self-start"><Trash2 className="w-4 h-4" /></button>}
                </div>
              ))}
            </div>
          </div>
        ) : section === 'leaves' ? (
          <div className="space-y-5">
            <form onSubmit={applyLeave} className="grid sm:grid-cols-3 gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <select value={leaveForm.leave_type} onChange={(e) => setLeaveForm({ ...leaveForm, leave_type: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs">
                {['Casual Leave', 'Medical Leave', 'Academic / Conference Leave', 'Emergency Leave', 'Other'].map((t) => <option key={t}>{t}</option>)}
              </select>
              <input required type="date" value={leaveForm.start_date} onChange={(e) => setLeaveForm({ ...leaveForm, start_date: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
              <input required type="date" value={leaveForm.end_date} onChange={(e) => setLeaveForm({ ...leaveForm, end_date: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
              <textarea required rows={2} placeholder="Reason *" value={leaveForm.reason} onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })} className="sm:col-span-3 px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
              <div className="sm:col-span-3 flex justify-end"><button type="submit" className="px-5 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"><Send className="w-3.5 h-3.5" /> Submit Leave Request</button></div>
            </form>
            <div className="space-y-2.5">
              {leaves.length === 0 ? <p className="text-sm text-slate-400 text-center py-6">No leave requests submitted yet.</p> : leaves.map((l) => (
                <div key={l.id} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex justify-between items-center gap-3 text-xs">
                  <div>
                    <p className="font-bold text-sm">{l.leave_type} ({l.days} day(s))</p>
                    <p className="text-slate-500">{l.start_date} to {l.end_date} • "{l.reason}"</p>
                    {l.admin_remark && <p className="text-emerald-600 mt-0.5">Admin: {l.admin_remark}</p>}
                  </div>
                  <StatusBadge status={l.status} />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {payroll.length === 0 ? <p className="text-sm text-slate-400 text-center py-8">No payroll records generated yet.</p> : payroll.map((p) => (
              <div key={p.id} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <strong className="text-sm">{p.month_year}</strong>
                    <StatusBadge status={p.status} />
                    {Number(p.basic_salary || 0) <= 0 && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">Salary not set</span>
                    )}
                  </div>
                  <p className="text-slate-500">Basic: ₹{Number(p.basic_salary || 0).toLocaleString()} • Allowances: ₹{Number(p.allowances || 0).toLocaleString()} • Deductions: ₹{Number(p.deductions || 0).toLocaleString()}</p>
                  {p.status === 'Credited' && (
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                      Paid on {p.paid_date || '-'}{p.payment_method ? ` • ${p.payment_method}` : ''}{p.reference_id ? ` • Ref: ${p.reference_id}` : ''} (External payment)
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-base font-black text-emerald-700 dark:text-emerald-400">₹{Number(p.net_salary || 0).toLocaleString()}</span>
                  <button onClick={() => exportSalarySlipPDF(p, user)} className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center gap-1 cursor-pointer">
                    <FileText className="w-3.5 h-3.5" /> PDF Slip
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
    </div>
  );
}
