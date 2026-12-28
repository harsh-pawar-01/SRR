import React, { useState, useEffect, useCallback } from 'react';
import {
  Search, Eye, Edit3, Upload, Download, Trash2, IdCard, Printer,
  Users, Loader2, X, Camera, Save
} from 'lucide-react';
import { api } from '../../api/client';
import { exportStudentIdCardPDF, exportAdmissionFormPDF } from '../../utils/exportUtils';

export default function ReceptionStudentsTab({ notify }) {
  const [students, setStudents] = useState([]);
  const [batches, setBatches] = useState([]);
  const [settings, setSettings] = useState(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState(null);
  const [editModal, setEditModal] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [docTitle, setDocTitle] = useState('');
  const [docType, setDocType] = useState('Aadhaar/ID');
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [sRes, bRes, setRes] = await Promise.allSettled([
        api.get(`/api/students?status=active&limit=200${search.trim() ? `&search=${encodeURIComponent(search.trim())}` : ''}`),
        api.get('/api/academics/batches'),
        api.get('/api/admin/public/settings'),
      ]);
      if (sRes.status === 'fulfilled' && sRes.value?.success) setStudents(sRes.value.data || []);
      if (bRes.status === 'fulfilled' && bRes.value?.success) setBatches(bRes.value.data || []);
      if (setRes.status === 'fulfilled' && setRes.value?.success) setSettings(setRes.value.data);
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setLoading(false);
    }
  }, [search, notify]);

  useEffect(() => { load(); }, [load]);

  const openProfile = async (s) => {
    try {
      const res = await api.get(`/api/students/${s.id}`);
      if (res.success) setProfile(res.data);
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const saveContact = async (e) => {
    e.preventDefault();
    if (!editModal) return;
    try {
      const res = await api.patch(`/api/students/${editModal.id}`, editForm);
      if (res.success) {
        notify?.('success', 'Student contact details updated.');
        setEditModal(null);
        load();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const uploadPhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !profile) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await api.upload(`/api/students/${profile.id}/photo`, fd);
      if (res.success) {
        setProfile((p) => ({ ...p, photo_url: res.data.photo_url }));
        notify?.('success', 'Photo uploaded.');
        load();
      }
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const uploadDoc = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !profile) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('title', docTitle || file.name);
      fd.append('docType', docType);
      const res = await api.upload(`/api/students/${profile.id}/documents`, fd);
      if (res.success) {
        setDocTitle('');
        setProfile((p) => ({ ...p, student_documents: [res.data, ...(p.student_documents || [])] }));
        notify?.('success', 'Document uploaded.');
      }
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const deleteDoc = async (docId) => {
    if (!profile) return;
    try {
      await api.delete(`/api/students/${profile.id}/documents/${docId}`);
      setProfile((p) => ({ ...p, student_documents: (p.student_documents || []).filter((d) => d.id !== docId) }));
      notify?.('success', 'Document removed.');
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  return (
    <div className="space-y-6">
      {/* Batch Availability */}
      <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 shadow-sm space-y-3">
        <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2"><Users className="w-4 h-4 text-emerald-600" /> Batch Seat Availability</h3>
        {batches.length === 0 ? <p className="text-xs text-slate-400">No active batches configured yet.</p> : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {batches.map((b) => (
              <div key={b.id} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs">
                <span className="font-mono text-[10px] font-bold text-emerald-600">{b.code}</span>
                <p className="font-bold text-slate-900 dark:text-white">{b.name}</p>
                <p className="text-slate-500">{b.timings || 'Timings TBD'} • {b.classroom || '-'}</p>
                <p className={`font-bold mt-1 ${b.available_seats > 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                  {b.enrolled_count}/{b.capacity} enrolled ({b.available_seats} seats left)
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Student Search & Directory */}
      <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">Students, Documents, ID Cards & Forms</h2>
            <p className="text-xs text-slate-500">Search profiles, update contact info, upload documents, and print ID cards or admission forms.</p>
          </div>
          <div className="relative w-64">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <input placeholder="Search name, ID, phone..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
          </div>
        </div>

        {loading ? <div className="py-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-emerald-600" /></div> :
          students.length === 0 ? <p className="text-sm text-slate-400 text-center py-8">No students found.</p> : (
            <div className="space-y-2.5">
              {students.map((s) => (
                <div key={s.id} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-bold text-sm text-slate-900 dark:text-white">{s.users?.name} <span className="font-mono text-[11px] text-emerald-600 ml-1">{s.student_code}</span></p>
                    <p className="text-slate-500">{s.class_grade} • {s.batches?.name || 'No batch'} • Mob: {s.mobile_no} • Parent: {s.parent_name} ({s.parent_mobile_no})</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button onClick={() => openProfile(s)} className="px-2.5 py-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg font-bold flex items-center gap-1 cursor-pointer"><Eye className="w-3.5 h-3.5" /> Profile / Docs</button>
                    <button onClick={() => { setEditModal(s); setEditForm({ mobileNo: s.mobile_no, parentName: s.parent_name, parentMobNo: s.parent_mobile_no, address: s.address, email: s.users?.email || '', collegeName: s.college_name }); }} className="px-2.5 py-1.5 bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border border-blue-200 rounded-lg font-bold flex items-center gap-1 cursor-pointer"><Edit3 className="w-3.5 h-3.5" /> Edit Contact</button>
                    <button onClick={() => exportStudentIdCardPDF(s, settings)} className="px-2.5 py-1.5 bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 rounded-lg font-bold flex items-center gap-1 cursor-pointer"><IdCard className="w-3.5 h-3.5" /> ID Card</button>
                    <button onClick={() => exportAdmissionFormPDF(s, settings)} className="px-2.5 py-1.5 bg-purple-50 dark:bg-purple-950 text-purple-700 dark:text-purple-300 border border-purple-200 rounded-lg font-bold flex items-center gap-1 cursor-pointer"><Printer className="w-3.5 h-3.5" /> Admission Form</button>
                  </div>
                </div>
              ))}
            </div>
          )}
      </div>

      {/* Edit Contact Modal */}
      {editModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={saveContact} className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-3 border border-emerald-100 dark:border-slate-700 text-xs">
            <div className="flex justify-between items-center"><h3 className="font-bold text-sm">Update Contact — {editModal.users?.name}</h3><button type="button" onClick={() => setEditModal(null)} className="text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button></div>
            <input required placeholder="Student Mobile" value={editForm.mobileNo} onChange={(e) => setEditForm({ ...editForm, mobileNo: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
            <input required placeholder="Parent Name" value={editForm.parentName} onChange={(e) => setEditForm({ ...editForm, parentName: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
            <input required placeholder="Parent Mobile" value={editForm.parentMobNo} onChange={(e) => setEditForm({ ...editForm, parentMobNo: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
            <input type="email" placeholder="Email" value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
            <input required placeholder="College" value={editForm.collegeName} onChange={(e) => setEditForm({ ...editForm, collegeName: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
            <input required placeholder="Address" value={editForm.address} onChange={(e) => setEditForm({ ...editForm, address: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" />
            <button type="submit" className="w-full py-2.5 bg-emerald-600 text-white rounded-xl font-bold flex items-center justify-center gap-1 cursor-pointer"><Save className="w-3.5 h-3.5" /> Save Changes</button>
          </form>
        </div>
      )}

      {/* Profile & Documents Modal */}
      {profile && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-2xl w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto border border-emerald-100 dark:border-slate-700">
            <div className="flex justify-between items-start">
              <div className="flex items-center gap-3">
                <div className="relative">
                  {profile.photo_url ? <img src={profile.photo_url} alt={profile.users?.name || 'Student photo'} className="w-16 h-16 rounded-2xl object-cover border-2 border-emerald-500" /> : <div className="w-16 h-16 rounded-2xl bg-emerald-100 dark:bg-emerald-950 text-emerald-700 font-black text-2xl flex items-center justify-center">{(profile.users?.name || 'S').charAt(0)}</div>}
                  <label className="absolute -bottom-1 -right-1 p-1.5 bg-emerald-600 text-white rounded-full cursor-pointer"><Camera className="w-3 h-3" /><input type="file" accept="image/*" className="hidden" onChange={uploadPhoto} disabled={uploading} /></label>
                </div>
                <div>
                  <h3 className="font-bold text-lg">{profile.users?.name}</h3>
                  <p className="text-xs font-mono text-emerald-600">{profile.student_code}</p>
                </div>
              </div>
              <button onClick={() => setProfile(null)} className="text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => exportStudentIdCardPDF(profile, settings)} className="px-3 py-1.5 bg-emerald-600 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"><IdCard className="w-3.5 h-3.5" /> Download ID Card</button>
              <button onClick={() => exportAdmissionFormPDF(profile, settings)} className="px-3 py-1.5 bg-purple-600 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"><Printer className="w-3.5 h-3.5" /> Print Admission Form</button>
            </div>
            <div className="space-y-2.5 border-t border-slate-200 dark:border-slate-700 pt-4">
              <h4 className="text-xs font-bold uppercase text-slate-500">Documents</h4>
              <div className="flex flex-wrap gap-2">
                <input placeholder="Document title" value={docTitle} onChange={(e) => setDocTitle(e.target.value)} className="flex-1 min-w-[140px] px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
                <select value={docType} onChange={(e) => setDocType(e.target.value)} className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs">
                  {['Aadhaar/ID', 'Marksheet', 'Transfer Certificate', 'Birth Certificate', 'Admission Form', 'Other'].map((t) => <option key={t}>{t}</option>)}
                </select>
                <label className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"><Upload className="w-3.5 h-3.5" /> {uploading ? '...' : 'Upload'}<input type="file" className="hidden" onChange={uploadDoc} disabled={uploading} /></label>
              </div>
              {(profile.student_documents || []).map((d) => (
                <div key={d.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex justify-between items-center text-xs">
                  <div><strong>{d.title}</strong><span className="block text-[11px] text-slate-400">{d.doc_type} • {d.file_name}</span></div>
                  <div className="flex gap-2">
                    {d.download_url && <a href={d.download_url} target="_blank" rel="noreferrer" className="p-1.5 bg-emerald-100 text-emerald-700 rounded-lg"><Download className="w-3.5 h-3.5" /></a>}
                    <button onClick={() => deleteDoc(d.id)} className="p-1.5 bg-rose-100 text-rose-700 rounded-lg cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
