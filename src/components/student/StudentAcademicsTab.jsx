import React, { useState, useEffect, useCallback } from 'react';
import { BookOpen, User, Phone, Mail, CheckCircle, Loader2 } from 'lucide-react';
import { api } from '../../api/client';

export default function StudentAcademicsTab({ notify }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedSubject, setSelectedSubject] = useState('All');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/api/student-portal/academics');
      if (res.success) setData(res.data);
    } catch (err) {
      notify?.('error', err.message || 'Failed to load courses');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => { load(); }, [load]);

  if (loading) {
    return <div className="p-10 bg-white dark:bg-slate-900 rounded-3xl flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-emerald-600" /></div>;
  }

  const course = data?.student?.courses;
  const batch = data?.student?.batches;
  const teachers = data?.teachers || [];
  const subjectProgress = data?.subjectProgress || [];
  const syllabus = (data?.syllabus || []).filter((ch) => selectedSubject === 'All' || ch.subject === selectedSubject);

  return (
    <div className="space-y-6">
      {/* Enrolled Course & Batch Card */}
      <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-4">
        <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 bg-emerald-50 dark:bg-emerald-950 px-3 py-1 rounded-full">My Enrollment</span>
        <div className="grid md:grid-cols-2 gap-4">
          <div className="p-5 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
            <p className="text-[11px] font-bold uppercase text-emerald-700 dark:text-emerald-400">Enrolled Course</p>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white mt-1">{course?.name || `${data?.student?.class_grade || ''} Science Track`}</h3>
            <p className="text-xs text-slate-500 mt-1">{course?.description || 'Course assignment pending from admin office.'}</p>
          </div>
          <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
            <p className="text-[11px] font-bold uppercase text-slate-500">Assigned Batch</p>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white mt-1">{batch?.name || 'Not Assigned Yet'}</h3>
            <p className="text-xs text-slate-500 mt-1">{batch ? `${batch.timings || 'Timings TBD'} • Room: ${batch.classroom || 'TBD'} • Year: ${batch.academic_year || ''}` : 'Please contact reception desk.'}</p>
          </div>
        </div>
      </div>

      {/* Subject Teachers */}
      <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-4">
        <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <User className="w-4 h-4 text-emerald-600" /> My Subject Teachers
        </h3>
        {teachers.length === 0 ? (
          <p className="text-sm text-slate-400">No teachers assigned to your batch yet.</p>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {teachers.map((t) => (
              <div key={t.assignment_id} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-1.5 text-xs">
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300">{t.subject_name}</span>
                <p className="font-bold text-sm text-slate-900 dark:text-white">{t.name}</p>
                {t.qualification && <p className="text-slate-500">{t.qualification}</p>}
                <p className="text-slate-600 dark:text-slate-300 flex items-center gap-1.5"><Phone className="w-3 h-3 text-emerald-600" /> {t.phone || '-'}</p>
                {t.email && <p className="text-slate-600 dark:text-slate-300 flex items-center gap-1.5"><Mail className="w-3 h-3 text-emerald-600" /> {t.email}</p>}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Course Progress Bars */}
      <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-emerald-600" /> Course & Syllabus Progress
          </h3>
          <select value={selectedSubject} onChange={(e) => setSelectedSubject(e.target.value)} className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold">
            <option value="All">All Subjects</option>
            {subjectProgress.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}
          </select>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          {subjectProgress.map((s) => (
            <div key={s.id} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2">
              <div className="flex justify-between text-xs">
                <span className="font-bold text-slate-900 dark:text-white">{s.name}</span>
                <span className="font-bold text-emerald-600">{s.completedChapters} chapters ({s.percentage}%)</span>
              </div>
              <div className="w-full h-2.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
                <div className="h-full bg-emerald-600 rounded-full transition-all" style={{ width: `${s.percentage}%` }} />
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-2 pt-2">
          <h4 className="text-xs font-bold uppercase text-slate-400">Completed Chapters ({syllabus.length})</h4>
          {syllabus.length === 0 ? <p className="text-xs text-slate-400">No completed chapters recorded yet.</p> : syllabus.map((ch) => (
            <div key={ch.id} className="p-3.5 rounded-xl bg-emerald-50/40 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between text-xs">
              <div>
                <span className="font-bold text-emerald-700 dark:text-emerald-300 mr-2">{ch.subject}</span>
                <span className="font-semibold text-slate-800 dark:text-slate-100">{ch.chapter_name}</span>
              </div>
              <span className="inline-flex items-center gap-1 text-emerald-600 font-bold"><CheckCircle className="w-3.5 h-3.5" /> Done</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
