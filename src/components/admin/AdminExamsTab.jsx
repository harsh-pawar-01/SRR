import React, { useState, useEffect, useCallback } from 'react';
import { Award, Plus, CheckCircle2, Globe, FileText, FileSpreadsheet, Loader2, X, Save } from 'lucide-react';
import { api } from '../../api/client';
import { StatusBadge } from '../ConfirmModal';
import { exportReportCardPDF, exportTableToPDF, exportToExcel } from '../../utils/exportUtils';

export default function AdminExamsTab({ notify }) {
  const [exams, setExams] = useState([]);
  const [batches, setBatches] = useState([]);
  const [courses, setCourses] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);

  const [form, setForm] = useState({
    name: '', term: 'Unit Test', course_id: '', batch_id: '', subject_name: '',
    exam_date: new Date().toISOString().split('T')[0], start_time: '09:00', end_time: '11:00',
    max_marks: 100, passing_marks: 35, classroom: '', instructions: '',
  });
  const [marksModal, setMarksModal] = useState(null);
  const [scoreInputs, setScoreInputs] = useState({});
  const [remarkInputs, setRemarkInputs] = useState({});
  const [reportModal, setReportModal] = useState(null);
  const [selectedStudentForCard, setSelectedStudentForCard] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [eRes, bRes, cRes, sRes, stRes] = await Promise.allSettled([
        api.get('/api/exams'),
        api.get('/api/academics/batches'),
        api.get('/api/academics/courses'),
        api.get('/api/academics/subjects'),
        api.get('/api/students?status=active&limit=200'),
      ]);
      if (eRes.status === 'fulfilled' && eRes.value?.success) setExams(eRes.value.data || []);
      if (bRes.status === 'fulfilled' && bRes.value?.success) setBatches(bRes.value.data || []);
      if (cRes.status === 'fulfilled' && cRes.value?.success) setCourses(cRes.value.data || []);
      if (sRes.status === 'fulfilled' && sRes.value?.success) setSubjects(sRes.value.data || []);
      if (stRes.status === 'fulfilled' && stRes.value?.success) setStudents(stRes.value.data || []);
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const handleCreateExam = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/api/exams', form);
      if (res.success) {
        notify?.('success', 'Exam scheduled.');
        setForm({
          name: '', term: 'Unit Test', course_id: '', batch_id: '', subject_name: '',
          exam_date: new Date().toISOString().split('T')[0], start_time: '09:00', end_time: '11:00',
          max_marks: 100, passing_marks: 35, classroom: '', instructions: '',
        });
        loadAll();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const openMarksModal = (exam) => {
    const sIn = {};
    const rIn = {};
    (exam.marks || []).forEach((m) => {
      sIn[m.student_id] = m.marks_obtained;
      rIn[m.student_id] = m.remarks || '';
    });
    setScoreInputs(sIn);
    setRemarkInputs(rIn);
    setMarksModal(exam);
  };

  const saveExamMarks = async () => {
    if (!marksModal) return;
    const entries = Object.keys(scoreInputs)
      .filter((sid) => scoreInputs[sid] !== '' && scoreInputs[sid] !== undefined)
      .map((sid) => ({
        studentId: sid,
        marksObtained: Number(scoreInputs[sid]),
        remarks: remarkInputs[sid] || '',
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

  const changeStatus = async (examId, status) => {
    try {
      const res = await api.patch(`/api/exams/${examId}/status`, { status });
      if (res.success) {
        notify?.('success', res.message);
        loadAll();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const loadReportCard = async () => {
    if (!selectedStudentForCard) return;
    try {
      const res = await api.get(`/api/exams/report-card/${selectedStudentForCard}`);
      if (res.success) setReportModal(res.data);
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const exportExams = (format) => {
    if (format === 'excel') {
      exportToExcel(
        'exams.xlsx',
        'Exams',
        exams.map((ex) => ({
          Name: ex.name,
          Subject: ex.subject_name,
          Batch: ex.batches?.name || 'All',
          Date: ex.exam_date,
          MaxMarks: ex.max_marks,
          Passing: ex.passing_marks,
          Entries: ex.entries_count,
          Average: ex.average_marks ?? '-',
          Status: ex.status,
        }))
      );
    } else {
      exportTableToPDF(
        'exams.pdf',
        'Exams & Results Summary',
        `Total Exams: ${exams.length}`,
        ['Exam', 'Subject', 'Batch', 'Date', 'Max', 'Entries', 'Avg', 'Status'],
        exams.map((ex) => [
          ex.name, ex.subject_name, ex.batches?.name || 'All', ex.exam_date,
          String(ex.max_marks), String(ex.entries_count), String(ex.average_marks ?? '-'), ex.status,
        ])
      );
    }
  };

  const eligibleStudents = marksModal
    ? students.filter((s) => !marksModal.batch_id || s.batch_id === marksModal.batch_id)
    : [];

  return (
    <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/70 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800/60">
            Examinations & Grading
          </span>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-2">Exams, Approval & Report Cards</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => exportExams('pdf')} className="px-3 py-2 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"><FileText className="w-3.5 h-3.5" /> PDF</button>
          <button onClick={() => exportExams('excel')} className="px-3 py-2 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"><FileSpreadsheet className="w-3.5 h-3.5" /> Excel</button>
        </div>
      </div>

      {/* Create Exam Form */}
      <form onSubmit={handleCreateExam} className="grid sm:grid-cols-3 lg:grid-cols-4 gap-3 p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl">
        <input required placeholder="Exam Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
        <input list="exam-subjects" required placeholder="Subject *" value={form.subject_name} onChange={(e) => setForm({ ...form, subject_name: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
        <datalist id="exam-subjects">{subjects.map((s) => <option key={s.id} value={s.name} />)}</datalist>
        <select value={form.course_id} onChange={(e) => setForm({ ...form, course_id: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs">
          <option value="">All Courses</option>
          {courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
        </select>
        <select value={form.batch_id} onChange={(e) => setForm({ ...form, batch_id: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs">
          <option value="">All Batches</option>
          {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <input required type="date" value={form.exam_date} onChange={(e) => setForm({ ...form, exam_date: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
        <div className="flex gap-2">
          <input type="time" value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} className="w-1/2 px-2 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
          <input type="time" value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} className="w-1/2 px-2 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
        </div>
        <div className="flex gap-2">
          <input type="number" min="1" placeholder="Max" value={form.max_marks} onChange={(e) => setForm({ ...form, max_marks: Number(e.target.value) })} className="w-1/2 px-2 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
          <input type="number" min="0" placeholder="Pass" value={form.passing_marks} onChange={(e) => setForm({ ...form, passing_marks: Number(e.target.value) })} className="w-1/2 px-2 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
        </div>
        <button type="submit" className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1 cursor-pointer">
          <Plus className="w-3.5 h-3.5" /> Schedule Exam
        </button>
      </form>

      {/* Report Card Generator Bar */}
      <div className="flex flex-wrap items-center gap-3 p-4 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
        <Award className="w-4 h-4 text-emerald-600" />
        <span className="text-xs font-bold text-emerald-900 dark:text-emerald-200">Generate Student Report Card:</span>
        <select value={selectedStudentForCard} onChange={(e) => setSelectedStudentForCard(e.target.value)} className="flex-1 min-w-[200px] px-3 py-2 bg-white dark:bg-slate-800 border border-emerald-200 dark:border-slate-700 rounded-xl text-xs">
          <option value="">Select Student</option>
          {students.map((s) => <option key={s.id} value={s.id}>{s.users?.name} ({s.student_code || s.class_grade})</option>)}
        </select>
        <button onClick={loadReportCard} disabled={!selectedStudentForCard} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer">
          View Report Card
        </button>
      </div>

      {/* Exams List */}
      {loading ? (
        <div className="py-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-emerald-600" /></div>
      ) : exams.length === 0 ? (
        <p className="text-sm text-slate-400 text-center py-8">No exams scheduled yet.</p>
      ) : (
        <div className="space-y-3">
          {exams.map((ex) => (
            <div key={ex.id} className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h4 className="font-bold text-slate-900 dark:text-white">{ex.name}</h4>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300">{ex.subject_name}</span>
                  <StatusBadge status={ex.status} />
                </div>
                <p className="text-xs text-slate-500">
                  Date: {ex.exam_date} • Batch: {ex.batches?.name || 'All'} • Max: {ex.max_marks} (Pass: {ex.passing_marks}) • Entries: {ex.entries_count} • Avg: {ex.average_marks ?? '-'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => openMarksModal(ex)} className="px-3 py-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-bold cursor-pointer">
                  Enter / View Marks
                </button>
                {ex.status !== 'Approved' && ex.status !== 'Published' && (
                  <button onClick={() => changeStatus(ex.id, 'Approved')} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                  </button>
                )}
                {ex.status !== 'Published' && (
                  <button onClick={() => changeStatus(ex.id, 'Published')} className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer">
                    <Globe className="w-3.5 h-3.5" /> Publish
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Marks Modal */}
      {marksModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-2xl w-full p-6 shadow-2xl space-y-4 max-h-[88vh] overflow-y-auto border border-emerald-100 dark:border-slate-700">
            <div className="flex justify-between items-center">
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white">{marksModal.name} — Marks Entry</h3>
                <p className="text-xs text-slate-500">{marksModal.subject_name} • Max Marks: {marksModal.max_marks}</p>
              </div>
              <button onClick={() => setMarksModal(null)} className="text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <div className="space-y-2">
              {eligibleStudents.length === 0 ? (
                <p className="text-xs text-slate-400 py-6 text-center">No eligible students found in this batch.</p>
              ) : eligibleStudents.map((s) => (
                <div key={s.id} className="grid grid-cols-12 gap-2 items-center p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs">
                  <div className="col-span-5 font-semibold">{s.users?.name} <span className="text-slate-400 block text-[10px]">{s.student_code || s.class_grade}</span></div>
                  <div className="col-span-3"><input type="number" min="0" max={marksModal.max_marks} placeholder="Score" value={scoreInputs[s.id] ?? ''} onChange={(e) => setScoreInputs((p) => ({ ...p, [s.id]: e.target.value }))} className="w-full px-2 py-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg" /></div>
                  <div className="col-span-4"><input placeholder="Remarks" value={remarkInputs[s.id] ?? ''} onChange={(e) => setRemarkInputs((p) => ({ ...p, [s.id]: e.target.value }))} className="w-full px-2 py-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg" /></div>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setMarksModal(null)} className="px-4 py-2 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-bold cursor-pointer">Cancel</button>
              <button onClick={saveExamMarks} className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"><Save className="w-3.5 h-3.5" /> Save Marks</button>
            </div>
          </div>
        </div>
      )}

      {/* Report Card Modal */}
      {reportModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-2xl w-full p-6 shadow-2xl space-y-4 max-h-[88vh] overflow-y-auto border border-emerald-100 dark:border-slate-700">
            <div className="flex justify-between items-start">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">Report Card — {reportModal.student?.users?.name}</h3>
                <p className="text-xs text-slate-500">{reportModal.student?.student_code} • {reportModal.student?.class_grade} • {reportModal.student?.batches?.name || 'No batch'}</p>
              </div>
              <button onClick={() => setReportModal(null)} className="text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <div className="grid grid-cols-4 gap-3 text-center">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800"><span className="text-[10px] text-slate-400 block">Exams</span><strong className="text-base">{reportModal.summary?.totalExams}</strong></div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800"><span className="text-[10px] text-slate-400 block">Total</span><strong className="text-base">{reportModal.summary?.totalObtained}/{reportModal.summary?.totalMax}</strong></div>
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950"><span className="text-[10px] text-emerald-600 block">Percent</span><strong className="text-base text-emerald-700 dark:text-emerald-300">{reportModal.summary?.overallPercentage}%</strong></div>
              <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950"><span className="text-[10px] text-blue-600 block">Grade</span><strong className="text-base text-blue-700 dark:text-blue-300">{reportModal.summary?.overallGrade}</strong></div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead><tr className="border-b dark:border-slate-800 text-slate-400 uppercase"><th className="py-2">Date</th><th>Test</th><th>Subject</th><th>Score</th><th>%</th><th>Grade</th></tr></thead>
                <tbody className="divide-y dark:divide-slate-800">
                  {(reportModal.results || []).map((r) => (
                    <tr key={r.id}><td className="py-2">{r.date}</td><td className="font-semibold">{r.test_name}</td><td>{r.subject}</td><td>{r.marks_obtained}/{r.total_marks}</td><td>{r.percentage}%</td><td className="font-bold text-emerald-600">{r.grade}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => exportReportCardPDF(reportModal)} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                <FileText className="w-3.5 h-3.5" /> Download PDF Report Card
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
