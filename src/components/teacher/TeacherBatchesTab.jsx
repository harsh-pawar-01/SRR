import React, { useState, useEffect, useCallback } from 'react';
import { Users, Search, Eye, MessageSquare, Send, Trash2, X, Loader2 } from 'lucide-react';
import { api } from '../../api/client';
import { StatusBadge } from '../ConfirmModal';

export default function TeacherBatchesTab({ activeSubject, notify }) {
  const [batches, setBatches] = useState([]);
  const [students, setStudents] = useState([]);
  const [remarks, setRemarks] = useState([]);
  const [batchFilter, setBatchFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [selectedStudent, setSelectedStudent] = useState(null);
  const [remarkStudentId, setRemarkStudentId] = useState('');
  const [remarkText, setRemarkText] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [bRes, sRes, rRes] = await Promise.allSettled([
        api.get('/api/academics/batches'),
        api.get('/api/students?status=active&limit=200'),
        api.get('/api/remarks'),
      ]);
      if (bRes.status === 'fulfilled' && bRes.value?.success) setBatches(bRes.value.data || []);
      if (sRes.status === 'fulfilled' && sRes.value?.success) {
        const list = sRes.value.data || [];
        setStudents(list);
        if (list.length > 0 && !remarkStudentId) setRemarkStudentId(list[0].id);
      }
      if (rRes.status === 'fulfilled' && rRes.value?.success) setRemarks(rRes.value.data || []);
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setLoading(false);
    }
  }, [notify, remarkStudentId]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const openProfile = async (s) => {
    try {
      const res = await api.get(`/api/students/${s.id}`);
      if (res.success) setSelectedStudent(res.data);
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const addRemark = async (e) => {
    e.preventDefault();
    if (!remarkStudentId || !remarkText.trim()) return;
    try {
      const res = await api.post('/api/remarks', {
        student_id: remarkStudentId,
        subject_name: activeSubject,
        remark: remarkText.trim(),
      });
      if (res.success) {
        setRemarks((prev) => [res.data, ...prev]);
        setRemarkText('');
        notify?.('success', 'Remark published to student.');
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const deleteRemark = async (id) => {
    try {
      await api.delete(`/api/remarks/${id}`);
      setRemarks((prev) => prev.filter((r) => r.id !== id));
      notify?.('success', 'Remark deleted.');
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const filtered = students.filter((s) => {
    if (batchFilter !== 'All' && s.batch_id !== batchFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        s.users?.name?.toLowerCase().includes(q) ||
        s.student_code?.toLowerCase().includes(q) ||
        s.college_name?.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const calcStats = (s) => {
    const att = s.attendance || [];
    const present = att.filter((a) => a.status === 'Present').length;
    const attPct = att.length > 0 ? Math.round((present / att.length) * 100) : null;
    const marks = (s.marks || []).filter((m) => !activeSubject || m.subject === activeSubject);
    const avgPct = marks.length > 0
      ? Math.round(marks.reduce((sum, m) => sum + (Number(m.total_marks) > 0 ? (Number(m.marks_obtained) / Number(m.total_marks)) * 100 : 0), 0) / marks.length)
      : null;
    return { attPct, avgPct, attCount: att.length, marksCount: marks.length };
  };

  return (
    <div className="space-y-6">
      {/* Assigned Batches Cards */}
      <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/70 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800/60">
            Assigned Batches ({batches.length})
          </span>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white mt-2">My Batches & Enrolled Students</h2>
        </div>

        {loading ? (
          <div className="py-8 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-emerald-600" /></div>
        ) : batches.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-200 dark:border-slate-700">
            No batches are currently assigned to your account. Ask Admin to assign you to a batch.
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {batches.map((b) => (
              <button
                key={b.id}
                onClick={() => setBatchFilter(batchFilter === b.id ? 'All' : b.id)}
                className={`text-left p-4 rounded-2xl border transition cursor-pointer ${
                  batchFilter === b.id
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-400'
                    : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 hover:border-emerald-300'
                }`}
              >
                <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300">{b.code}</span>
                <h4 className="font-bold text-slate-900 dark:text-white text-sm mt-1.5">{b.name}</h4>
                <p className="text-xs text-slate-500">{b.courses?.name}</p>
                <p className="text-[11px] text-slate-400 mt-1">{b.timings || 'TBD'} • {b.classroom || 'Room TBD'} • <strong>{b.enrolled_count || 0}</strong> students</p>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Students Table */}
      <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-600" /> Students ({filtered.length})
          </h3>
          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
              <input placeholder="Search student..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8 pr-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
            </div>
            {batchFilter !== 'All' && (
              <button onClick={() => setBatchFilter('All')} className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-bold cursor-pointer">Show All Batches</button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-400 uppercase font-bold">
                <th className="py-2.5 px-2">Student</th>
                <th className="py-2.5 px-2">Batch</th>
                <th className="py-2.5 px-2">Attendance</th>
                <th className="py-2.5 px-2">{activeSubject} Avg</th>
                <th className="py-2.5 px-2 text-right">Profile</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr><td colSpan={5} className="py-8 text-center text-slate-400">No students found in your assigned batches.</td></tr>
              ) : filtered.map((s) => {
                const st = calcStats(s);
                return (
                  <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-2">
                      <p className="font-bold text-slate-900 dark:text-white">{s.users?.name}</p>
                      <p className="text-[11px] text-slate-400 font-mono">{s.student_code || s.users?.username} • {s.class_grade}</p>
                    </td>
                    <td className="py-3 px-2 text-slate-600 dark:text-slate-300">{s.batches?.name || '-'}</td>
                    <td className="py-3 px-2 font-bold text-emerald-600">{st.attPct !== null ? `${st.attPct}% (${st.attCount})` : '—'}</td>
                    <td className="py-3 px-2 font-bold text-blue-600">{st.avgPct !== null ? `${st.avgPct}% (${st.marksCount})` : '—'}</td>
                    <td className="py-3 px-2 text-right">
                      <button onClick={() => openProfile(s)} className="px-3 py-1.5 bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer">
                        <Eye className="w-3.5 h-3.5" /> View
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* DB-Backed Performance Remarks */}
      <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-4">
        <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-emerald-600" /> Student Performance Remarks ({activeSubject})
        </h3>
        <form onSubmit={addRemark} className="space-y-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
          <select value={remarkStudentId} onChange={(e) => setRemarkStudentId(e.target.value)} className="w-full px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-semibold">
            <option value="">Select Student</option>
            {students.map((s) => <option key={s.id} value={s.id}>{s.users?.name} ({s.student_code || s.class_grade})</option>)}
          </select>
          <textarea rows={2} required placeholder="Write feedback or improvement note..." value={remarkText} onChange={(e) => setRemarkText(e.target.value)} className="w-full px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
          <button type="submit" disabled={!remarkStudentId} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <Send className="w-3.5 h-3.5" /> Publish Remark
          </button>
        </form>
        <div className="space-y-2">
          {remarks.length === 0 ? <p className="text-xs text-slate-400">No remarks published yet.</p> : remarks.map((r) => (
            <div key={r.id} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex justify-between gap-3 text-xs">
              <div>
                <p className="font-bold text-slate-900 dark:text-white">{r.students?.users?.name} <span className="text-emerald-600 font-normal">({r.subject_name})</span></p>
                <p className="text-slate-600 dark:text-slate-300 mt-0.5">{r.remark}</p>
                <span className="text-[10px] text-slate-400">{new Date(r.created_at).toLocaleString()}</span>
              </div>
              <button onClick={() => deleteRemark(r.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer self-start"><Trash2 className="w-3.5 h-3.5" /></button>
            </div>
          ))}
        </div>
      </div>

      {/* Student Profile Modal */}
      {selectedStudent && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-2xl w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto border border-emerald-100 dark:border-slate-700">
            <div className="flex justify-between items-start">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">{selectedStudent.users?.name}</h3>
                <p className="text-xs text-slate-500">{selectedStudent.student_code} • {selectedStudent.class_grade} • {selectedStudent.batches?.name || 'No batch'}</p>
              </div>
              <button onClick={() => setSelectedStudent(null)} className="text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs p-4 rounded-2xl bg-slate-50 dark:bg-slate-800">
              <div><span className="text-slate-400 block">Mobile</span><strong>{selectedStudent.mobile_no}</strong></div>
              <div><span className="text-slate-400 block">Parent</span><strong>{selectedStudent.parent_name} ({selectedStudent.parent_mobile_no})</strong></div>
              <div><span className="text-slate-400 block">College</span><strong>{selectedStudent.college_name}</strong></div>
              <div><span className="text-slate-400 block">Attendance Records</span><strong>{(selectedStudent.attendance || []).length}</strong></div>
            </div>
            <div>
              <h4 className="text-xs font-bold uppercase text-slate-500 mb-2">Recent Test Scores</h4>
              {(selectedStudent.marks || []).length === 0 ? <p className="text-xs text-slate-400">No scores recorded.</p> : (
                <div className="space-y-1.5">
                  {selectedStudent.marks.slice(0, 8).map((m) => (
                    <div key={m.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 flex justify-between text-xs">
                      <span><strong>{m.test_name}</strong> ({m.subject})</span>
                      <span className="font-bold text-emerald-600">{m.marks_obtained}/{m.total_marks} <StatusBadge status={m.grade || 'N/A'} /></span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
