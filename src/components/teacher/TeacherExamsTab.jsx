import React, { useState, useEffect, useCallback } from 'react';
import { Award, Plus, Send, Loader2, X, Save } from 'lucide-react';
import { api } from '../../api/client';
import { StatusBadge } from '../ConfirmModal';

export default function TeacherExamsTab({ activeSubject, notify }) {
  const [exams, setExams] = useState([]);
  const [batches, setBatches] = useState([]);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);

  const [form, setForm] = useState({
    name: '', term: 'Class Test', batch_id: '', exam_date: new Date().toISOString().split('T')[0],
    start_time: '09:00', end_time: '10:30', max_marks: 100, passing_marks: 35, instructions: '',
  });
  const [marksModal, setMarksModal] = useState(null);
  const [scores, setScores] = useState({});
  const [remarks, setRemarks] = useState({});

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [eRes, bRes, sRes] = await Promise.allSettled([
        api.get('/api/exams'),
        api.get('/api/academics/batches'),
        api.get('/api/students?status=active&limit=200'),
      ]);
      if (eRes.status === 'fulfilled' && eRes.value?.success) {
        setExams((eRes.value.data || []).filter((e) => !activeSubject || e.subject_name === activeSubject));
      }
      if (bRes.status === 'fulfilled' && bRes.value?.success) {
        const list = bRes.value.data || [];
        setBatches(list);
        if (list.length > 0 && !form.batch_id) setForm((f) => ({ ...f, batch_id: list[0].id }));
      }
      if (sRes.status === 'fulfilled' && sRes.value?.success) setStudents(sRes.value.data || []);
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setLoading(false);
    }
  }, [activeSubject, notify, form.batch_id]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const createTest = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/api/exams', {
        ...form,
        subject_name: activeSubject,
      });
      if (res.success) {
        notify?.('success', 'Test created for your batch.');
        setForm({ ...form, name: '', instructions: '' });
        loadAll();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const openMarks = (exam) => {
    const sIn = {};
    const rIn = {};
    (exam.marks || []).forEach((m) => {
      sIn[m.student_id] = m.marks_obtained;
      rIn[m.student_id] = m.remarks || '';
    });
    setScores(sIn);
    setRemarks(rIn);
    setMarksModal(exam);
  };

  const saveMarks = async () => {
    if (!marksModal) return;
    const entries = Object.keys(scores)
      .filter((sid) => scores[sid] !== '' && scores[sid] !== undefined)
      .map((sid) => ({
        studentId: sid,
        marksObtained: Number(scores[sid]),
        remarks: remarks[sid] || '',
      }));
    if (entries.length === 0) {
      notify?.('error', 'Enter marks for at least one student.');
      return;
    }
    try {
      const res = await api.post(`/api/exams/${marksModal.id}/marks`, { entries });
      if (res.success) {
        notify?.('success', res.message);
        setMarksModal(null);
        loadAll();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const submitForApproval = async (examId) => {
    try {
      const res = await api.patch(`/api/exams/${examId}/submit`, {});
      if (res.success) {
        notify?.('success', 'Results submitted for admin approval!');
        loadAll();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const eligibleStudents = marksModal
    ? students.filter((s) => !marksModal.batch_id || s.batch_id === marksModal.batch_id)
    : [];

  return (
    <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
      <div>
        <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/70 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800/60">
          Tests & Marks • {activeSubject}
        </span>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-2">Create Tests, Enter Marks & Submit for Approval</h2>
      </div>

      <form onSubmit={createTest} className="grid sm:grid-cols-3 lg:grid-cols-4 gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
        <input required placeholder="Test Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
        <select required value={form.batch_id} onChange={(e) => setForm({ ...form, batch_id: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs">
          <option value="">Select Assigned Batch *</option>
          {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <input required type="date" value={form.exam_date} onChange={(e) => setForm({ ...form, exam_date: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
        <div className="flex gap-2">
          <input type="number" min="1" placeholder="Max" value={form.max_marks} onChange={(e) => setForm({ ...form, max_marks: Number(e.target.value) })} className="w-1/2 px-2 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
          <input type="number" min="0" placeholder="Pass" value={form.passing_marks} onChange={(e) => setForm({ ...form, passing_marks: Number(e.target.value) })} className="w-1/2 px-2 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
        </div>
        <button type="submit" disabled={batches.length === 0} className="sm:col-span-3 lg:col-span-4 justify-self-end px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer">
          <Plus className="w-3.5 h-3.5" /> Create {activeSubject} Test
        </button>
      </form>

      {loading ? <div className="py-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-emerald-600" /></div> :
        exams.length === 0 ? <p className="text-sm text-slate-400 text-center py-8">No tests or exams assigned to your batches yet.</p> : (
          <div className="space-y-3">
            {exams.map((ex) => (
              <div key={ex.id} className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Award className="w-4 h-4 text-emerald-600" />
                    <h4 className="font-bold text-slate-900 dark:text-white text-sm">{ex.name}</h4>
                    <StatusBadge status={ex.status} />
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {ex.exam_date} • Batch: {ex.batches?.name || 'All'} • Max: {ex.max_marks} • Entries: {ex.entries_count} • Avg: {ex.average_marks ?? '-'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {ex.status !== 'Published' && (
                    <button onClick={() => openMarks(ex)} className="px-3 py-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-bold cursor-pointer">
                      Enter Marks & Remarks
                    </button>
                  )}
                  {(ex.status === 'Scheduled' || ex.status === 'Submitted') && ex.entries_count > 0 && (
                    <button onClick={() => submitForApproval(ex.id)} className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer">
                      <Send className="w-3.5 h-3.5" /> {ex.status === 'Submitted' ? 'Resubmit to Admin' : 'Submit for Approval'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

      {marksModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-2xl w-full p-6 shadow-2xl space-y-4 max-h-[88vh] overflow-y-auto border border-emerald-100 dark:border-slate-700">
            <div className="flex justify-between items-center">
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white">{marksModal.name} — Marks & Remarks</h3>
                <p className="text-xs text-slate-500">Max Marks: {marksModal.max_marks}</p>
              </div>
              <button onClick={() => setMarksModal(null)} className="text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <div className="space-y-2">
              {eligibleStudents.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-6">No students in this batch.</p>
              ) : eligibleStudents.map((s) => (
                <div key={s.id} className="grid grid-cols-12 gap-2 items-center p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs">
                  <div className="col-span-5 font-semibold">{s.users?.name} <span className="text-slate-400 block text-[10px]">{s.student_code}</span></div>
                  <input type="number" min="0" max={marksModal.max_marks} placeholder="Score" value={scores[s.id] ?? ''} onChange={(e) => setScores((p) => ({ ...p, [s.id]: e.target.value }))} className="col-span-3 px-2 py-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg" />
                  <input placeholder="Remark" value={remarks[s.id] ?? ''} onChange={(e) => setRemarks((p) => ({ ...p, [s.id]: e.target.value }))} className="col-span-4 px-2 py-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg" />
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setMarksModal(null)} className="px-4 py-2 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-bold cursor-pointer">Cancel</button>
              <button onClick={saveMarks} className="px-5 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"><Save className="w-3.5 h-3.5" /> Save Marks</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
