import React, { useState, useEffect, useCallback } from 'react';
import { ClipboardList, Upload, Download, Loader2, X, CheckCircle2 } from 'lucide-react';
import { api } from '../../api/client';
import { StatusBadge } from '../ConfirmModal';

export default function StudentHomeworkTab({ notify }) {
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitModal, setSubmitModal] = useState(null);
  const [submissionText, setSubmissionText] = useState('');
  const [file, setFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const [detailSubs, setDetailSubs] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/api/assignments');
      if (res.success) {
        const list = res.data || [];
        setAssignments(list);
        // Fetch detailed submission feedback for submitted ones
        const details = {};
        await Promise.all(
          list.filter((a) => a.my_submission).map(async (a) => {
            try {
              const sRes = await api.get(`/api/assignments/${a.id}/submissions`);
              if (sRes.success && sRes.data?.length > 0) details[a.id] = sRes.data[0];
            } catch {
              // ignore
            }
          })
        );
        setDetailSubs(details);
      }
    } catch (err) {
      notify?.('error', err.message || 'Failed to load homework');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => { load(); }, [load]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!submitModal) return;
    if (!file && !submissionText.trim()) {
      notify?.('error', 'Please enter text or attach a file.');
      return;
    }
    setSubmitting(true);
    try {
      const fd = new FormData();
      if (submissionText.trim()) fd.append('submission_text', submissionText.trim());
      if (file) fd.append('file', file);
      const res = await api.upload(`/api/assignments/${submitModal.id}/submit`, fd);
      if (res.success) {
        notify?.('success', res.message);
        setSubmitModal(null);
        setSubmissionText('');
        setFile(null);
        load();
      }
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-5">
      <div>
        <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 bg-emerald-50 dark:bg-emerald-950 px-3 py-1 rounded-full">Homework & Assignments</span>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-2">My Assignments, Submissions & Feedback</h2>
      </div>

      {loading ? <div className="py-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-emerald-600" /></div> :
        assignments.length === 0 ? <p className="text-sm text-slate-400 text-center py-10">No homework assigned to your batch yet.</p> : (
          <div className="space-y-4">
            {assignments.map((a) => {
              const sub = detailSubs[a.id] || a.my_submission;
              const isPastDue = new Date() > new Date(a.due_date);
              return (
                <div key={a.id} className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <ClipboardList className="w-4 h-4 text-emerald-600" />
                        <h4 className="font-bold text-slate-900 dark:text-white">{a.title}</h4>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300">{a.subject_name}</span>
                        {sub ? <StatusBadge status={sub.status} /> : <StatusBadge status={isPastDue ? 'Overdue' : 'Pending'} />}
                      </div>
                      {a.description && <p className="text-xs text-slate-600 dark:text-slate-300">{a.description}</p>}
                      <p className="text-[11px] text-slate-400">
                        Due: <strong>{new Date(a.due_date).toLocaleString()}</strong> • Max Marks: {a.max_marks} • By {a.created_by_name}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2 shrink-0">
                      {a.attachment_url && (
                        <a href={a.attachment_url} target="_blank" rel="noreferrer" className="px-3 py-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-bold flex items-center gap-1">
                          <Download className="w-3.5 h-3.5" /> Worksheet
                        </a>
                      )}
                      <button onClick={() => { setSubmitModal(a); setSubmissionText(sub?.submission_text || ''); setFile(null); }} className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer">
                        <Upload className="w-3.5 h-3.5" /> {sub ? 'Resubmit' : 'Submit Work'}
                      </button>
                    </div>
                  </div>

                  {sub && (
                    <div className="p-3.5 rounded-xl bg-white dark:bg-slate-800 border border-emerald-200 dark:border-emerald-800 text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Submitted on {new Date(sub.submitted_at).toLocaleString()}
                        </span>
                        {sub.marks_obtained !== null && sub.marks_obtained !== undefined && (
                          <span className="font-black text-sm text-emerald-600">{sub.marks_obtained} / {a.max_marks}</span>
                        )}
                      </div>
                      {sub.feedback && <p className="text-slate-600 dark:text-slate-300"><strong>Teacher Feedback:</strong> {sub.feedback}</p>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

      {submitModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleSubmit} className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4 border border-emerald-100 dark:border-slate-700">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-slate-900 dark:text-white">Submit: {submitModal.title}</h3>
              <button type="button" onClick={() => setSubmitModal(null)} className="text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <textarea rows={4} placeholder="Write your answer or notes..." value={submissionText} onChange={(e) => setSubmissionText(e.target.value)} className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
            <label className="block text-xs space-y-1">
              <span className="font-bold">Attach File (PDF, Image, DOC — optional)</span>
              <input type="file" onChange={(e) => setFile(e.target.files?.[0] || null)} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setSubmitModal(null)} className="px-4 py-2 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-bold cursor-pointer">Cancel</button>
              <button type="submit" disabled={submitting} className="px-5 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />} Submit Homework
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
