import React, { useState, useEffect, useCallback } from 'react';
import { CalendarCheck, Save, Loader2, Send } from 'lucide-react';
import { api } from '../../api/client';
import AbsentWhatsAppQueue from '../AbsentWhatsAppQueue';

export default function TeacherAttendanceTab({ notify }) {
  const [batches, setBatches] = useState([]);
  const [batchId, setBatchId] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [reason, setReason] = useState('');
  const [students, setStudents] = useState([]);
  const [attMap, setAttMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [waQueue, setWaQueue] = useState(null);

  const loadBatches = useCallback(async () => {
    try {
      const res = await api.get('/api/academics/batches');
      if (res.success) {
        const list = res.data || [];
        setBatches(list);
        if (list.length > 0 && !batchId) setBatchId(list[0].id);
      }
    } catch {
      // handled gracefully
    }
  }, [batchId]);

  const loadRosterAndAttendance = useCallback(async () => {
    setLoading(true);
    try {
      const params = batchId ? `?batch_id=${batchId}&status=active&limit=200` : '?status=active&limit=200';
      const [sRes, aRes] = await Promise.all([
        api.get(`/api/students${params}`),
        api.get(`/api/attendance?date=${date}${batchId ? `&batch_id=${batchId}` : ''}`),
      ]);
      if (sRes.success) setStudents(sRes.data || []);
      const map = {};
      (aRes.data || []).forEach((r) => {
        map[r.student_id] = { status: r.status, remarks: r.remarks || '' };
      });
      setAttMap(map);
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setLoading(false);
    }
  }, [batchId, date, notify]);

  useEffect(() => { loadBatches(); }, [loadBatches]);
  useEffect(() => { loadRosterAndAttendance(); }, [loadRosterAndAttendance]);

  const save = async () => {
    if (students.length === 0) return;
    setSaving(true);
    try {
      const attendanceList = students.map((s) => ({
        studentId: s.id,
        status: attMap[s.id]?.status || 'Present',
        remarks: attMap[s.id]?.remarks || '',
      }));
      const res = await api.post('/api/attendance', {
        date,
        batchId: batchId || null,
        reason: reason.trim() || 'Marked by faculty',
        attendanceList,
      });
      if (res.success) {
        notify?.('success', res.message);
        setReason('');
        const absents = students.filter((s) => (attMap[s.id]?.status || 'Present') === 'Absent');
        setWaQueue({ date, absentStudents: absents });
      }
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setSaving(false);
    }
  };

  const counts = students.reduce(
    (acc, s) => {
      const st = attMap[s.id]?.status || 'Present';
      acc[st] = (acc[st] || 0) + 1;
      return acc;
    },
    { Present: 0, Absent: 0, Leave: 0 }
  );

  return (
    <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-5">
      <div>
        <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/70 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800/60">
          Batch Attendance
        </span>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-2">Mark & Edit Student Attendance</h2>
        <p className="text-xs text-slate-500">Scoped to your assigned batches. Edits are automatically logged to attendance history.</p>
      </div>

      <div className="flex flex-wrap items-center gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
        <select value={batchId} onChange={(e) => setBatchId(e.target.value)} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-semibold">
          {batches.length === 0 && <option value="">No assigned batches</option>}
          {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-bold" />
        <input placeholder="Edit reason (optional)" value={reason} onChange={(e) => setReason(e.target.value)} className="flex-1 min-w-[160px] px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
        <button onClick={save} disabled={saving || students.length === 0} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer">
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} Save Attendance
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-4 text-xs font-bold">
          <span className="text-emerald-600">Present: {counts.Present}</span>
          <span className="text-rose-600">Absent: {counts.Absent}</span>
          <span className="text-blue-600">Leave: {counts.Leave}</span>
        </div>
        {counts.Absent > 0 && (
          <button
            type="button"
            onClick={() => setWaQueue({ date, absentStudents: students.filter((s) => (attMap[s.id]?.status || 'Present') === 'Absent') })}
            className="px-3.5 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" /> WhatsApp Alert Queue ({counts.Absent})
          </button>
        )}
      </div>

      {waQueue && (
        <AbsentWhatsAppQueue
          absentStudents={waQueue.absentStudents}
          date={waQueue.date}
          onClose={() => setWaQueue(null)}
        />
      )}

      {loading ? (
        <div className="py-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-emerald-600" /></div>
      ) : students.length === 0 ? (
        <div className="py-10 text-center text-sm text-slate-400">
          <CalendarCheck className="w-8 h-8 mx-auto mb-2 opacity-40" />
          No students assigned to this batch yet.
        </div>
      ) : (
        <div className="space-y-2.5">
          {students.map((s) => {
            const cur = attMap[s.id] || { status: 'Present', remarks: '' };
            return (
              <div key={s.id} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-sm text-slate-900 dark:text-white">{s.users?.name}</p>
                  <p className="text-[11px] text-slate-400 font-mono">{s.student_code || s.users?.username} • {s.class_grade}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input placeholder="Remark" value={cur.remarks} onChange={(e) => setAttMap((p) => ({ ...p, [s.id]: { ...cur, remarks: e.target.value } }))} className="px-2.5 py-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg text-xs w-32" />
                  {['Present', 'Absent', 'Leave'].map((st) => (
                    <button key={st} onClick={() => setAttMap((p) => ({ ...p, [s.id]: { ...cur, status: st } }))} className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${cur.status === st ? (st === 'Present' ? 'bg-emerald-600 text-white' : st === 'Absent' ? 'bg-rose-600 text-white' : 'bg-blue-600 text-white') : 'bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600'}`}>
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
  );
}
