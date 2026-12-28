import React, { useState, useEffect } from 'react';
import { Image, X, Loader2 } from 'lucide-react';
import PublicLayout from '../../components/PublicLayout';
import { api } from '../../api/client';

export default function Gallery() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    api.get('/api/admin/public/content?section_key=gallery')
      .then((res) => { if (res.success) setItems(res.data || []); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <PublicLayout>
      <div className="max-w-7xl mx-auto px-6 py-16 space-y-10">
        <div className="text-center max-w-2xl mx-auto space-y-3">
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 bg-emerald-50 dark:bg-emerald-950 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800 inline-flex items-center gap-1.5"><Image className="w-3.5 h-3.5" /> Campus Life</span>
          <h1 className="text-3xl sm:text-5xl font-black tracking-tight">Photo Gallery</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">Events, classrooms, labs, and celebration highlights managed via our CMS.</p>
        </div>

        {loading ? (
          <div className="py-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-emerald-600" /></div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center bg-slate-50 dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 text-sm text-slate-500">
            No gallery photos published yet. Admins can add images under Settings &amp; CMS &rarr; Website Content CMS (section: <code>gallery</code>).
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {items.map((item) => (
              <button key={item.id} onClick={() => setPreview(item)} className="text-left group bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden shadow-sm hover:border-emerald-400 transition cursor-pointer">
                {item.image_url ? (
                  <img src={item.image_url} alt={item.title} className="w-full h-56 object-cover group-hover:scale-105 transition duration-300" />
                ) : (
                  <div className="w-full h-56 bg-emerald-50 dark:bg-emerald-950/40 flex items-center justify-center text-emerald-400"><Image className="w-10 h-10" /></div>
                )}
                <div className="p-4">
                  <h3 className="font-bold text-sm">{item.title}</h3>
                  {item.subtitle && <p className="text-xs text-slate-500 mt-0.5">{item.subtitle}</p>}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {preview && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4" onClick={() => setPreview(null)}>
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-3xl w-full p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center px-2">
              <h3 className="font-bold">{preview.title}</h3>
              <button onClick={() => setPreview(null)} className="text-slate-400 hover:text-white cursor-pointer"><X className="w-5 h-5" /></button>
            </div>
            {preview.image_url && <img src={preview.image_url} alt={preview.title} className="w-full max-h-[70vh] object-contain rounded-2xl" />}
            {preview.body && <p className="text-xs text-slate-500 px-2">{preview.body}</p>}
          </div>
        </div>
      )}
    </PublicLayout>
  );
}
