import React, { useState, useEffect, useCallback } from 'react';
import {
  Users, MessageSquare, DollarSign, AlertCircle, FileText, FileSpreadsheet,
  ClipboardList, ShieldAlert, Loader2, Clock
} from 'lucide-react';
import { api } from '../../api/client';
import { exportTableToPDF, exportToExcel } from '../../utils/exportUtils';

export default function ReceptionOverviewTab({ onNavigate, notify }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/api/reception/overview');
      if (res.success) setData(res.data);
    } catch (err) {
      notify?.('error', err.message || 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => { load(); }, [load]);

  const runReport = async (type, format) => {
    setExporting(`${type}-${format}`);
    try {
      if (type === 'admissions') {
        const res = await api.get('/api/students?status=all&limit=200');
        const list = res.data || [];
        if (format === 'excel') {
          exportToExcel('admissions-report.xlsx', 'Admissions', list.map((s) => ({
            StudentID: s.student_code, Name: s.users?.name, Class: s.class_grade,
            Course: s.courses?.name || '-', Batch: s.batches?.name || '-',
            AdmissionDate: s.admission_date ? new Date(s.admission_date).toLocaleDateString() : '-',
            Mobile: s.mobile_no, Parent: s.parent_name, Status: s.is_archived ? 'Archived' : 'Active',
          })));
        } else {
          exportTableToPDF('admissions-report.pdf', 'Admissions Report', `Total: ${list.length}`,
            ['ID', 'Name', 'Class', 'Batch', 'Admitted', 'Mobile', 'Status'],
            list.map((s) => [s.student_code || '-', s.users?.name || '-', s.class_grade, s.batches?.name || '-', s.admission_date ? new Date(s.admission_date).toLocaleDateString() : '-', s.mobile_no, s.is_archived ? 'Archived' : 'Active'])
          );
        }
      } else if (type === 'fees') {
        const res = await api.get('/api/fees');
        const list = res.data || [];
        if (format === 'excel') {
          exportToExcel('reception-fees-report.xlsx', 'Fees', list.map((f) => ({
            Student: f.students?.users?.name, Class: f.students?.class_grade, Gross: f.total_amount,
            Scholarship: f.scholarship_amount || 0, Paid: f.paid_amount, Balance: f.balance_due, DueDate: f.due_date, Status: f.status,
          })));
        } else {
          exportTableToPDF('reception-fees-report.pdf', 'Fee Collection Report', `Ledgers: ${list.length}`,
            ['Student', 'Class', 'Gross', 'Paid', 'Balance', 'Due Date', 'Status'],
            list.map((f) => [f.students?.users?.name || '-', f.students?.class_grade || '-', String(f.total_amount), String(f.paid_amount), String(f.balance_due), f.due_date, f.status])
          );
        }
      } else if (type === 'enquiries') {
        const res = await api.get('/api/consultations');
        const list = res.data || [];
        if (format === 'excel') {
          exportToExcel('enquiries-report.xlsx', 'Enquiries', list.map((c) => ({
            Student: c.student_name, Parent: c.parent_name, Phone: c.contact_number,
            Stream: c.stream, Status: c.status, FollowUpDate: c.follow_up_date || '-', Notes: c.follow_up_notes || '-',
          })));
        } else {
          exportTableToPDF('enquiries-report.pdf', 'Enquiries & Follow-Up Report', `Total Enquiries: ${list.length}`,
            ['Student', 'Parent', 'Phone', 'Stream', 'Status', 'Follow-Up'],
            list.map((c) => [c.student_name, c.parent_name, c.contact_number, c.stream, c.status, c.follow_up_date || '-'])
          );
        }
      }
      notify?.('success', `Exported ${type} report (${format.toUpperCase()}).`);
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setExporting('');
    }
  };

  if (loading) return <div className="p-10 bg-white dark:bg-slate-900 rounded-3xl flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-emerald-600" /></div>;

  const d = data || {};
  return (
    <div className="space-y-6">
      <div className="bg-gradient-to-r from-emerald-600 to-emerald-800 text-white rounded-3xl p-8 shadow-sm">
        <span className="bg-emerald-500/40 border border-emerald-400/40 text-emerald-100 text-xs font-bold px-3 py-1 rounded-full uppercase tracking-wider inline-block mb-3">
          Front Office Control
        </span>
        <h1 className="text-2xl sm:text-3xl font-black">Reception Overview</h1>
        <p className="text-emerald-100 text-sm mt-2 max-w-xl">Live summary of admissions, enquiries, follow-ups, daily collections, pending dues, visitors, and complaints.</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Active Admissions', val: d.activeAdmissions || 0, sub: `${d.admissionsThisMonth || 0} this month`, icon: Users, tab: 'students' },
          { label: 'Pending Enquiries', val: d.pendingEnquiries || 0, sub: `${d.followUpsToday || 0} follow-ups today`, icon: MessageSquare, tab: 'consultation' },
          { label: "Today's Collection", val: `₹${Number(d.todayCollections || 0).toLocaleString()}`, sub: `Month: ₹${Number(d.monthCollections || 0).toLocaleString()}`, icon: DollarSign, tab: 'fees' },
          { label: 'Pending Fees', val: `₹${Number(d.totalPending || 0).toLocaleString()}`, sub: `${d.overdueCount || 0} overdue ledger(s)`, icon: AlertCircle, tab: 'fees' },
          { label: 'Total Collected', val: `₹${Number(d.totalCollected || 0).toLocaleString()}`, sub: 'Cumulative receipts', icon: DollarSign, tab: 'fees' },
          { label: 'Total Enquiries', val: d.totalEnquiries || 0, sub: 'All pipeline leads', icon: ClipboardList, tab: 'consultation' },
          { label: 'Active Visitors', val: d.activeVisitors || 0, sub: 'Currently checked in', icon: Clock, tab: 'desk' },
          { label: 'Open Complaints', val: d.openComplaints || 0, sub: 'Needs attention', icon: ShieldAlert, tab: 'desk' },
        ].map((k) => {
          const Icon = k.icon;
          return (
            <button key={k.label} onClick={() => onNavigate?.(k.tab)} className="text-left bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 hover:border-emerald-300 rounded-2xl p-5 shadow-sm transition cursor-pointer">
              <div className="flex justify-between items-center"><span className="text-[11px] font-bold uppercase text-slate-400">{k.label}</span><Icon className="w-4 h-4 text-emerald-600" /></div>
              <span className="text-2xl font-black text-slate-900 dark:text-white mt-2 block">{k.val}</span>
              <span className="text-[11px] text-slate-500 mt-1 block">{k.sub}</span>
            </button>
          );
        })}
      </div>

      <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-4">
        <h3 className="text-base font-bold text-slate-900 dark:text-white">Front-Office Reports (PDF & Excel)</h3>
        <div className="grid sm:grid-cols-3 gap-3">
          {[
            { key: 'admissions', label: 'Admissions Report' },
            { key: 'fees', label: 'Fee Collection Report' },
            { key: 'enquiries', label: 'Enquiries & Follow-Up Report' },
          ].map((r) => (
            <div key={r.key} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
              <p className="text-xs font-bold">{r.label}</p>
              <div className="flex gap-2">
                <button disabled={exporting === `${r.key}-pdf`} onClick={() => runReport(r.key, 'pdf')} className="flex-1 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"><FileText className="w-3.5 h-3.5" /> PDF</button>
                <button disabled={exporting === `${r.key}-excel`} onClick={() => runReport(r.key, 'excel')} className="flex-1 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"><FileSpreadsheet className="w-3.5 h-3.5" /> Excel</button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
