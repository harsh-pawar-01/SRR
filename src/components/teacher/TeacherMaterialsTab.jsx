import React, { useState, useEffect, useCallback } from 'react';
import { FileText, Video, Upload, Trash2, ExternalLink, Download, Loader2 } from 'lucide-react';
import { api } from '../../api/client';

export default function TeacherMaterialsTab({ activeSubject, notify }) {
  const [materials, setMaterials] = useState([]);
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [file, setFile] = useState(null);
  const [form, setForm] = useState({
    title: '', description: '', material_type: 'file', batch_id: '', class_grade: '11th', external_url: '',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [mRes, bRes] = await Promise.allSettled([
        api.get('/api/materials'),
        api.get('/api/academics/batches'),
      ]);
      if (mRes.status === 'fulfilled' && mRes.value?.success) setMaterials(mRes.value.data || []);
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

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('title', form.title);
      fd.append('description', form.description);
      fd.append('material_type', form.material_type);
      fd.append('subject_name', activeSubject);
      fd.append('class_grade', form.class_grade);
      if (form.batch_id) fd.append('batch_id', form.batch_id);
      if (form.material_type === 'file') {
        if (!file) {
          notify?.('error', 'Please select a file to upload.');
          setSubmitting(false);
          return;
        }
        fd.append('file', file);
      } else {
        fd.append('external_url', form.external_url);
      }

      const res = await api.upload('/api/materials', fd);
      if (res.success) {
        notify?.('success', 'Study material published!');
        setForm({ ...form, title: '', description: '', external_url: '' });
        setFile(null);
        loadAll();
      }
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const remove = async (id) => {
    try {
      await api.delete(`/api/materials/${id}`);
      setMaterials((prev) => prev.filter((m) => m.id !== id));
      notify?.('success', 'Material removed.');
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
      <div>
        <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/70 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800/60">
          Resource Library • {activeSubject}
        </span>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-2">Upload Study Materials & Video Links</h2>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3 p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
        <div className="grid sm:grid-cols-3 gap-3">
          <input required placeholder="Title (e.g. Rotational Dynamics Notes) *" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="sm:col-span-2 px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-semibold" />
          <select value={form.material_type} onChange={(e) => setForm({ ...form, material_type: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-semibold">
            <option value="file">File Upload (PDF/DOC/Image)</option>
            <option value="video_link">Video Lecture Link</option>
            <option value="link">External Resource Link</option>
          </select>
          <select value={form.batch_id} onChange={(e) => setForm({ ...form, batch_id: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs">
            <option value="">All My Students (General)</option>
            {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <select value={form.class_grade} onChange={(e) => setForm({ ...form, class_grade: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs">
            <option value="11th">11th Standard</option>
            <option value="12th">12th Standard</option>
          </select>
          {form.material_type === 'file' ? (
            <input key="material-file" type="file" onChange={(e) => setFile(e.target.files?.[0] || null)} className="px-3 py-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
          ) : (
            <input key="material-url" required type="url" placeholder="https://youtube.com/..." value={form.external_url || ''} onChange={(e) => setForm({ ...form, external_url: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
          )}
        </div>
        <textarea rows={2} placeholder="Short description or study instructions" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
        <button type="submit" disabled={submitting} className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer">
          {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />} Publish Material
        </button>
      </form>

      {loading ? <div className="py-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-emerald-600" /></div> :
        materials.length === 0 ? <p className="text-sm text-slate-400 text-center py-8">No study materials uploaded yet.</p> : (
          <div className="grid sm:grid-cols-2 gap-4">
            {materials.map((m) => (
              <div key={m.id} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300">
                      {m.material_type === 'video_link' ? <Video className="w-3 h-3" /> : <FileText className="w-3 h-3" />}
                      {m.subject_name} • {m.class_grade || 'All'}
                    </span>
                    <button onClick={() => remove(m.id)} className="text-slate-400 hover:text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                  <h4 className="font-bold text-sm text-slate-900 dark:text-white mt-2">{m.title}</h4>
                  {m.description && <p className="text-xs text-slate-500 mt-0.5">{m.description}</p>}
                  <p className="text-[11px] text-slate-400 mt-1">Batch: {m.batches?.name || 'All'} • {new Date(m.created_at).toLocaleDateString()}</p>
                </div>
                {m.download_url && (
                  <a href={m.download_url} target="_blank" rel="noreferrer" className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5">
                    {m.material_type === 'file' ? <><Download className="w-3.5 h-3.5" /> Download File</> : <><ExternalLink className="w-3.5 h-3.5" /> Open Link</>}
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
    </div>
  );
}
