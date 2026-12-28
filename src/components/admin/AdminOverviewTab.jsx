import React, { useEffect, useState } from 'react';
import {
  Users, GraduationCap, BookOpen, CreditCard, CalendarCheck,
  Award, FileSpreadsheet, FileText, Loader2, AlertCircle, TrendingUp
} from 'lucide-react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip,
  PieChart, Pie, Cell, LineChart, Line, CartesianGrid, Legend
} from 'recharts';
import { api } from '../../api/client';
import { exportToExcel, exportTableToPDF } from '../../utils/exportUtils';

const PIE_COLORS = ['#059669', '#d97706', '#2563eb'];

export default function AdminOverviewTab({ user, onNavigate, notify }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState('');

  const loadAnalytics = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/api/admin/analytics');
      if (res.success) setData(res.data);
    } catch (err) {
      setError(err.message || 'Failed to load analytics (ensure migration 003 is applied).');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalytics();
  }, []);

  const handleExport = async (type, format) => {
    setExporting(`${type}-${format}`);
    try {
      if (type === 'students') {
        const res = await api.get('/api/students?status=all&limit=200');
        const list = res.data || [];
        if (format === 'excel') {
          exportToExcel(
            'srr-students-report.xlsx',
            'Students',
            list.map((s) => ({
              ID: s.student_code || '-',
              Name: s.users?.name || '-',
              Username: s.users?.username || '-',
              Class: s.class_grade,
              Course: s.courses?.name || '-',
              Batch: s.batches?.name || '-',
              Mobile: s.mobile_no,
              Parent: s.parent_name,
              ParentMobile: s.parent_mobile_no,
              College: s.college_name,
              Status: s.is_archived ? 'Archived' : 'Active',
            }))
          );
        } else {
          exportTableToPDF(
            'srr-students-report.pdf',
            'Student Directory Report',
            `Total Records: ${list.length}`,
            ['ID', 'Name', 'Class', 'Batch', 'Mobile', 'Parent', 'Status'],
            list.map((s) => [
              s.student_code || '-',
              s.users?.name || '-',
              s.class_grade,
              s.batches?.name || '-',
              s.mobile_no,
              s.parent_name,
              s.is_archived ? 'Archived' : 'Active',
            ])
          );
        }
      } else if (type === 'fees') {
        const res = await api.get('/api/fees');
        const list = res.data || [];
        if (format === 'excel') {
          exportToExcel(
            'srr-fees-report.xlsx',
            'Fees',
            list.map((f) => ({
              Student: f.students?.users?.name || '-',
              ID: f.students?.student_code || '-',
              Class: f.students?.class_grade || '-',
              GrossFee: Number(f.total_amount || 0),
              Scholarship: Number(f.scholarship_amount || 0),
              LateFee: Number(f.late_fee_amount || 0),
              NetPayable: Number(f.net_payable || 0),
              Paid: Number(f.paid_amount || 0),
              Balance: Number(f.balance_due || 0),
              DueDate: f.due_date,
              Status: f.status,
            }))
          );
        } else {
          exportTableToPDF(
            'srr-fees-report.pdf',
            'Financial Fee Ledger Report',
            `Total Ledgers: ${list.length}`,
            ['Student', 'Class', 'Gross', 'Scholarship', 'Late Fee', 'Paid', 'Balance', 'Status'],
            list.map((f) => [
              f.students?.users?.name || '-',
              f.students?.class_grade || '-',
              String(f.total_amount || 0),
              String(f.scholarship_amount || 0),
              String(f.late_fee_amount || 0),
              String(f.paid_amount || 0),
              String(f.balance_due || 0),
              f.status,
            ])
          );
        }
      } else if (type === 'attendance') {
        const res = await api.get('/api/attendance/reports?entity_type=student');
        const list = res.data?.summary || [];
        if (format === 'excel') {
          exportToExcel('srr-attendance-report.xlsx', 'Attendance', list);
        } else {
          exportTableToPDF(
            'srr-attendance-report.pdf',
            'Student Attendance Summary',
            `Students Covered: ${list.length}`,
            ['Student', 'Code / Class', 'Present', 'Absent', 'Leave', 'Total', 'Attendance %'],
            list.map((r) => [r.name, r.meta, String(r.present), String(r.absent), String(r.leave), String(r.total), `${r.percentage}%`])
          );
        }
      } else if (type === 'logs') {
        const res = await api.get('/api/admin/activity-logs?limit=300');
        const list = res.data || [];
        if (format === 'excel') {
          exportToExcel(
            'srr-activity-logs.xlsx',
            'ActivityLogs',
            list.map((l) => ({
              Time: new Date(l.created_at).toLocaleString(),
              Actor: l.actor_name,
              Role: l.actor_role,
              Action: l.action,
              Entity: l.entity_type,
              Details: JSON.stringify(l.details || {}),
            }))
          );
        } else {
          exportTableToPDF(
            'srr-activity-logs.pdf',
            'Admin Activity Audit Logs',
            `Events: ${list.length}`,
            ['Time', 'Actor', 'Role', 'Action', 'Entity'],
            list.map((l) => [new Date(l.created_at).toLocaleString(), l.actor_name, l.actor_role, l.action, l.entity_type])
          );
        }
      }
      notify?.('success', `Exported ${type} report as ${format.toUpperCase()}.`);
    } catch (err) {
      notify?.('error', err.message || 'Export failed');
    } finally {
      setExporting('');
    }
  };

  if (loading) {
    return (
      <div className="p-12 bg-white dark:bg-slate-900 rounded-3xl border border-emerald-100 dark:border-slate-800 flex items-center justify-center gap-3">
        <Loader2 className="w-6 h-6 text-emerald-600 animate-spin" />
        <span className="text-sm font-semibold text-slate-500">Loading live academy analytics...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-2xl flex items-center justify-between text-sm text-rose-700 dark:text-rose-300">
        <div className="flex items-center gap-2">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{error}</span>
        </div>
        <button onClick={loadAnalytics} className="px-3 py-1.5 bg-rose-600 text-white rounded-xl text-xs font-bold cursor-pointer">
          Retry
        </button>
      </div>
    );
  }

  const k = data?.kpis || {};
  const c = data?.charts || {};
  const collectionPct = k.netExpected > 0 ? Math.round((k.collectedFee / k.netExpected) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="bg-gradient-to-r from-emerald-600 to-emerald-800 text-white rounded-3xl p-8 shadow-sm">
        <span className="bg-emerald-500/40 border border-emerald-400/40 text-emerald-100 text-xs font-bold px-3 py-1 rounded-full uppercase tracking-wider inline-block mb-3">
          Academy Directorate
        </span>
        <h1 className="text-2xl sm:text-3xl font-black">Welcome, {user?.name || 'Administrator'}!</h1>
        <p className="text-emerald-100 text-sm mt-2 max-w-2xl">
          Live analytics powered directly by your Supabase database. Monitor enrollments, attendance trends, fees, exams, and export PDF/Excel reports.
        </p>
      </div>

      {/* KPI Row 1 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Active Students', value: k.activeStudents || 0, sub: `${k.archivedStudents || 0} archived`, icon: GraduationCap, tab: 'students', color: 'emerald' },
          { label: 'Courses & Batches', value: `${k.activeCourses || 0} / ${k.activeBatches || 0}`, sub: `${k.teachers || 0} teachers • ${k.receptionists || 0} reception`, icon: BookOpen, tab: 'academics', color: 'blue' },
          { label: 'Pending Approvals', value: (k.pendingLeaves || 0) + (k.examsAwaitingApproval || 0), sub: `${k.pendingLeaves || 0} leaves • ${k.examsAwaitingApproval || 0} exams`, icon: Award, tab: 'exams', color: 'amber' },
          { label: 'Pending Enquiries', value: k.pendingEnquiries || 0, sub: `${k.examsScheduled || 0} exams scheduled`, icon: CalendarCheck, tab: 'accounts', color: 'purple' },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.label}
              onClick={() => onNavigate?.(item.tab)}
              className="text-left bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-600 rounded-2xl p-5 shadow-sm transition cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{item.label}</span>
                <Icon className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              </div>
              <span className="text-2xl font-black text-slate-900 dark:text-white mt-2 block">{item.value}</span>
              <span className="text-[11px] text-slate-400 font-medium mt-1 block">{item.sub}</span>
            </button>
          );
        })}
      </div>

      {/* Financial KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Gross Expected</span>
          <span className="text-2xl font-black text-slate-900 dark:text-white mt-2 block">₹{(k.grossFee || 0).toLocaleString()}</span>
          <span className="text-[11px] text-slate-400 mt-1 block">Late Fees: ₹{(k.lateFees || 0).toLocaleString()}</span>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-blue-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
          <span className="text-[11px] font-bold text-blue-700 dark:text-blue-400 uppercase tracking-wider">Scholarships</span>
          <span className="text-2xl font-black text-blue-600 dark:text-blue-400 mt-2 block">₹{(k.scholarships || 0).toLocaleString()}</span>
          <span className="text-[11px] text-slate-400 mt-1 block">Net Payable: ₹{(k.netExpected || 0).toLocaleString()}</span>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
          <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">Collected Fees</span>
          <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-2 block">₹{(k.collectedFee || 0).toLocaleString()}</span>
          <span className="text-[11px] text-emerald-600 font-bold mt-1 block">{collectionPct}% of net payable</span>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-amber-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
          <span className="text-[11px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider">Pending Balance</span>
          <span className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-2 block">₹{(k.pendingFee || 0).toLocaleString()}</span>
          <span className="text-[11px] text-slate-400 mt-1 block">Across active ledgers</span>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-4">
            <TrendingUp className="w-4 h-4 text-emerald-600" /> Monthly Fee Collections
          </h3>
          {(c.monthlyCollections || []).length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">No payment transactions recorded yet.</div>
          ) : (
            <ResponsiveContainer width="100%" height={230}>
              <BarChart data={c.monthlyCollections}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.15} />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="amount" fill="#059669" radius={[6, 6, 0, 0]} name="Collected (₹)" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-4">
            <CreditCard className="w-4 h-4 text-emerald-600" /> Fee Status Breakdown
          </h3>
          {((k.collectedFee || 0) + (k.pendingFee || 0) + (k.scholarships || 0)) === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">No fee ledgers recorded yet.</div>
          ) : (
            <ResponsiveContainer width="100%" height={230}>
              <PieChart>
                <Pie data={c.feeSplit || []} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={78} label>
                  {(c.feeSplit || []).map((_, idx) => (
                    <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-4">
            <Users className="w-4 h-4 text-emerald-600" /> Enrollment by Course
          </h3>
          {(c.enrollmentByCourse || []).length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">No students enrolled yet.</div>
          ) : (
            <ResponsiveContainer width="100%" height={230}>
              <BarChart data={c.enrollmentByCourse}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.15} />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#2563eb" radius={[6, 6, 0, 0]} name="Students" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-4">
            <CalendarCheck className="w-4 h-4 text-emerald-600" /> Attendance Trend (Recent Days)
          </h3>
          {(c.attendanceTrend || []).length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">No attendance marked yet.</div>
          ) : (
            <ResponsiveContainer width="100%" height={230}>
              <LineChart data={c.attendanceTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.15} />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="Present" stroke="#059669" strokeWidth={2} />
                <Line type="monotone" dataKey="Absent" stroke="#e11d48" strokeWidth={2} />
                <Line type="monotone" dataKey="Leave" stroke="#2563eb" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Reports & Export Center */}
      <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-4">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Reports & Export Center (PDF & Excel)</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">Download live reports generated directly from your academy database.</p>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { key: 'students', label: 'Students Directory' },
            { key: 'fees', label: 'Fee Ledger Report' },
            { key: 'attendance', label: 'Attendance Summary' },
            { key: 'logs', label: 'Activity Audit Logs' },
          ].map((r) => (
            <div key={r.key} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-100 block">{r.label}</span>
              <div className="flex gap-2">
                <button
                  disabled={exporting === `${r.key}-pdf`}
                  onClick={() => handleExport(r.key, 'pdf')}
                  className="flex-1 py-1.5 px-2 bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold rounded-lg flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <FileText className="w-3.5 h-3.5" /> PDF
                </button>
                <button
                  disabled={exporting === `${r.key}-excel`}
                  onClick={() => handleExport(r.key, 'excel')}
                  className="flex-1 py-1.5 px-2 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold rounded-lg flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
