import React, { useState, useEffect, useCallback } from 'react';
import { BookOpen, Layers, Plus, Edit3, Archive, RotateCcw, Users, UserPlus, Trash2, Loader2, X } from 'lucide-react';
import { api } from '../../api/client';
import { StatusBadge } from '../ConfirmModal';

export default function AdminAcademicsTab({ notify }) {
  const [subTab, setSubTab] = useState('courses');
  const [loading, setLoading] = useState(true);
  const [courses, setCourses] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [batches, setBatches] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [students, setStudents] = useState([]);
  const [showArchived, setShowArchived] = useState(false);

  const [courseForm, setCourseForm] = useState({ code: '', name: '', description: '', duration_months: 12, base_fee: 85000 });
  const [editCourseId, setEditCourseId] = useState(null);

  const [subjectForm, setSubjectForm] = useState({ code: '', name: '', course_id: '', description: '' });
  const [editSubjectId, setEditSubjectId] = useState(null);

  const [batchForm, setBatchForm] = useState({
    code: '', name: '', course_id: '', academic_year: '2026-27', class_grade: '11th',
    timings: '8:00 AM - 11:00 AM', capacity: 40, classroom: 'Room 101', fee_override: '',
  });
  const [editBatchId, setEditBatchId] = useState(null);

  const [assignModal, setAssignModal] = useState(null);
  const [teacherPick, setTeacherPick] = useState({ teacherId: '', subjectName: '' });
  const [studentPickIds, setStudentPickIds] = useState([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const q = showArchived ? '?include_archived=true' : '';
      const [cRes, sRes, bRes, uRes, stRes] = await Promise.allSettled([
        api.get(`/api/academics/courses${q}`),
        api.get(`/api/academics/subjects${q}`),
        api.get(`/api/academics/batches${q}`),
        api.get('/api/users?role=teacher'),
        api.get('/api/students?status=active&limit=200'),
      ]);
      if (cRes.status === 'fulfilled' && cRes.value?.success) setCourses(cRes.value.data || []);
      if (sRes.status === 'fulfilled' && sRes.value?.success) setSubjects(sRes.value.data || []);
      if (bRes.status === 'fulfilled' && bRes.value?.success) setBatches(bRes.value.data || []);
      if (uRes.status === 'fulfilled' && uRes.value?.success) setTeachers(uRes.value.data || []);
      if (stRes.status === 'fulfilled' && stRes.value?.success) setStudents(stRes.value.data || []);
    } catch (err) {
      notify?.('error', err.message || 'Failed to load academic data');
    } finally {
      setLoading(false);
    }
  }, [showArchived, notify]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Course CRUD
  const saveCourse = async (e) => {
    e.preventDefault();
    try {
      const res = editCourseId
        ? await api.patch(`/api/academics/courses/${editCourseId}`, courseForm)
        : await api.post('/api/academics/courses', courseForm);
      if (res.success) {
        notify?.('success', editCourseId ? 'Course updated.' : 'Course created.');
        setCourseForm({ code: '', name: '', description: '', duration_months: 12, base_fee: 85000 });
        setEditCourseId(null);
        loadAll();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const toggleCourseArchive = async (c) => {
    try {
      await api.patch(`/api/academics/courses/${c.id}`, { is_archived: !c.is_archived });
      notify?.('success', c.is_archived ? 'Course restored.' : 'Course archived.');
      loadAll();
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  // Subject CRUD
  const saveSubject = async (e) => {
    e.preventDefault();
    try {
      const res = editSubjectId
        ? await api.patch(`/api/academics/subjects/${editSubjectId}`, subjectForm)
        : await api.post('/api/academics/subjects', subjectForm);
      if (res.success) {
        notify?.('success', editSubjectId ? 'Subject updated.' : 'Subject created.');
        setSubjectForm({ code: '', name: '', course_id: '', description: '' });
        setEditSubjectId(null);
        loadAll();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  // Batch CRUD
  const saveBatch = async (e) => {
    e.preventDefault();
    try {
      const payload = { ...batchForm, fee_override: batchForm.fee_override === '' ? null : Number(batchForm.fee_override) };
      const res = editBatchId
        ? await api.patch(`/api/academics/batches/${editBatchId}`, payload)
        : await api.post('/api/academics/batches', payload);
      if (res.success) {
        notify?.('success', editBatchId ? 'Batch updated.' : 'Batch created.');
        setBatchForm({ code: '', name: '', course_id: '', academic_year: '2026-27', class_grade: '11th', timings: '8:00 AM - 11:00 AM', capacity: 40, classroom: 'Room 101', fee_override: '' });
        setEditBatchId(null);
        loadAll();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const toggleBatchArchive = async (b) => {
    try {
      await api.patch(`/api/academics/batches/${b.id}`, { is_archived: !b.is_archived });
      notify?.('success', b.is_archived ? 'Batch restored.' : 'Batch archived.');
      loadAll();
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const handleAssignTeacher = async (e) => {
    e.preventDefault();
    if (!assignModal) return;
    try {
      const res = await api.post(`/api/academics/batches/${assignModal.id}/teachers`, teacherPick);
      if (res.success) {
        notify?.('success', res.message);
        setTeacherPick({ teacherId: '', subjectName: '' });
        loadAll();
        setAssignModal(null);
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const handleAssignStudents = async () => {
    if (!assignModal || studentPickIds.length === 0) return;
    try {
      const res = await api.post(`/api/academics/batches/${assignModal.id}/students`, { studentIds: studentPickIds });
      if (res.success) {
        notify?.('success', res.message);
        setStudentPickIds([]);
        loadAll();
        setAssignModal(null);
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const removeTeacherFromBatch = async (batchId, assignmentId) => {
    try {
      await api.delete(`/api/academics/batches/${batchId}/teachers/${assignmentId}`);
      notify?.('success', 'Teacher unassigned.');
      loadAll();
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const removeStudentFromBatch = async (batchId, studentId) => {
    try {
      await api.delete(`/api/academics/batches/${batchId}/students/${studentId}`);
      notify?.('success', 'Student removed from batch.');
      loadAll();
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/70 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800/60">
            Academic Structure
          </span>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-2">Courses, Subjects & Batches</h2>
        </div>
        <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} className="rounded" />
          Show Archived
        </label>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        {[
          { id: 'courses', label: `Courses (${courses.length})`, icon: BookOpen },
          { id: 'subjects', label: `Subjects (${subjects.length})`, icon: Layers },
          { id: 'batches', label: `Batches & Assignments (${batches.length})`, icon: Users },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id)}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                subTab === t.id ? 'bg-emerald-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-600" /> Loading academic records...
        </div>
      ) : subTab === 'courses' ? (
        <div className="space-y-5">
          <form onSubmit={saveCourse} className="grid sm:grid-cols-5 gap-3 p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl">
            <input required placeholder="Code (e.g. JEE-27)" value={courseForm.code} onChange={(e) => setCourseForm({ ...courseForm, code: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            <input required placeholder="Course Name *" value={courseForm.name} onChange={(e) => setCourseForm({ ...courseForm, name: e.target.value })} className="sm:col-span-2 px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            <input type="number" min="1" placeholder="Months" value={courseForm.duration_months} onChange={(e) => setCourseForm({ ...courseForm, duration_months: Number(e.target.value) })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            <input type="number" min="0" placeholder="Base Fee (₹)" value={courseForm.base_fee} onChange={(e) => setCourseForm({ ...courseForm, base_fee: Number(e.target.value) })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            <input placeholder="Description" value={courseForm.description} onChange={(e) => setCourseForm({ ...courseForm, description: e.target.value })} className="sm:col-span-4 px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            <button type="submit" className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1 cursor-pointer">
              <Plus className="w-3.5 h-3.5" /> {editCourseId ? 'Update' : 'Add Course'}
            </button>
          </form>

          <div className="grid md:grid-cols-2 gap-4">
            {courses.map((c) => (
              <div key={c.id} className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 px-2 py-0.5 rounded">{c.code}</span>
                    <StatusBadge status={c.is_archived ? 'Archived' : 'Active'} />
                  </div>
                  <h4 className="font-bold text-slate-900 dark:text-white text-sm">{c.name}</h4>
                  <p className="text-xs text-slate-500">{c.description || 'No description'}</p>
                  <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400">₹{Number(c.base_fee).toLocaleString()} • {c.duration_months} months</p>
                </div>
                <div className="flex flex-col gap-1.5 shrink-0">
                  <button onClick={() => { setEditCourseId(c.id); setCourseForm({ code: c.code, name: c.name, description: c.description || '', duration_months: c.duration_months, base_fee: c.base_fee }); }} className="p-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg cursor-pointer"><Edit3 className="w-3.5 h-3.5" /></button>
                  <button onClick={() => toggleCourseArchive(c)} className="p-1.5 bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300 rounded-lg cursor-pointer">{c.is_archived ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : subTab === 'subjects' ? (
        <div className="space-y-5">
          <form onSubmit={saveSubject} className="grid sm:grid-cols-5 gap-3 p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl">
            <input required placeholder="Code (e.g. PHY)" value={subjectForm.code} onChange={(e) => setSubjectForm({ ...subjectForm, code: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            <input required placeholder="Subject Name *" value={subjectForm.name} onChange={(e) => setSubjectForm({ ...subjectForm, name: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            <select value={subjectForm.course_id} onChange={(e) => setSubjectForm({ ...subjectForm, course_id: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs">
              <option value="">All Courses</option>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
            </select>
            <input placeholder="Description" value={subjectForm.description} onChange={(e) => setSubjectForm({ ...subjectForm, description: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            <button type="submit" className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer">
              {editSubjectId ? 'Update' : 'Add Subject'}
            </button>
          </form>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {subjects.map((s) => (
              <div key={s.id} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex justify-between items-start gap-2">
                <div>
                  <span className="font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-400">{s.code}</span>
                  <h4 className="font-bold text-sm text-slate-900 dark:text-white">{s.name}</h4>
                  <p className="text-[11px] text-slate-500">{s.description || 'General subject'}</p>
                </div>
                <button onClick={() => { setEditSubjectId(s.id); setSubjectForm({ code: s.code, name: s.name, course_id: s.course_id || '', description: s.description || '' }); }} className="p-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg cursor-pointer"><Edit3 className="w-3.5 h-3.5" /></button>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <form onSubmit={saveBatch} className="grid sm:grid-cols-3 lg:grid-cols-4 gap-3 p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl">
            <input required placeholder="Batch Code (e.g. JEE11-M)" value={batchForm.code} onChange={(e) => setBatchForm({ ...batchForm, code: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            <input required placeholder="Batch Name *" value={batchForm.name} onChange={(e) => setBatchForm({ ...batchForm, name: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            <select required value={batchForm.course_id} onChange={(e) => setBatchForm({ ...batchForm, course_id: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-semibold">
              <option value="">Select Course *</option>
              {courses.filter((c) => !c.is_archived).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <input placeholder="Class Grade (11th/12th)" value={batchForm.class_grade} onChange={(e) => setBatchForm({ ...batchForm, class_grade: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            <input placeholder="Timings (e.g. 8-11 AM)" value={batchForm.timings} onChange={(e) => setBatchForm({ ...batchForm, timings: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            <input placeholder="Classroom (e.g. Hall A)" value={batchForm.classroom} onChange={(e) => setBatchForm({ ...batchForm, classroom: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            <input type="number" min="1" placeholder="Capacity" value={batchForm.capacity} onChange={(e) => setBatchForm({ ...batchForm, capacity: Number(e.target.value) })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            <input type="number" min="0" placeholder="Fee Override (optional)" value={batchForm.fee_override} onChange={(e) => setBatchForm({ ...batchForm, fee_override: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
            <div className="sm:col-span-3 lg:col-span-4 flex justify-end gap-2">
              {editBatchId && <button type="button" onClick={() => setEditBatchId(null)} className="px-4 py-2 bg-slate-200 dark:bg-slate-700 rounded-xl text-xs font-bold cursor-pointer">Cancel</button>}
              <button type="submit" className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer">{editBatchId ? 'Update Batch' : 'Create Batch'}</button>
            </div>
          </form>

          <div className="space-y-4">
            {batches.map((b) => (
              <div key={b.id} className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 px-2 py-0.5 rounded">{b.code}</span>
                      <h4 className="font-bold text-slate-900 dark:text-white">{b.name}</h4>
                      <StatusBadge status={b.is_archived ? 'Archived' : 'Active'} />
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      {b.courses?.name} • {b.timings || 'Timings TBD'} • Room: {b.classroom || 'TBD'} • Fee: ₹{Number(b.effective_fee || 0).toLocaleString()} • Seats: <strong>{b.enrolled_count}/{b.capacity}</strong> ({b.available_seats} left)
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button onClick={() => setAssignModal(b)} className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer">
                      <UserPlus className="w-3.5 h-3.5" /> Assign
                    </button>
                    <button onClick={() => { setEditBatchId(b.id); setBatchForm({ code: b.code, name: b.name, course_id: b.course_id, academic_year: b.academic_year || '2026-27', class_grade: b.class_grade || '11th', timings: b.timings || '', capacity: b.capacity, classroom: b.classroom || '', fee_override: b.fee_override ?? '' }); }} className="p-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg cursor-pointer"><Edit3 className="w-3.5 h-3.5" /></button>
                    <button onClick={() => toggleBatchArchive(b)} className="p-1.5 bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300 rounded-lg cursor-pointer">{b.is_archived ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}</button>
                  </div>
                </div>

                {/* Assigned Teachers */}
                <div className="flex flex-wrap gap-2 items-center text-xs">
                  <span className="font-bold text-slate-400">Teachers:</span>
                  {(b.batch_teachers || []).length === 0 ? (
                    <span className="text-slate-400 italic">None assigned</span>
                  ) : (
                    b.batch_teachers.map((bt) => (
                      <span key={bt.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-950 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                        {bt.users?.name} ({bt.subject_name})
                        <button onClick={() => removeTeacherFromBatch(b.id, bt.id)} className="hover:text-rose-600 cursor-pointer"><X className="w-3 h-3" /></button>
                      </span>
                    ))
                  )}
                </div>

                {/* Assigned Students */}
                <div className="flex flex-wrap gap-1.5 items-center text-xs">
                  <span className="font-bold text-slate-400">Students ({(b.batch_students || []).length}):</span>
                  {(b.batch_students || []).slice(0, 12).map((bs) => (
                    <span key={bs.id} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600">
                      {bs.students?.users?.name}
                      <button onClick={() => removeStudentFromBatch(b.id, bs.student_id)} className="hover:text-rose-600 cursor-pointer"><Trash2 className="w-2.5 h-2.5" /></button>
                    </span>
                  ))}
                  {(b.batch_students || []).length > 12 && <span className="text-slate-400">+{b.batch_students.length - 12} more</span>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Assign Teachers / Students Modal */}
      {assignModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-700 rounded-3xl max-w-xl w-full p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Assign to {assignModal.name}</h3>
              <button onClick={() => setAssignModal(null)} className="text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>

            <form onSubmit={handleAssignTeacher} className="space-y-3 p-4 rounded-2xl bg-blue-50/50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800">
              <h4 className="text-xs font-bold uppercase text-blue-800 dark:text-blue-300">Assign Teacher</h4>
              <div className="grid sm:grid-cols-2 gap-2">
                <select required value={teacherPick.teacherId} onChange={(e) => {
                  const t = teachers.find((x) => x.id === e.target.value);
                  setTeacherPick({ teacherId: e.target.value, subjectName: t?.subject || '' });
                }} className="px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs">
                  <option value="">Select Teacher</option>
                  {teachers.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.subject})</option>)}
                </select>
                <input required placeholder="Subject" value={teacherPick.subjectName} onChange={(e) => setTeacherPick({ ...teacherPick, subjectName: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
              </div>
              <button type="submit" className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold cursor-pointer">Assign Teacher</button>
            </form>

            <div className="space-y-3 p-4 rounded-2xl bg-emerald-50/50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
              <h4 className="text-xs font-bold uppercase text-emerald-800 dark:text-emerald-300">
                Assign Students ({assignModal.available_seats} seats available)
              </h4>
              <div className="max-h-48 overflow-y-auto space-y-1.5">
                {students.map((st) => {
                  const checked = studentPickIds.includes(st.id);
                  return (
                    <label key={st.id} className="flex items-center gap-2 text-xs p-2 rounded-lg hover:bg-white/70 dark:hover:bg-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setStudentPickIds((prev) =>
                            checked ? prev.filter((x) => x !== st.id) : [...prev, st.id]
                          )
                        }
                      />
                      <span className="font-semibold">{st.users?.name}</span>
                      <span className="text-slate-400">({st.student_code || st.class_grade})</span>
                    </label>
                  );
                })}
              </div>
              <button onClick={handleAssignStudents} disabled={studentPickIds.length === 0} className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer">
                Assign Selected ({studentPickIds.length})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
