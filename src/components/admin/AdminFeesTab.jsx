import React, { useState, useEffect, useCallback } from 'react';
import {
  CreditCard, Plus, Edit3, DollarSign, Receipt, FileText, FileSpreadsheet,
  BarChart2, Loader2, X, Trash2, Percent
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { api } from '../../api/client';
import { StatusBadge } from '../ConfirmModal';
import { exportReceiptPDF, exportTableToPDF, exportToExcel } from '../../utils/exportUtils';

export default function AdminFeesTab({ notify }) {
  const [subTab, setSubTab] = useState('ledger');
  const [fees, setFees] = useState([]);
  const [students, setStudents] = useState([]);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [gradeFilter, setGradeFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    studentId: '', totalAmount: 85000, scholarshipAmount: 0, scholarshipReason: '', lateFeeAmount: 0, dueDate: '', notes: '',
  });
  const [editModal, setEditModal] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [payModal, setPayModal] = useState(null);
  const [payForm, setPayForm] = useState({ amount: '', method: 'CASH', remarks: '', installmentId: '' });
  const [instForm, setInstForm] = useState({ title: '', amount: '', dueDate: '' });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [fRes, sRes, rRes] = await Promise.allSettled([
        api.get('/api/fees'),
        api.get('/api/students?status=active&limit=200'),
        api.get('/api/fees/reports/summary'),
      ]);
      if (fRes.status === 'fulfilled' && fRes.value?.success) setFees(fRes.value.data || []);
      if (sRes.status === 'fulfilled' && sRes.value?.success) setStudents(sRes.value.data || []);
      if (rRes.status === 'fulfilled' && rRes.value?.success) setReport(rRes.value.data);
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/api/fees', {
        ...createForm,
        totalAmount: Number(createForm.totalAmount),
        scholarshipAmount: Number(createForm.scholarshipAmount || 0),
        lateFeeAmount: Number(createForm.lateFeeAmount || 0),
      });
      if (res.success) {
        notify?.('success', 'Fee ledger created.');
        setCreateOpen(false);
        loadAll();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    if (!editModal) return;
    try {
      const res = await api.patch(`/api/fees/${editModal.id}`, {
        totalAmount: Number(editForm.totalAmount),
        scholarshipAmount: Number(editForm.scholarshipAmount || 0),
        scholarshipReason: editForm.scholarshipReason || null,
        lateFeeAmount: Number(editForm.lateFeeAmount || 0),
        dueDate: editForm.dueDate,
        notes: editForm.notes || null,
      });
      if (res.success) {
        notify?.('success', 'Fee structure & scholarship saved to database.');
        setEditModal(null);
        loadAll();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const handlePay = async (e) => {
    e.preventDefault();
    if (!payModal) return;
    try {
      const res = await api.post(`/api/fees/${payModal.id}/pay`, {
        amount: Number(payForm.amount),
        method: payForm.method,
        remarks: payForm.remarks || undefined,
        installmentId: payForm.installmentId || undefined,
      });
      if (res.success) {
        notify?.('success', res.message);
        setPayModal(null);
        setPayForm({ amount: '', method: 'CASH', remarks: '', installmentId: '' });
        loadAll();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const addInstallment = async (e) => {
    e.preventDefault();
    if (!editModal) return;
    try {
      const res = await api.post(`/api/fees/${editModal.id}/installments`, {
        title: instForm.title,
        amount: Number(instForm.amount),
        dueDate: instForm.dueDate,
      });
      if (res.success) {
        notify?.('success', 'Installment added.');
        setInstForm({ title: '', amount: '', dueDate: '' });
        setEditModal((m) => ({ ...m, fee_installments: [...(m.fee_installments || []), res.data] }));
        loadAll();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const removeInstallment = async (feeId, instId) => {
    try {
      await api.delete(`/api/fees/${feeId}/installments/${instId}`);
      setEditModal((m) => ({ ...m, fee_installments: (m.fee_installments || []).filter((i) => i.id !== instId) }));
      loadAll();
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const downloadReceipt = async (paymentId) => {
    try {
      const res = await api.get(`/api/fees/receipts/${paymentId}`);
      if (res.success) {
        exportReceiptPDF(res.data.payment, res.data.settings);
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const filtered = fees.filter((f) => {
    if (gradeFilter !== 'All' && f.students?.class_grade !== gradeFilter) return false;
    if (statusFilter !== 'All' && f.status !== statusFilter) return false;
    if (search.trim()) {
      const s = search.toLowerCase();
      return (
        f.students?.users?.name?.toLowerCase().includes(s) ||
        f.students?.student_code?.toLowerCase().includes(s) ||
        f.students?.users?.username?.toLowerCase().includes(s)
      );
    }
    return true;
  });

  const exportLedger = (format) => {
    if (format === 'excel') {
      exportToExcel('fee-ledger.xlsx', 'Fees', filtered.map((f) => ({
        Student: f.students?.users?.name, ID: f.students?.student_code || '-', Class: f.students?.class_grade,
        Gross: f.total_amount, Scholarship: f.scholarship_amount || 0, LateFee: f.late_fee_amount || 0,
        NetPayable: f.net_payable, Paid: f.paid_amount, Balance: f.balance_due, DueDate: f.due_date, Status: f.status,
      })));
    } else {
      exportTableToPDF('fee-ledger.pdf', 'Student Fee Master Ledger', `Records: ${filtered.length}`,
        ['Student', 'Class', 'Gross', 'Scholar.', 'Late', 'Paid', 'Balance', 'Status'],
        filtered.map((f) => [
          f.students?.users?.name || '-', f.students?.class_grade || '-', String(f.total_amount),
          String(f.scholarship_amount || 0), String(f.late_fee_amount || 0), String(f.paid_amount),
          String(f.balance_due), f.status,
        ])
      );
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/70 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800/60">
            Fees & Finance
          </span>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-2">Installments, Scholarships, Receipts & Reports</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => exportLedger('pdf')} className="px-3 py-2 bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border border-rose-200 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"><FileText className="w-3.5 h-3.5" /> PDF</button>
          <button onClick={() => exportLedger('excel')} className="px-3 py-2 bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"><FileSpreadsheet className="w-3.5 h-3.5" /> Excel</button>
          <button onClick={() => setCreateOpen(true)} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"><Plus className="w-4 h-4" /> New Fee Ledger</button>
        </div>
      </div>

      <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <button onClick={() => setSubTab('ledger')} className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${subTab === 'ledger' ? 'bg-emerald-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}><CreditCard className="w-3.5 h-3.5" /> Fee Ledger ({fees.length})</button>
        <button onClick={() => setSubTab('reports')} className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${subTab === 'reports' ? 'bg-emerald-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}><BarChart2 className="w-3.5 h-3.5" /> Financial Reports</button>
      </div>

      {subTab === 'ledger' ? (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-4 gap-3">
            <input placeholder="Search student or ID..." value={search} onChange={(e) => setSearch(e.target.value)} className="sm:col-span-2 px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
            <select value={gradeFilter} onChange={(e) => setGradeFilter(e.target.value)} className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold">
              <option value="All">All Classes</option>
              <option value="11th">11th Standard</option>
              <option value="12th">12th Standard</option>
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold">
              <option value="All">All Statuses</option>
              <option value="Pending">Pending</option>
              <option value="Partial">Partial</option>
              <option value="Paid">Paid</option>
            </select>
          </div>

          {loading ? <div className="py-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-emerald-600" /></div> :
            filtered.length === 0 ? <p className="text-sm text-slate-400 text-center py-8">No fee ledgers found in database.</p> : (
              <div className="space-y-3">
                {filtered.map((f) => (
                  <div key={f.id} className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-bold text-slate-900 dark:text-white">{f.students?.users?.name}</h4>
                          <span className="font-mono text-[10px] text-emerald-700 dark:text-emerald-400">{f.students?.student_code}</span>
                          <span className="text-[10px] px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300 font-bold">{f.students?.class_grade}</span>
                          <StatusBadge status={f.status} />
                          {Number(f.scholarship_amount) > 0 && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-700 flex items-center gap-0.5"><Percent className="w-2.5 h-2.5" /> ₹{Number(f.scholarship_amount).toLocaleString()}</span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-1">
                          Gross: ₹{Number(f.total_amount).toLocaleString()} • Late Fee: ₹{Number(f.late_fee_amount || 0).toLocaleString()} • Net: <strong>₹{Number(f.net_payable).toLocaleString()}</strong> • Paid: <strong className="text-emerald-600">₹{Number(f.paid_amount).toLocaleString()}</strong> • Due: <strong className="text-rose-600">₹{Number(f.balance_due).toLocaleString()}</strong> (by {f.due_date})
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button onClick={() => {
                          setEditModal(f);
                          setEditForm({ totalAmount: f.total_amount, scholarshipAmount: f.scholarship_amount || 0, scholarshipReason: f.scholarship_reason || '', lateFeeAmount: f.late_fee_amount || 0, dueDate: f.due_date, notes: f.notes || '' });
                        }} className="px-3 py-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer">
                          <Edit3 className="w-3.5 h-3.5" /> Edit / Installments
                        </button>
                        {Number(f.balance_due) > 0 && (
                          <button onClick={() => { setPayModal(f); setPayForm({ amount: f.balance_due, method: 'CASH', remarks: '', installmentId: '' }); }} className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer">
                            <DollarSign className="w-3.5 h-3.5" /> Collect
                          </button>
                        )}
                      </div>
                    </div>

                    {(f.fee_payments || []).length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                        {f.fee_payments.map((p) => (
                          <button key={p.id} onClick={() => downloadReceipt(p.id)} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-700 border border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 cursor-pointer hover:bg-emerald-50">
                            <Receipt className="w-3 h-3" /> {p.receipt_number || 'Receipt'} • ₹{Number(p.amount).toLocaleString()} ({p.method})
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
        </div>
      ) : (
        <div className="space-y-5">
          {report?.totals && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"><span className="text-[11px] text-slate-400 uppercase font-bold">Net Expected</span><strong className="text-xl block mt-1">₹{Number(report.totals.netExpected).toLocaleString()}</strong></div>
              <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800"><span className="text-[11px] text-emerald-600 uppercase font-bold">Total Collected</span><strong className="text-xl block mt-1 text-emerald-700 dark:text-emerald-300">₹{Number(report.totals.collected).toLocaleString()}</strong></div>
              <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800"><span className="text-[11px] text-amber-600 uppercase font-bold">Pending Dues</span><strong className="text-xl block mt-1 text-amber-700 dark:text-amber-300">₹{Number(report.totals.pending).toLocaleString()}</strong></div>
              <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800"><span className="text-[11px] text-rose-600 uppercase font-bold">Overdue Ledgers</span><strong className="text-xl block mt-1 text-rose-700 dark:text-rose-300">{report.totals.overdueCount}</strong></div>
            </div>
          )}
          <div className="grid lg:grid-cols-2 gap-4">
            <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700">
              <h4 className="text-xs font-bold uppercase text-slate-500 mb-3">By Payment Method</h4>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={report?.byMethod || []}><CartesianGrid strokeDasharray="3 3" opacity={0.15} /><XAxis dataKey="method" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} /><Tooltip /><Bar dataKey="amount" fill="#059669" radius={[6, 6, 0, 0]} /></BarChart>
              </ResponsiveContainer>
            </div>
            <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700">
              <h4 className="text-xs font-bold uppercase text-slate-500 mb-3">Monthly Collections</h4>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={report?.byMonth || []}><CartesianGrid strokeDasharray="3 3" opacity={0.15} /><XAxis dataKey="month" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} /><Tooltip /><Bar dataKey="amount" fill="#2563eb" radius={[6, 6, 0, 0]} /></BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Create Fee Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleCreate} className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-3 border border-emerald-100 dark:border-slate-700">
            <div className="flex justify-between items-center"><h3 className="font-bold">Create Fee Ledger</h3><button type="button" onClick={() => setCreateOpen(false)} className="text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button></div>
            <select required value={createForm.studentId} onChange={(e) => setCreateForm({ ...createForm, studentId: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs">
              <option value="">Select Student *</option>
              {students.map((s) => <option key={s.id} value={s.id}>{s.users?.name} ({s.student_code || s.class_grade})</option>)}
            </select>
            <input required type="number" min="1" placeholder="Total Fee (₹)" value={createForm.totalAmount} onChange={(e) => setCreateForm({ ...createForm, totalAmount: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
            <div className="grid grid-cols-2 gap-2">
              <input type="number" min="0" placeholder="Scholarship (₹)" value={createForm.scholarshipAmount} onChange={(e) => setCreateForm({ ...createForm, scholarshipAmount: e.target.value })} className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
              <input type="number" min="0" placeholder="Late Fee (₹)" value={createForm.lateFeeAmount} onChange={(e) => setCreateForm({ ...createForm, lateFeeAmount: e.target.value })} className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
            </div>
            <input placeholder="Scholarship Reason" value={createForm.scholarshipReason} onChange={(e) => setCreateForm({ ...createForm, scholarshipReason: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
            <input required type="date" value={createForm.dueDate} onChange={(e) => setCreateForm({ ...createForm, dueDate: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
            <button type="submit" className="w-full py-2.5 bg-emerald-600 text-white rounded-xl text-xs font-bold cursor-pointer">Create Fee Ledger</button>
          </form>
        </div>
      )}

      {/* Edit Fee + Installments Modal */}
      {editModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto border border-emerald-100 dark:border-slate-700">
            <div className="flex justify-between items-center"><h3 className="font-bold">Edit Fee & Installments — {editModal.students?.users?.name}</h3><button onClick={() => setEditModal(null)} className="text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button></div>
            <form onSubmit={handleUpdate} className="space-y-3">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1"><span className="font-bold">Gross Fee (₹)</span><input type="number" required value={editForm.totalAmount} onChange={(e) => setEditForm({ ...editForm, totalAmount: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" /></label>
                <label className="space-y-1"><span className="font-bold text-blue-600">Scholarship (₹)</span><input type="number" min="0" value={editForm.scholarshipAmount} onChange={(e) => setEditForm({ ...editForm, scholarshipAmount: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" /></label>
                <label className="space-y-1"><span className="font-bold text-rose-600">Late Fee (₹)</span><input type="number" min="0" value={editForm.lateFeeAmount} onChange={(e) => setEditForm({ ...editForm, lateFeeAmount: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" /></label>
                <label className="space-y-1"><span className="font-bold">Due Date</span><input type="date" required value={editForm.dueDate} onChange={(e) => setEditForm({ ...editForm, dueDate: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" /></label>
              </div>
              <input placeholder="Scholarship Reason" value={editForm.scholarshipReason} onChange={(e) => setEditForm({ ...editForm, scholarshipReason: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
              <button type="submit" className="w-full py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold cursor-pointer">Save Fee Changes</button>
            </form>

            <div className="space-y-2.5 border-t border-slate-200 dark:border-slate-700 pt-4">
              <h4 className="text-xs font-bold uppercase text-slate-500">Installment Schedule</h4>
              {(editModal.fee_installments || []).map((inst) => (
                <div key={inst.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs">
                  <div><strong>#{inst.installment_no} {inst.title}</strong> — ₹{Number(inst.amount).toLocaleString()} (Due {inst.due_date})</div>
                  <div className="flex items-center gap-2"><StatusBadge status={inst.status} />{Number(inst.paid_amount) === 0 && <button onClick={() => removeInstallment(editModal.id, inst.id)} className="text-rose-500 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>}</div>
                </div>
              ))}
              <form onSubmit={addInstallment} className="grid grid-cols-3 gap-2">
                <input required placeholder="Title" value={instForm.title} onChange={(e) => setInstForm({ ...instForm, title: e.target.value })} className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs" />
                <input required type="number" min="1" placeholder="Amount" value={instForm.amount} onChange={(e) => setInstForm({ ...instForm, amount: e.target.value })} className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs" />
                <input required type="date" value={instForm.dueDate} onChange={(e) => setInstForm({ ...instForm, dueDate: e.target.value })} className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-xs" />
                <button type="submit" className="col-span-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-bold cursor-pointer">Add Installment</button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Collect Payment Modal */}
      {payModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handlePay} className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-3 border border-emerald-100 dark:border-slate-700">
            <div className="flex justify-between items-center"><h3 className="font-bold">Collect Payment — {payModal.students?.users?.name}</h3><button type="button" onClick={() => setPayModal(null)} className="text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button></div>
            <p className="text-xs text-slate-500">Remaining balance: <strong>₹{Number(payModal.balance_due).toLocaleString()}</strong></p>
            <input required type="number" min="1" max={payModal.balance_due} placeholder="Amount (₹)" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold" />
            <select value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs">
              <option value="CASH">Cash</option>
              <option value="UPI">UPI</option>
              <option value="CHEQUE">Cheque</option>
              <option value="MANUAL">Bank Transfer / NEFT</option>
            </select>
            {(payModal.fee_installments || []).filter((i) => i.status !== 'Paid').length > 0 && (
              <select value={payForm.installmentId} onChange={(e) => setPayForm({ ...payForm, installmentId: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs">
                <option value="">General Payment (not linked to installment)</option>
                {payModal.fee_installments.filter((i) => i.status !== 'Paid').map((i) => <option key={i.id} value={i.id}>#{i.installment_no} {i.title} (₹{Number(i.amount) - Number(i.paid_amount)})</option>)}
              </select>
            )}
            <input placeholder="Remarks (optional)" value={payForm.remarks} onChange={(e) => setPayForm({ ...payForm, remarks: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
            <button type="submit" className="w-full py-2.5 bg-emerald-600 text-white rounded-xl text-xs font-bold cursor-pointer">Confirm Payment & Generate Receipt</button>
          </form>
        </div>
      )}
    </div>
  );
}
