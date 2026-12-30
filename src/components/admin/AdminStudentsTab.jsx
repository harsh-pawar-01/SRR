import React, { useState, useEffect, useCallback } from 'react';
import {
  Search, UserPlus, Edit3, Archive, RotateCcw, Eye, Upload, Trash2,
  FileText, FileSpreadsheet, X, Loader2, Camera, Download, CheckCircle2, Key, Power
} from 'lucide-react';
import { api } from '../../api/client';
import { ConfirmModal, StatusBadge, Pagination } from '../ConfirmModal';
import { exportToExcel, exportTableToPDF } from '../../utils/exportUtils';

const EMPTY_FORM = {
  name: '', username: '', password: '', mobileNo: '', email: '',
  parentName: '', parentMobNo: '', address: '', collegeName: '',
  classGrade: '11th', courseId: '', batchId: '', dob: '', gender: '',
  bloodGroup: '', emergencyContact: '', notes: '', initialTotalFee: '', feeDueDate: '',
};

export default function AdminStudentsTab({ notify }) {
  const [students, setStudents] = useState([]);
  const [courses, setCourses] = useState([]);
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState('');
  const [gradeFilter, setGradeFilter] = useState('All');
  const [courseFilter, setCourseFilter] = useState('All');
  const [batchFilter, setBatchFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('active');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const [profileModal, setProfileModal] = useState(null);
  const [docTitle, setDocTitle] = useState('');
  const [docType, setDocType] = useState('Aadhaar/ID');
  const [uploading, setUploading] = useState(false);
  const [confirmState, setConfirmState] = useState(null);
  const [pwModal, setPwModal] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);

  const loadMeta = useCallback(async () => {
    try {
      const [cRes, bRes] = await Promise.all([
        api.get('/api/academics/courses'),
        api.get('/api/academics/batches'),
      ]);
      if (cRes.success) setCourses(cRes.data || []);
      if (bRes.success) setBatches(bRes.data || []);
    } catch {
      // ignore if schema pending
    }
  }, []);

  const loadStudents = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: '15',
        status: statusFilter,
      });
      if (search.trim()) params.set('search', search.trim());
      if (gradeFilter !== 'All') params.set('class_grade', gradeFilter);
      if (courseFilter !== 'All') params.set('course_id', courseFilter);
      if (batchFilter !== 'All') params.set('batch_id', batchFilter);

      const res = await api.get(`/api/students?${params.toString()}`);
      if (res.success) {
        setStudents(res.data || []);
        setTotal(res.total || res.count || 0);
        setTotalPages(res.totalPages || 1);
      }
    } catch (err) {
      notify?.('error', err.message || 'Failed to load students');
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, search, gradeFilter, courseFilter, batchFilter, notify]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    loadStudents();
  }, [loadStudents]);

  const openAdd = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEdit = (s) => {
    setEditingId(s.id);
    setForm({
      name: s.users?.name || '',
      username: s.users?.username || '',
      password: '',
      mobileNo: s.mobile_no || '',
      email: s.users?.email || '',
      parentName: s.parent_name || '',
      parentMobNo: s.parent_mobile_no || '',
      address: s.address || '',
      collegeName: s.college_name || '',
      classGrade: s.class_grade || '11th',
      courseId: s.course_id || '',
      batchId: s.batch_id || '',
      dob: s.dob || '',
      gender: s.gender || '',
      bloodGroup: s.blood_group || '',
      emergencyContact: s.emergency_contact || '',
      notes: s.notes || '',
      initialTotalFee: '',
      feeDueDate: '',
    });
    setFormOpen(true);
  };

  const openProfile = async (s) => {
    try {
      const res = await api.get(`/api/students/${s.id}`);
      if (res.success) setProfileModal(res.data);
    } catch (err) {
      notify?.('error', err.message || 'Failed to load student profile');
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingId) {
        const payload = { ...form };
        delete payload.username;
        delete payload.initialTotalFee;
        delete payload.feeDueDate;
        if (!payload.password) delete payload.password;
        const res = await api.patch(`/api/students/${editingId}`, payload);
        if (res.success) {
          notify?.('success', 'Student profile updated.');
          setFormOpen(false);
          loadStudents();
        }
      } else {
        const payload = {
          ...form,
          initialTotalFee: form.initialTotalFee ? Number(form.initialTotalFee) : undefined,
          feeDueDate: form.feeDueDate || undefined,
        };
        const res = await api.post('/api/students/admit', payload);
        if (res.success) {
          notify?.('success', res.message || 'Student admitted.');
          setFormOpen(false);
          loadStudents();
        }
      }
    } catch (err) {
      notify?.('error', err.message || 'Failed to save student');
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async (student) => {
    try {
      const res = await api.delete(`/api/students/${student.id}`);
      if (res.success) {
        notify?.('success', res.message || 'Student archived.');
        setConfirmState(null);
        loadStudents();
      }
    } catch (err) {
      notify?.('error', err.message || 'Failed to archive student');
    }
  };

  const handleRestore = async (student) => {
    try {
      const res = await api.post(`/api/students/${student.id}/restore`);
      if (res.success) {
        notify?.('success', res.message || 'Student restored.');
        loadStudents();
      }
    } catch (err) {
      notify?.('error', err.message || 'Failed to restore student');
    }
  };

  const handleToggleActive = async (student) => {
    const currentlyActive = student.users?.is_active !== false;
    try {
      const res = await api.patch(`/api/students/${student.id}`, { is_active: !currentlyActive });
      if (res.success) {
        notify?.('success', `Student account ${currentlyActive ? 'deactivated' : 'activated'}.`);
        loadStudents();
      }
    } catch (err) {
      notify?.('error', err.message || 'Failed to update student account status');
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!pwModal || newPassword.length < 6) {
      notify?.('error', 'Password must be at least 6 characters.');
      return;
    }
    setPwSaving(true);
    try {
      const res = await api.patch(`/api/students/${pwModal.id}`, { password: newPassword });
      if (res.success) {
        notify?.('success', `Password reset for ${pwModal.users?.name || 'student'}.`);
        setPwModal(null);
        setNewPassword('');
      }
    } catch (err) {
      notify?.('error', err.message || 'Failed to reset student password');
    } finally {
      setPwSaving(false);
    }
  };

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !profileModal) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await api.upload(`/api/students/${profileModal.id}/photo`, fd);
      if (res.success) {
        setProfileModal((p) => ({ ...p, photo_url: res.data.photo_url, photo_path: res.data.photo_path }));
        notify?.('success', 'Photo uploaded.');
        loadStudents();
      }
    } catch (err) {
      notify?.('error', err.message || 'Photo upload failed');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleDocUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !profileModal) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('title', docTitle || file.name);
      fd.append('docType', docType);
      const res = await api.upload(`/api/students/${profileModal.id}/documents`, fd);
      if (res.success) {
        setDocTitle('');
        setProfileModal((p) => ({
          ...p,
          student_documents: [res.data, ...(p.student_documents || [])],
        }));
        notify?.('success', 'Document uploaded.');
      }
    } catch (err) {
      notify?.('error', err.message || 'Document upload failed');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleDeleteDoc = async (docId) => {
    if (!profileModal) return;
    try {
      await api.delete(`/api/students/${profileModal.id}/documents/${docId}`);
      setProfileModal((p) => ({
        ...p,
        student_documents: (p.student_documents || []).filter((d) => d.id !== docId),
      }));
      notify?.('success', 'Document deleted.');
    } catch (err) {
      notify?.('error', err.message || 'Delete failed');
    }
  };

  const handleExport = (format) => {
    if (format === 'excel') {
      exportToExcel(
        'students.xlsx',
        'Students',
        students.map((s) => ({
          StudentID: s.student_code || '-',
          Name: s.users?.name || '-',
          Username: s.users?.username || '-',
          Class: s.class_grade,
          Course: s.courses?.name || '-',
          Batch: s.batches?.name || '-',
          Mobile: s.mobile_no,
          Parent: s.parent_name,
          Status: s.is_archived ? 'Archived' : 'Active',
        }))
      );
    } else {
      exportTableToPDF(
        'students.pdf',
        'Student Directory',
        `Filter: ${statusFilter} | Showing ${students.length} of ${total}`,
        ['Student ID', 'Name', 'Class', 'Batch', 'Mobile', 'Parent', 'Status'],
        students.map((s) => [
          s.student_code || '-',
          s.users?.name || '-',
          s.class_grade,
          s.batches?.name || '-',
          s.mobile_no,
          s.parent_name,
          s.is_archived ? 'Archived' : 'Active',
        ])
      );
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/70 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800/60">
            Student Management ({total})
          </span>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-2">Students, Profiles & Documents</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">Add, edit, soft-archive, upload photos/documents, and assign courses & batches.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => handleExport('pdf')} className="px-3 py-2 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer">
            <FileText className="w-3.5 h-3.5" /> PDF
          </button>
          <button onClick={() => handleExport('excel')} className="px-3 py-2 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer">
            <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
          </button>
          <button onClick={openAdd} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm">
            <UserPlus className="w-4 h-4" /> Add Student
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search name, ID, phone, college..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="w-full pl-9 pr-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs focus:outline-none focus:border-emerald-500"
          />
        </div>
        <select value={gradeFilter} onChange={(e) => { setGradeFilter(e.target.value); setPage(1); }} className="px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold">
          <option value="All">All Classes</option>
          <option value="11th">11th Standard</option>
          <option value="12th">12th Standard</option>
        </select>
        <select value={courseFilter} onChange={(e) => { setCourseFilter(e.target.value); setPage(1); }} className="px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold">
          <option value="All">All Courses</option>
          {courses.map((c) => <option key={c.id} value={c.id}>{c.code} - {c.name}</option>)}
        </select>
        <select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold">
          <option value="active">Active Only</option>
          <option value="archived">Archived Only</option>
          <option value="all">All Students</option>
        </select>
        <select value={batchFilter} onChange={(e) => { setBatchFilter(e.target.value); setPage(1); }} className="px-3 py-2 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold sm:col-span-2 lg:col-span-2">
          <option value="All">All Batches</option>
          {batches.map((b) => <option key={b.id} value={b.id}>{b.code} — {b.name}</option>)}
        </select>
      </div>

      {/* Table */}
      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-600" /> Loading students...
        </div>
      ) : students.length === 0 ? (
        <div className="py-12 text-center text-sm text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-200 dark:border-slate-700">
          No students match your filters.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-400 uppercase font-bold">
                <th className="py-3 px-2">Student</th>
                <th className="py-3 px-2">Unique ID</th>
                <th className="py-3 px-2">Course / Batch</th>
                <th className="py-3 px-2">Contact</th>
                <th className="py-3 px-2">Status</th>
                <th className="py-3 px-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {students.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-2">
                    <div className="flex items-center gap-2.5">
                      {s.photo_url ? (
                        <img src={s.photo_url} alt={s.users?.name} className="w-8 h-8 rounded-full object-cover border border-emerald-300" />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-bold flex items-center justify-center">
                          {(s.users?.name || 'S').charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <p className="font-bold text-slate-900 dark:text-white">{s.users?.name}</p>
                        <p className="text-[11px] text-slate-400">{s.class_grade} • {s.college_name}</p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-2 font-mono font-bold text-emerald-700 dark:text-emerald-400">{s.student_code || s.users?.username}</td>
                  <td className="py-3 px-2">
                    <p className="font-semibold text-slate-700 dark:text-slate-200">{s.courses?.code || 'Unassigned'}</p>
                    <p className="text-[11px] text-slate-400">{s.batches?.name || 'No batch'}</p>
                  </td>
                  <td className="py-3 px-2 text-slate-600 dark:text-slate-300">
                    <p>{s.mobile_no}</p>
                    <p className="text-[11px] text-slate-400">Parent: {s.parent_name}</p>
                  </td>
                  <td className="py-3 px-2">
                    <StatusBadge
                      status={
                        s.is_archived
                          ? 'Archived'
                          : s.users?.is_active === false
                          ? 'Inactive'
                          : 'Active'
                      }
                    />
                  </td>
                  <td className="py-3 px-2">
                    <div className="flex items-center justify-end gap-1.5">
                      <button onClick={() => openProfile(s)} title="View Profile & Docs" className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-100 text-slate-700 dark:text-slate-200 cursor-pointer">
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => openEdit(s)} title="Edit" className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-100 text-blue-700 dark:text-blue-300 cursor-pointer">
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => { setPwModal(s); setNewPassword(''); }}
                        title="Reset Password"
                        className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-amber-100 text-amber-700 dark:text-amber-300 cursor-pointer"
                      >
                        <Key className="w-3.5 h-3.5" />
                      </button>
                      {!s.is_archived && (
                        <button
                          onClick={() => handleToggleActive(s)}
                          title={s.users?.is_active === false ? 'Activate Account' : 'Deactivate Account'}
                          className={`px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer ${
                            s.users?.is_active === false
                              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                              : 'bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                          }`}
                        >
                          <Power className="w-3 h-3" />
                          {s.users?.is_active === false ? 'Activate' : 'Deactivate'}
                        </button>
                      )}
                      {s.is_archived ? (
                        <button onClick={() => handleRestore(s)} title="Restore" className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 cursor-pointer">
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <button onClick={() => setConfirmState(s)} title="Archive" className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300 cursor-pointer">
                          <Archive className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />

      {/* Add/Edit Student Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-700 rounded-3xl max-w-3xl w-full p-6 sm:p-8 shadow-2xl my-8 max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-center pb-4 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">{editingId ? 'Edit Student Record' : 'Admit New Student'}</h3>
              <button onClick={() => setFormOpen(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleSave} className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-5">
              <input required placeholder="Full Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
              {!editingId && (
                <input required placeholder="Portal Username *" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
              )}
              <input type="password" required={!editingId} placeholder={editingId ? 'New Password (optional)' : 'Password (min 6) *'} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
              <input required placeholder="Student Mobile *" value={form.mobileNo} onChange={(e) => setForm({ ...form, mobileNo: e.target.value })} className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
              <input type="email" placeholder="Email (optional)" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
              <input required placeholder="Parent Name *" value={form.parentName} onChange={(e) => setForm({ ...form, parentName: e.target.value })} className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
              <input required placeholder="Parent Mobile *" value={form.parentMobNo} onChange={(e) => setForm({ ...form, parentMobNo: e.target.value })} className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
              <input required placeholder="College / School *" value={form.collegeName} onChange={(e) => setForm({ ...form, collegeName: e.target.value })} className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
              <select value={form.classGrade} onChange={(e) => setForm({ ...form, classGrade: e.target.value })} className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold">
                <option value="11th">11th Standard</option>
                <option value="12th">12th Standard</option>
              </select>
              <select value={form.courseId} onChange={(e) => setForm({ ...form, courseId: e.target.value })} className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold">
                <option value="">Assign Course (optional)</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select value={form.batchId} onChange={(e) => setForm({ ...form, batchId: e.target.value })} className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold">
                <option value="">Assign Batch (optional)</option>
                {batches.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.available_seats} seats left)</option>)}
              </select>
              <input type="date" placeholder="DOB" value={form.dob} onChange={(e) => setForm({ ...form, dob: e.target.value })} className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
              <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })} className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs">
                <option value="">Gender</option>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
              <input placeholder="Blood Group (e.g. O+)" value={form.bloodGroup} onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })} className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
              <input placeholder="Emergency Contact" value={form.emergencyContact} onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })} className="px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
              <input required placeholder="Residential Address *" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="sm:col-span-2 lg:col-span-3 px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
              {!editingId && (
                <>
                  <input type="number" placeholder="Initial Course Fee (₹)" value={form.initialTotalFee} onChange={(e) => setForm({ ...form, initialTotalFee: e.target.value })} className="px-3 py-2.5 bg-emerald-50/50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs" />
                  <input type="date" placeholder="Fee Due Date" value={form.feeDueDate} onChange={(e) => setForm({ ...form, feeDueDate: e.target.value })} className="px-3 py-2.5 bg-emerald-50/50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs" />
                </>
              )}
              <textarea placeholder="Notes / Remarks" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="sm:col-span-2 lg:col-span-3 px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
              <div className="sm:col-span-2 lg:col-span-3 flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-bold cursor-pointer">Cancel</button>
                <button type="submit" disabled={saving} className="px-6 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                  {editingId ? 'Save Changes' : 'Admit Student'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Profile & Documents Modal */}
      {profileModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-700 rounded-3xl max-w-2xl w-full p-6 sm:p-8 shadow-2xl max-h-[92vh] overflow-y-auto space-y-5">
            <div className="flex justify-between items-start">
              <div className="flex items-center gap-4">
                <div className="relative">
                  {profileModal.photo_url ? (
                    <img src={profileModal.photo_url} alt={profileModal.users?.name} className="w-16 h-16 rounded-2xl object-cover border-2 border-emerald-500" />
                  ) : (
                    <div className="w-16 h-16 rounded-2xl bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-black text-2xl flex items-center justify-center">
                      {(profileModal.users?.name || 'S').charAt(0)}
                    </div>
                  )}
                  <label className="absolute -bottom-1 -right-1 p-1.5 bg-emerald-600 text-white rounded-full cursor-pointer hover:bg-emerald-700">
                    <Camera className="w-3 h-3" />
                    <input type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} disabled={uploading} />
                  </label>
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">{profileModal.users?.name}</h3>
                  <p className="text-xs font-mono text-emerald-600 dark:text-emerald-400 font-bold">{profileModal.student_code || profileModal.users?.username}</p>
                  <p className="text-xs text-slate-500">{profileModal.class_grade} • {profileModal.courses?.name || 'No Course'} • {profileModal.batches?.name || 'No Batch'}</p>
                </div>
              </div>
              <button onClick={() => setProfileModal(null)} className="text-slate-400 hover:text-slate-600 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <div><span className="text-slate-400 block">Mobile</span><span className="font-semibold">{profileModal.mobile_no}</span></div>
              <div><span className="text-slate-400 block">Parent</span><span className="font-semibold">{profileModal.parent_name} ({profileModal.parent_mobile_no})</span></div>
              <div><span className="text-slate-400 block">College</span><span className="font-semibold">{profileModal.college_name}</span></div>
              <div><span className="text-slate-400 block">DOB / Gender</span><span className="font-semibold">{profileModal.dob || '-'} / {profileModal.gender || '-'}</span></div>
              <div className="col-span-2"><span className="text-slate-400 block">Address</span><span className="font-semibold">{profileModal.address}</span></div>
            </div>

            {/* Documents Upload */}
            <div className="space-y-3">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">Student Documents</h4>
              <div className="flex flex-wrap gap-2 items-center">
                <input placeholder="Document title" value={docTitle} onChange={(e) => setDocTitle(e.target.value)} className="flex-1 min-w-[140px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
                <select value={docType} onChange={(e) => setDocType(e.target.value)} className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs">
                  {['Aadhaar/ID', 'Marksheet', 'Transfer Certificate', 'Birth Certificate', 'Admission Form', 'Other'].map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
                <label className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" /> {uploading ? 'Uploading...' : 'Upload'}
                  <input type="file" className="hidden" onChange={handleDocUpload} disabled={uploading} />
                </label>
              </div>
              {(profileModal.student_documents || []).length === 0 ? (
                <p className="text-xs text-slate-400 py-3">No documents uploaded yet.</p>
              ) : (
                <div className="space-y-2">
                  {profileModal.student_documents.map((d) => (
                    <div key={d.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-bold text-slate-800 dark:text-white">{d.title}</p>
                        <p className="text-[11px] text-slate-400">{d.doc_type} • {d.file_name}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        {d.download_url && (
                          <a href={d.download_url} target="_blank" rel="noreferrer" className="p-1.5 bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 rounded-lg">
                            <Download className="w-3.5 h-3.5" />
                          </a>
                        )}
                        <button onClick={() => handleDeleteDoc(d.id)} className="p-1.5 bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 rounded-lg cursor-pointer">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {pwModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleResetPassword} className="bg-white dark:bg-slate-900 rounded-3xl max-w-sm w-full p-6 shadow-2xl space-y-4 border border-emerald-200 dark:border-slate-700">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-slate-900 dark:text-white">Reset Student Password</h3>
              <button type="button" onClick={() => setPwModal(null)} className="text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <p className="text-xs text-slate-500">Set a new password for <strong>{pwModal.users?.name}</strong> (@{pwModal.users?.username}).</p>
            <input type="password" required minLength={6} placeholder="New password (min 6 chars)" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPwModal(null)} className="px-4 py-2 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-bold cursor-pointer">Cancel</button>
              <button type="submit" disabled={pwSaving} className="px-5 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50">
                {pwSaving ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmState)}
        title="Archive Student"
        message={`Archive "${confirmState?.users?.name}"? Their account will be deactivated, and all marks, attendance, and fee history will be safely preserved.`}
        confirmText="Archive Student"
        onConfirm={() => handleArchive(confirmState)}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
}
