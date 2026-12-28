import React, { useState, useEffect, useCallback } from 'react';
import { DollarSign, Receipt, Bell, Send, Loader2, X, CreditCard } from 'lucide-react';
import { api } from '../../api/client';
import { StatusBadge } from '../ConfirmModal';
import { exportReceiptPDF } from '../../utils/exportUtils';

export default function ReceptionFeesTab({ notify }) {
  const [fees, setFees] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [payModal, setPayModal] = useState(null);
  const [payForm, setPayForm] = useState({ amount: '', method: 'CASH', remarks: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/api/fees');
      if (res.success) setFees(res.data || []);
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => { load(); }, [load]);

  const recordPayment = async (e) => {
    e.preventDefault();
    if (!payModal) return;
    try {
      const res = await api.post(`/api/fees/${payModal.id}/pay`, {
        amount: Number(payForm.amount),
        method: payForm.method,
        remarks: payForm.remarks || undefined,
      });
      if (res.success) {
        notify?.('success', res.message);
        setPayModal(null);
        setPayForm({ amount: '', method: 'CASH', remarks: '' });
        load();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const downloadReceipt = async (paymentId) => {
    try {
      const res = await api.get(`/api/fees/receipts/${paymentId}`);
      if (res.success) exportReceiptPDF(res.data.payment, res.data.settings);
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const sendInAppReminder = async (feeId) => {
    try {
      const res = await api.post(`/api/reception/remind-fee/${feeId}`, {});
      if (res.success) notify?.('success', res.message);
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const openWhatsAppReminder = (fee) => {
    const phone = (fee.students?.parent_mobile_no || fee.students?.mobile_no || '').replace(/\D/g, '');
    const name = fee.students?.users?.name || 'Student';
    const bal = Number(fee.balance_due || 0);
    const msg = encodeURIComponent(
      `Namaskar,\nGentle reminder from SRR Academy: Pending fee balance for *${name}* is *₹${bal.toLocaleString()}* (Due: ${fee.due_date}). Kindly clear at the office or via the student portal.`
    );
    window.open(`https://wa.me/${phone}?text=${msg}`, '_blank', 'noopener,noreferrer');
  };

  const filtered = fees.filter((f) => {
    if (statusFilter !== 'All' && f.status !== statusFilter) return false;
    if (search.trim()) {
      const s = search.toLowerCase();
      return f.students?.users?.name?.toLowerCase().includes(s) || f.students?.student_code?.toLowerCase().includes(s);
    }
    return true;
  });

  return (
    <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-5">
      <div>
        <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 bg-emerald-50 dark:bg-emerald-950 px-3 py-1 rounded-full">Fee Desk</span>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-2">Collect Fees, Receipts & Reminders</h2>
      </div>

      <div className="flex flex-wrap gap-3">
        <input placeholder="Search student or ID..." value={search} onChange={(e) => setSearch(e.target.value)} className="flex-1 min-w-[200px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold">
          {['All', 'Pending', 'Partial', 'Paid'].map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>

      {loading ? <div className="py-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-emerald-600" /></div> :
        filtered.length === 0 ? <p className="text-sm text-slate-400 text-center py-8">No fee ledgers found.</p> : (
          <div className="space-y-3">
            {filtered.map((f) => (
              <div key={f.id} className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <strong className="text-sm text-slate-900 dark:text-white">{f.students?.users?.name}</strong>
                      <span className="font-mono text-[10px] text-emerald-600">{f.students?.student_code}</span>
                      <StatusBadge status={f.status} />
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      Net: ₹{Number(f.net_payable).toLocaleString()} • Paid: <strong className="text-emerald-600">₹{Number(f.paid_amount).toLocaleString()}</strong> • Due: <strong className="text-rose-600">₹{Number(f.balance_due).toLocaleString()}</strong> (by {f.due_date})
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {Number(f.balance_due) > 0 && (
                      <>
                        <button onClick={() => { setPayModal(f); setPayForm({ amount: f.balance_due, method: 'CASH', remarks: '' }); }} className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer">
                          <DollarSign className="w-3.5 h-3.5" /> Collect Fee
                        </button>
                        <button onClick={() => sendInAppReminder(f.id)} className="px-3 py-1.5 bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border border-blue-200 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer">
                          <Bell className="w-3.5 h-3.5" /> Remind
                        </button>
                        <button onClick={() => openWhatsAppReminder(f)} className="px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer">
                          <Send className="w-3.5 h-3.5" /> WhatsApp
                        </button>
                      </>
                    )}
                  </div>
                </div>
                {(f.fee_payments || []).length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                    {f.fee_payments.map((p) => (
                      <button key={p.id} onClick={() => downloadReceipt(p.id)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-700 border border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 cursor-pointer">
                        <Receipt className="w-3 h-3" /> {p.receipt_number || 'Receipt'} • ₹{Number(p.amount).toLocaleString()} ({p.method})
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

      {payModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={recordPayment} className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-3 border border-emerald-100 dark:border-slate-700">
            <div className="flex justify-between items-center"><h3 className="font-bold flex items-center gap-1.5"><CreditCard className="w-4 h-4 text-emerald-600" /> Collect Fee</h3><button type="button" onClick={() => setPayModal(null)} className="text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button></div>
            <p className="text-xs text-slate-500">{payModal.students?.users?.name} • Remaining: <strong>₹{Number(payModal.balance_due).toLocaleString()}</strong></p>
            <input required type="number" min="1" max={payModal.balance_due} placeholder="Amount (₹)" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold" />
            <select value={payForm.method} onChange={(e) => setPayForm({ ...payForm, method: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold">
              <option value="CASH">Cash</option>
              <option value="UPI">UPI / GPay / PhonePe</option>
              <option value="CHEQUE">Cheque</option>
              <option value="MANUAL">Online Transfer / NEFT</option>
            </select>
            <input placeholder="Ref / Remarks (optional)" value={payForm.remarks} onChange={(e) => setPayForm({ ...payForm, remarks: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
            <button type="submit" className="w-full py-2.5 bg-emerald-600 text-white rounded-xl text-xs font-bold cursor-pointer">Confirm Payment & Issue Receipt</button>
          </form>
        </div>
      )}
    </div>
  );
}
