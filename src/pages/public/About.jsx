import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Target, Award, ArrowRight, Loader2 } from 'lucide-react';
import PublicLayout from '../../components/PublicLayout';
import { api } from '../../api/client';

export default function About() {
  const [settings, setSettings] = useState(null);
  const [sections, setSections] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.allSettled([
      api.get('/api/admin/public/settings'),
      api.get('/api/admin/public/content?section_key=about'),
    ]).then(([sRes, cRes]) => {
      if (sRes.status === 'fulfilled' && sRes.value?.success) setSettings(sRes.value.data);
      if (cRes.status === 'fulfilled' && cRes.value?.success) setSections(cRes.value.data || []);
    }).finally(() => setLoading(false));
  }, []);

  return (
    <PublicLayout>
      <div className="max-w-6xl mx-auto px-6 py-16 space-y-12">
        <div className="text-center max-w-3xl mx-auto space-y-3">
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 bg-emerald-50 dark:bg-emerald-950 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800">About Our Academy</span>
          <h1 className="text-3xl sm:text-5xl font-black tracking-tight">{settings?.academy_name || 'Shri Rajlaxmi Royal Academy of Science'}</h1>
          <p className="text-slate-600 dark:text-slate-400 text-sm sm:text-base">{settings?.tagline || 'Dedicated coaching for JEE, NEET, and MHT-CET aspirants.'}</p>
        </div>

        {loading ? (
          <div className="py-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-emerald-600" /></div>
        ) : sections.length > 0 ? (
          <div className="grid md:grid-cols-2 gap-6">
            {sections.map((sec) => (
              <div key={sec.id} className="p-8 rounded-3xl bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 shadow-sm space-y-3">
                {sec.image_url && <img src={sec.image_url} alt={sec.title} className="w-full h-48 object-cover rounded-2xl mb-3" />}
                {sec.subtitle && <span className="text-xs font-bold text-emerald-600 uppercase">{sec.subtitle}</span>}
                <h2 className="text-xl font-bold">{sec.title}</h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">{sec.body}</p>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid md:grid-cols-3 gap-6">
            {[
              { icon: ShieldCheck, title: 'Academic Discipline', desc: 'Structured daily schedules, regular attendance monitoring, and transparent parent updates.' },
              { icon: Target, title: 'Exam-Focused Prep', desc: 'Synchronized Board, JEE, NEET, and MHT-CET instruction backed by continuous testing.' },
              { icon: Award, title: 'Personal Mentorship', desc: 'Dedicated faculty support with batch-wise performance reviews and doubt-solving sessions.' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="p-7 rounded-3xl bg-slate-50 dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 space-y-3">
                  <div className="p-3 bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 rounded-2xl inline-flex"><Icon className="w-6 h-6" /></div>
                  <h3 className="text-lg font-bold">{item.title}</h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400">{item.desc}</p>
                </div>
              );
            })}
          </div>
        )}

        <div className="text-center">
          <Link to="/admissions" className="inline-flex items-center gap-2 px-8 py-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl shadow-lg">
            Book Academic Consultation <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </PublicLayout>
  );
}
