import React, { useState, useEffect, useCallback } from 'react';
import { DollarSign, FileText, AlertTriangle, Loader2 } from 'lucide-react';
import { api } from '../api/client';
import { StatusBadge } from './ConfirmModal';
import { exportSalarySlipPDF } from '../utils/exportUtils';

export default function StaffSalaryTab({ user, notify }) {
  const [payroll, setPayroll] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/api/staff/payroll');
      if (res.success) setPayroll(res.data || []);
    } catch (err) {
      notify?.('error', err.message || 'Failed to load salary history');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-5">
      <div>
        <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/70 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800/60">
          My Payroll History
        </span>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-2 flex items-center gap-2">
          <DollarSign className="w-5 h-5 text-emerald-600" /> Salary & Slips
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Shows your own salary records only. Credited entries record payments made outside the app by administration.
        </p>
      </div>

      {loading ? (
        <div className="py-10 flex justify-center">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
        </div>
      ) : payroll.length === 0 ? (
        <p className="text-sm text-slate-400 text-center py-8">No salary records generated for your account yet.</p>
      ) : (
        <div className="space-y-3">
          {payroll.map((p) => {
            const salaryUnset = Number(p.basic_salary || 0) <= 0;
            return (
              <div
                key={p.id}
                className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <strong className="text-sm text-slate-900 dark:text-white">{p.month_year}</strong>
                    <StatusBadge status={p.status} />
                    {salaryUnset && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">
                        <AlertTriangle className="w-3 h-3" /> Salary not set
                      </span>
                    )}
                  </div>
                  <p className="text-slate-500 dark:text-slate-400">
                    Basic: ₹{Number(p.basic_salary || 0).toLocaleString()} • Allowances: ₹{Number(p.allowances || 0).toLocaleString()} • Deductions: ₹{Number(p.deductions || 0).toLocaleString()}
                  </p>
                  {p.status === 'Credited' && (
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                      Paid on {p.paid_date || '-'}
                      {p.payment_method ? ` • Method: ${p.payment_method}` : ''}
                      {p.reference_id ? ` • Ref: ${p.reference_id}` : ''}
                      {' '}• External payment record
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right">
                    <span className="block text-[10px] uppercase font-bold text-slate-400">Net Salary</span>
                    <span className="text-base font-black text-emerald-700 dark:text-emerald-400">
                      ₹{Number(p.net_salary || 0).toLocaleString()}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => exportSalarySlipPDF(p, user)}
                    className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" /> PDF Slip
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
