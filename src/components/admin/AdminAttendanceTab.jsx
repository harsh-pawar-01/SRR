import React, { useState, useEffect, useCallback } from 'react';
import { CalendarCheck, Save, History, BarChart2, FileText, FileSpreadsheet, Loader2 } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts';
import { api } from '../../api/client';
import { StatusBadge } from '../ConfirmModal';
import { exportToExcel, exportTableToPDF } from '../../utils/exportUtils';

export default function AdminAttendanceTab({ notify }) {
  const [subTab, setSubTab] = useState('students');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [batchFilter, setBatchFilter] = useState('All');
  const [reason, setReason] = useState('');
  const [batches, setBatches] = useState([]);
  const [students, setStudents] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [studentMap, setStudentMap] = useState({});
  const [teacherMap, setTeacherMap] = useState({});
  const [history, setHistory] = useState([]);
  const [reportEntity, setReportEntity] = useState('student');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [reportData, setReportData] = useState({ summary: [], trend: [] });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadBase = useCallback(async () => {
    try {
      const [bRes, sRes, tRes] = await Promise.all([
        api.get('/api/academics/batches'),
        api.get('/api/students?status=active&limit=200'),
        api.get('/api/users?role=teacher&is_active=true'),
      ]);
      if (bRes.success) setBatches(bRes.data || []);
      if (sRes.success) setStudents(sRes.data || []);
      if (tRes.success) setTeachers(tRes.data || []);
    } catch {
      // handled gracefully
    }
  }, []);

  const loadDateAttendance = useCallback(async () => {
    setLoading(true);
    try {
      const [stAtt, tcAtt] = await Promise.all([
        api.get(`/api/attendance?date=${date}`),
        api.get(`/api/attendance/teachers?date=${date}`),
      ]);
      const sMap = {};
      (stAtt.data || []).forEach((r) => { sMap[r.student_id] = { status: r.status, remarks: r.remarks || '' }; });
      setStudentMap(sMap);
      const tMap = {};
      (tcAtt.data || []).forEach((r) => { tMap[r.teacher_id] = { status: r.status, remarks: r.remarks || '' }; });
      setTeacherMap(tMap);
    } catch (err) {
      notify?.('error', err.message || 'Failed to load attendance');
    } finally {
      setLoading(false);
    }
  }, [date, notify]);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/api/attendance/history?limit=150');
      if (res.success) setHistory(res.data || []);
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  const loadReports = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ entity_type: reportEntity });
      if (fromDate) params.set('from_date', fromDate);
      if (toDate) params.set('to_date', toDate);
      if (reportEntity === 'student' && batchFilter !== 'All') params.set('batch_id', batchFilter);
      const res = await api.get(`/api/attendance/reports?${params.toString()}`);
      if (res.success) setReportData(res.data || { summary: [], trend: [] });
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setLoading(false);
    }
  }, [reportEntity, fromDate, toDate, batchFilter, notify]);

  useEffect(() => { loadBase(); }, [loadBase]);
  useEffect(() => {
    if (subTab === 'students' || subTab === 'teachers') loadDateAttendance();
    else if (subTab === 'history') loadHistory();
    else if (subTab === 'reports') loadReports();
  }, [subTab, loadDateAttendance, loadHistory, loadReports]);

  const filteredStudents = students.filter((s) => batchFilter === 'All' || s.batch_id === batchFilter);

  const saveStudentAttendance = async () => {
    if (filteredStudents.length === 0) return;
    setSaving(true);
    try {
      const attendanceList = filteredStudents.map((s) => ({
        studentId: s.id,
        status: studentMap[s.id]?.status || 'Present',
        remarks: studentMap[s.id]?.remarks || '',
      }));
      const res = await api.post('/api/attendance', {
        date,
        batchId: batchFilter !== 'All' ? batchFilter : null,
        reason: reason.trim() || undefined,
        attendanceList,
      });
      if (res.success) {
        notify?.('success', res.message);
        setReason('');
      }
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setSaving(false);
    }
  };

  const saveTeacherAttendance = async () => {
    if (teachers.length === 0) return;
    setSaving(true);
    try {
      const attendanceList = teachers.map((t) => ({
        teacherId: t.id,
        status: teacherMap[t.id]?.status || 'Present',
        remarks: teacherMap[t.id]?.remarks || '',
      }));
      const res = await api.post('/api/attendance/teachers', {
        date,
        reason: reason.trim() || undefined,
        attendanceList,
      });
      if (res.success) {
        notify?.('success', res.message);
        setReason('');
      }
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setSaving(false);
    }
  };

  const exportReport = (format) => {
    const rows = reportData.summary || [];
    if (format === 'excel') {
      exportToExcel(`attendance-${reportEntity}.xlsx`, 'Attendance', rows);
    } else {
      exportTableToPDF(
        `attendance-${reportEntity}.pdf`,
        `${reportEntity === 'teacher' ? 'Teacher' : 'Student'} Attendance Report`,
        `Period: ${fromDate || 'All'} to ${toDate || 'Today'}`,
        ['Name', 'Details', 'Present', 'Absent', 'Leave', 'Total', '%'],
        rows.map((r) => [r.name, r.meta, String(r.present), String(r.absent), String(r.leave), String(r.total), `${r.percentage}%`])
      );
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
      <div>
        <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/70 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800/60">
          Attendance & Audit Trail
        </span>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-2">Student & Teacher Attendance</h2>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        {[
          { id: 'students', label: 'Mark Students', icon: CalendarCheck },
          { id: 'teachers', label: 'Mark Teachers', icon: CalendarCheck },
          { id: 'reports', label: 'Reports & Charts', icon: BarChart2 },
          { id: 'history', label: 'Edit History', icon: History },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button key={t.id} onClick={() => setSubTab(t.id)} className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${subTab === t.id ? 'bg-emerald-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {(subTab === 'students' || subTab === 'teachers') && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl">
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-bold" />
            {subTab === 'students' && (
              <select value={batchFilter} onChange={(e) => setBatchFilter(e.target.value)} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-semibold">
                <option value="All">All Batches</option>
                {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            )}
            <input placeholder="Edit reason (saved in history)" value={reason} onChange={(e) => setReason(e.target.value)} className="flex-1 min-w-[180px] px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            <button onClick={subTab === 'students' ? saveStudentAttendance : saveTeacherAttendance} disabled={saving} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} Save Attendance
            </button>
          </div>

          {loading ? (
            <div className="py-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-emerald-600" /></div>
          ) : subTab === 'students' ? (
            <div className="space-y-2">
              {filteredStudents.length === 0 ? <p className="text-sm text-slate-400 text-center py-8">No active students found.</p> :
                filteredStudents.map((s) => {
                  const cur = studentMap[s.id] || { status: 'Present', remarks: '' };
                  return (
                    <div key={s.id} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <p className="font-bold text-sm text-slate-900 dark:text-white">{s.users?.name} <span className="font-mono text-[11px] text-emerald-600">{s.student_code}</span></p>
                        <p className="text-[11px] text-slate-400">{s.class_grade} • {s.batches?.name || 'No batch'}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input placeholder="Remark" value={cur.remarks} onChange={(e) => setStudentMap((p) => ({ ...p, [s.id]: { ...cur, remarks: e.target.value } }))} className="px-2.5 py-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg text-xs w-32" />
                        {['Present', 'Absent', 'Leave'].map((st) => (
                          <button key={st} onClick={() => setStudentMap((p) => ({ ...p, [s.id]: { ...cur, status: st } }))} className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${cur.status === st ? (st === 'Present' ? 'bg-emerald-600 text-white' : st === 'Absent' ? 'bg-rose-600 text-white' : 'bg-blue-600 text-white') : 'bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600'}`}>
                            {st}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
            </div>
          ) : (
            <div className="space-y-2">
              {teachers.length === 0 ? <p className="text-sm text-slate-400 text-center py-8">No active teachers found.</p> :
                teachers.map((t) => {
                  const cur = teacherMap[t.id] || { status: 'Present', remarks: '' };
                  return (
                    <div key={t.id} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <p className="font-bold text-sm text-slate-900 dark:text-white">{t.name}</p>
                        <p className="text-[11px] text-slate-400">{t.subject} • {t.phone}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input placeholder="Remark" value={cur.remarks} onChange={(e) => setTeacherMap((p) => ({ ...p, [t.id]: { ...cur, remarks: e.target.value } }))} className="px-2.5 py-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg text-xs w-32" />
                        {['Present', 'Absent', 'Leave'].map((st) => (
                          <button key={st} onClick={() => setTeacherMap((p) => ({ ...p, [t.id]: { ...cur, status: st } }))} className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${cur.status === st ? (st === 'Present' ? 'bg-emerald-600 text-white' : st === 'Absent' ? 'bg-rose-600 text-white' : 'bg-blue-600 text-white') : 'bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600'}`}>
                            {st}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      )}

      {subTab === 'reports' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-3 p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl">
            <select value={reportEntity} onChange={(e) => setReportEntity(e.target.value)} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-bold">
              <option value="student">Students Report</option>
              <option value="teacher">Teachers Report</option>
            </select>
            <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            {reportEntity === 'student' && (
              <select value={batchFilter} onChange={(e) => setBatchFilter(e.target.value)} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs">
                <option value="All">All Batches</option>
                {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            )}
            <button onClick={() => exportReport('pdf')} className="px-3 py-2 bg-rose-600 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"><FileText className="w-3.5 h-3.5" /> PDF</button>
            <button onClick={() => exportReport('excel')} className="px-3 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"><FileSpreadsheet className="w-3.5 h-3.5" /> Excel</button>
          </div>

          {(reportData.trend || []).length > 0 && (
            <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700">
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={reportData.trend}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="present" fill="#059669" />
                  <Bar dataKey="absent" fill="#e11d48" />
                  <Bar dataKey="leave" fill="#2563eb" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-400 uppercase font-bold">
                  <th className="py-2.5 px-2">Name</th>
                  <th className="py-2.5 px-2">Info</th>
                  <th className="py-2.5 px-2">Present</th>
                  <th className="py-2.5 px-2">Absent</th>
                  <th className="py-2.5 px-2">Leave</th>
                  <th className="py-2.5 px-2">Total</th>
                  <th className="py-2.5 px-2">Attendance %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(reportData.summary || []).length === 0 ? (
                  <tr><td colSpan={7} className="py-8 text-center text-slate-400">No attendance records in this range.</td></tr>
                ) : reportData.summary.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 px-2 font-bold">{r.name}</td>
                    <td className="py-2.5 px-2 text-slate-500">{r.meta}</td>
                    <td className="py-2.5 px-2 text-emerald-600 font-bold">{r.present}</td>
                    <td className="py-2.5 px-2 text-rose-600 font-bold">{r.absent}</td>
                    <td className="py-2.5 px-2 text-blue-600 font-bold">{r.leave}</td>
                    <td className="py-2.5 px-2">{r.total}</td>
                    <td className="py-2.5 px-2 font-black">{r.percentage}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'history' && (
        <div className="space-y-2.5">
          {history.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-10">No attendance edits recorded yet.</p>
          ) : history.map((h) => (
            <div key={h.id} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div>
                <p className="font-bold text-slate-900 dark:text-white">
                  {h.entity_type === 'student' ? (h.students?.users?.name || 'Student') : (h.users?.name || 'Teacher')}
                  <span className="ml-2 text-[10px] uppercase text-slate-400">{h.entity_type} • {h.attendance_date}</span>
                </p>
                <p className="text-slate-500">Changed by <strong>{h.changed_by_name}</strong> — {h.reason || 'Updated'}</p>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={h.old_status || 'New'} />
                <span>→</span>
                <StatusBadge status={h.new_status} />
                <span className="text-[10px] text-slate-400">{new Date(h.changed_at).toLocaleString()}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
