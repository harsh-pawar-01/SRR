import React, { useState, useEffect, useCallback } from 'react';
import { ClipboardList, Plus, Trash2, Eye, Download, X, Loader2, Save } from 'lucide-react';
import { api } from '../../api/client';
import { StatusBadge } from '../ConfirmModal';

export default function TeacherHomeworkTab({ activeSubject, notify }) {
  const [assignments, setAssignments] = useState([]);
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [file, setFile] = useState(null);
  const [form, setForm] = useState({
    title: '', description: '', batch_id: '', class_grade: '11th', due_date: '', max_marks: 20,
  });

  const [subsModal, setSubsModal] = useState(null);
  const [submissions, setSubmissions] = useState([]);
  const [gradeInputs, setGradeInputs] = useState({});

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [aRes, bRes] = await Promise.allSettled([
        api.get('/api/assignments'),
        api.get('/api/academics/batches'),
      ]);
      if (aRes.status === 'fulfilled' && aRes.value?.success) setAssignments(aRes.value.data || []);
      if (bRes.status === 'fulfilled' && bRes.value?.success) {
        const list = bRes.value.data || [];
        setBatches(list);
        if (list.length > 0 && !form.batch_id) setForm((f) => ({ ...f, batch_id: list[0].id }));
      }
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setLoading(false);
    }
  }, [notify, form.batch_id]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const createHomework = async (e) => {
    e.preventDefault();
    try {
      const fd = new FormData();
      fd.append('title', form.title);
      fd.append('description', form.description);
      fd.append('subject_name', activeSubject);
      fd.append('batch_id', form.batch_id);
      fd.append('class_grade', form.class_grade);
      fd.append('due_date', form.due_date);
      fd.append('max_marks', String(form.max_marks));
      if (file) fd.append('file', file);

      const res = await api.upload('/api/assignments', fd);
      if (res.success) {
        notify?.('success', 'Homework assigned to batch.');
        setForm({ ...form, title: '', description: '', due_date: '' });
        setFile(null);
        loadAll();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const openSubmissions = async (assignment) => {
    setSubsModal(assignment);
    try {
      const res = await api.get(`/api/assignments/${assignment.id}/submissions`);
      if (res.success) {
        const list = res.data || [];
        setSubmissions(list);
        const init = {};
        list.forEach((s) => {
          init[s.id] = { marks: s.marks_obtained ?? '', feedback: s.feedback || '', status: s.status === 'Resubmit' ? 'Resubmit' : 'Graded' };
        });
        setGradeInputs(init);
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const gradeSubmission = async (subId) => {
    const g = gradeInputs[subId];
    if (!g || g.marks === '') {
      notify?.('error', 'Enter marks before saving grade.');
      return;
    }
    try {
      const res = await api.patch(`/api/assignments/submissions/${subId}`, {
        marksObtained: Number(g.marks),
        feedback: g.feedback,
        status: g.status || 'Graded',
      });
      if (res.success) {
        notify?.('success', 'Submission graded & student notified.');
        openSubmissions(subsModal);
        loadAll();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const deleteHomework = async (id) => {
    try {
      await api.delete(`/api/assignments/${id}`);
      notify?.('success', 'Homework deleted.');
      loadAll();
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
      <div>
        <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/70 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800/60">
          Homework & Assignments
        </span>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-2">Create Assignments & Grade Submissions</h2>
      </div>

      <form onSubmit={createHomework} className="space-y-3 p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
        <div className="grid sm:grid-cols-3 gap-3">
          <input required placeholder="Homework Title *" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="sm:col-span-2 px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-semibold" />
          <select required value={form.batch_id} onChange={(e) => setForm({ ...form, batch_id: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs">
            <option value="">Select Assigned Batch *</option>
            {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <input required type="datetime-local" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
          <input required type="number" min="1" placeholder="Max Marks" value={form.max_marks} onChange={(e) => setForm({ ...form, max_marks: Number(e.target.value) })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
          <input type="file" onChange={(e) => setFile(e.target.files?.[0] || null)} className="px-3 py-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
        </div>
        <textarea rows={2} placeholder="Instructions / Questions" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
        <button type="submit" disabled={batches.length === 0} className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer">
          <Plus className="w-3.5 h-3.5" /> Assign Homework
        </button>
      </form>

      {loading ? <div className="py-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-emerald-600" /></div> :
        assignments.length === 0 ? <p className="text-sm text-slate-400 text-center py-8">No homework assignments created yet.</p> : (
          <div className="space-y-3">
            {assignments.map((a) => (
              <div key={a.id} className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <ClipboardList className="w-4 h-4 text-emerald-600" />
                    <h4 className="font-bold text-slate-900 dark:text-white text-sm">{a.title}</h4>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300">{a.subject_name}</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Batch: {a.batches?.name} • Due: <strong>{new Date(a.due_date).toLocaleString()}</strong> • Max: {a.max_marks} • Submissions: <strong>{a.submissions_count}</strong> ({a.graded_count} graded)
                  </p>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => openSubmissions(a)} className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer">
                    <Eye className="w-3.5 h-3.5" /> Submissions ({a.submissions_count})
                  </button>
                  <button onClick={() => deleteHomework(a.id)} className="p-2 text-rose-500 hover:bg-rose-50 rounded-xl cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                </div>
              </div>
            ))}
          </div>
        )}

      {/* Submissions Modal */}
      {subsModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-3xl w-full p-6 shadow-2xl space-y-4 max-h-[88vh] overflow-y-auto border border-emerald-100 dark:border-slate-700">
            <div className="flex justify-between items-center">
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white">Submissions — {subsModal.title}</h3>
                <p className="text-xs text-slate-500">Max Marks: {subsModal.max_marks}</p>
              </div>
              <button onClick={() => setSubsModal(null)} className="text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            {submissions.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-8">No students have submitted yet.</p>
            ) : submissions.map((s) => {
              const g = gradeInputs[s.id] || { marks: '', feedback: '', status: 'Graded' };
              return (
                <div key={s.id} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-2.5 text-xs">
                  <div className="flex justify-between items-center flex-wrap gap-2">
                    <div>
                      <strong>{s.students?.users?.name}</strong> <span className="font-mono text-slate-400">({s.students?.student_code})</span>
                      <span className="ml-2 text-slate-400">{new Date(s.submitted_at).toLocaleString()}</span>
                    </div>
                    <StatusBadge status={s.status} />
                  </div>
                  {s.submission_text && <p className="p-2.5 rounded-lg bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200">{s.submission_text}</p>}
                  {s.download_url && (
                    <a href={s.download_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-emerald-600 font-bold hover:underline">
                      <Download className="w-3.5 h-3.5" /> {s.file_name || 'Download Attachment'}
                    </a>
                  )}
                  <div className="grid sm:grid-cols-12 gap-2 pt-1">
                    <input type="number" min="0" max={subsModal.max_marks} placeholder="Marks" value={g.marks} onChange={(e) => setGradeInputs((p) => ({ ...p, [s.id]: { ...g, marks: e.target.value } }))} className="sm:col-span-2 px-2 py-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg" />
                    <input placeholder="Feedback for student" value={g.feedback} onChange={(e) => setGradeInputs((p) => ({ ...p, [s.id]: { ...g, feedback: e.target.value } }))} className="sm:col-span-5 px-2 py-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg" />
                    <select value={g.status} onChange={(e) => setGradeInputs((p) => ({ ...p, [s.id]: { ...g, status: e.target.value } }))} className="sm:col-span-2 px-2 py-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg">
                      <option value="Graded">Graded</option>
                      <option value="Resubmit">Resubmit</option>
                    </select>
                    <button onClick={() => gradeSubmission(s.id)} className="sm:col-span-3 px-3 py-1.5 bg-emerald-600 text-white rounded-lg font-bold flex items-center justify-center gap-1 cursor-pointer">
                      <Save className="w-3.5 h-3.5" /> Save Grade
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
