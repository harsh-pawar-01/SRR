import React, { useState, useEffect, useCallback } from 'react';
import { FileText, Video, Download, ExternalLink, Loader2 } from 'lucide-react';
import { api } from '../../api/client';

export default function StudentMaterialsTab({ notify }) {
  const [materials, setMaterials] = useState([]);
  const [subjectFilter, setSubjectFilter] = useState('All');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/api/materials');
      if (res.success) setMaterials(res.data || []);
    } catch (err) {
      notify?.('error', err.message || 'Failed to load materials');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => { load(); }, [load]);

  const handleDownload = async (m) => {
    try {
      const res = await api.get(`/api/materials/${m.id}/download`);
      if (res.success && res.data?.url) {
        window.open(res.data.url, '_blank', 'noopener,noreferrer');
      } else {
        notify?.('error', 'Download link unavailable.');
      }
    } catch (err) {
      notify?.('error', err.message || 'Download failed');
    }
  };

  const subjects = [...new Set(materials.map((m) => m.subject_name))];
  const filtered = materials.filter((m) => subjectFilter === 'All' || m.subject_name === subjectFilter);

  return (
    <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 bg-emerald-50 dark:bg-emerald-950 px-3 py-1 rounded-full">Resource Library</span>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-2">Study Materials & Video Lectures</h2>
        </div>
        <select value={subjectFilter} onChange={(e) => setSubjectFilter(e.target.value)} className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold">
          <option value="All">All Subjects</option>
          {subjects.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      {loading ? <div className="py-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-emerald-600" /></div> :
        filtered.length === 0 ? <p className="text-sm text-slate-400 text-center py-10">No study materials uploaded for your batch yet.</p> : (
          <div className="grid sm:grid-cols-2 gap-4">
            {filtered.map((m) => (
              <div key={m.id} className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300">
                    {m.material_type === 'video_link' ? <Video className="w-3 h-3" /> : <FileText className="w-3 h-3" />}
                    {m.subject_name}
                  </span>
                  <h4 className="font-bold text-sm text-slate-900 dark:text-white">{m.title}</h4>
                  {m.description && <p className="text-xs text-slate-500">{m.description}</p>}
                  <p className="text-[11px] text-slate-400">By {m.uploaded_by_name || 'Faculty'} • {new Date(m.created_at).toLocaleDateString()}</p>
                </div>
                <button
                  onClick={() => handleDownload(m)}
                  className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {m.material_type === 'file' ? <><Download className="w-3.5 h-3.5" /> Download {m.file_name || 'File'}</> : <><ExternalLink className="w-3.5 h-3.5" /> Open Video / Link</>}
                </button>
              </div>
            ))}
          </div>
        )}
    </div>
  );
}
