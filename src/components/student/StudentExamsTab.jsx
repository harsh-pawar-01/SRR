import React, { useState, useEffect, useCallback } from 'react';
import { Award, Calendar, FileText, Loader2 } from 'lucide-react';
import { api } from '../../api/client';
import { StatusBadge } from '../ConfirmModal';
import { exportReportCardPDF } from '../../utils/exportUtils';

export default function StudentExamsTab({ notify }) {
  const [exams, setExams] = useState([]);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [eRes, rRes] = await Promise.allSettled([
        api.get('/api/exams'),
        api.get('/api/exams/report-card/me'),
      ]);
      if (eRes.status === 'fulfilled' && eRes.value?.success) setExams(eRes.value.data || []);
      if (rRes.status === 'fulfilled' && rRes.value?.success) setReport(rRes.value.data);
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => { load(); }, [load]);

  if (loading) return <div className="p-10 bg-white dark:bg-slate-900 rounded-3xl flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-emerald-600" /></div>;

  const summary = report?.summary || {};
  const results = report?.results || [];

  return (
    <div className="space-y-6">
      {/* Upcoming Exam Schedule */}
      <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-4">
        <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2"><Calendar className="w-4 h-4 text-emerald-600" /> Exam Schedule</h3>
        {exams.length === 0 ? <p className="text-sm text-slate-400">No exams scheduled for your batch yet.</p> : (
          <div className="grid sm:grid-cols-2 gap-3">
            {exams.map((ex) => (
              <div key={ex.id} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-sm text-slate-900 dark:text-white">{ex.name}</strong>
                  <StatusBadge status={ex.status} />
                </div>
                <p className="text-emerald-700 dark:text-emerald-400 font-semibold">{ex.subject_name} • {ex.exam_date} {ex.start_time ? `(${ex.start_time.slice(0, 5)} - ${ex.end_time?.slice(0, 5) || ''})` : ''}</p>
                <p className="text-slate-500">Max Marks: {ex.max_marks} • Pass: {ex.passing_marks} {ex.classroom ? `• Room: ${ex.classroom}` : ''}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Published Results & Report Card */}
      <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2"><Award className="w-4 h-4 text-emerald-600" /> Published Results & Report Card</h3>
            <p className="text-xs text-slate-500">Only admin-published results are displayed here.</p>
          </div>
          {report && (
            <button onClick={() => exportReportCardPDF(report)} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer">
              <FileText className="w-3.5 h-3.5" /> Download Report Card (PDF)
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800"><span className="text-[10px] text-slate-400 uppercase font-bold block">Tests</span><strong className="text-lg">{summary.totalExams || 0}</strong></div>
          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800"><span className="text-[10px] text-slate-400 uppercase font-bold block">Total Score</span><strong className="text-lg">{summary.totalObtained || 0}/{summary.totalMax || 0}</strong></div>
          <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50"><span className="text-[10px] text-emerald-600 uppercase font-bold block">Overall %</span><strong className="text-lg text-emerald-700 dark:text-emerald-300">{summary.overallPercentage || 0}%</strong></div>
          <div className="p-3 rounded-2xl bg-blue-50 dark:bg-blue-950/50"><span className="text-[10px] text-blue-600 uppercase font-bold block">Grade</span><strong className="text-lg text-blue-700 dark:text-blue-300">{summary.overallGrade || 'N/A'}</strong></div>
        </div>

        {results.length === 0 ? <p className="text-sm text-slate-400 text-center py-6">No published exam results yet.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead><tr className="border-b dark:border-slate-800 text-slate-400 uppercase"><th className="py-2">Date</th><th>Test</th><th>Subject</th><th>Score</th><th>%</th><th>Grade</th><th>Remarks</th></tr></thead>
              <tbody className="divide-y dark:divide-slate-800">
                {results.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5">{r.date}</td>
                    <td className="font-bold">{r.test_name}</td>
                    <td>{r.subject}</td>
                    <td>{r.marks_obtained}/{r.total_marks}</td>
                    <td>{r.percentage}%</td>
                    <td className="font-bold text-emerald-600">{r.grade}</td>
                    <td className="text-slate-500">{r.remarks || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
