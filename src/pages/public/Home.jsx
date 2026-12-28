import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Calendar, CheckCircle2, Loader2 } from 'lucide-react';
import PublicLayout from '../../components/PublicLayout';
import { api } from '../../api/client';

export default function Home() {
  const [settings, setSettings] = useState(null);
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.allSettled([
      api.get('/api/admin/public/settings'),
      api.get('/api/academics/courses'),
    ]).then(([sRes, cRes]) => {
      if (sRes.status === 'fulfilled' && sRes.value?.success) setSettings(sRes.value.data);
      if (cRes.status === 'fulfilled' && cRes.value?.success) setCourses((cRes.value.data || []).slice(0, 3));
    }).finally(() => setLoading(false));
  }, []);

  return (
    <PublicLayout>
      {/* Hero Header Section */}
      <header className="relative bg-gradient-to-b from-emerald-50/60 via-white to-white dark:from-slate-900/70 dark:via-slate-950 dark:to-slate-950 px-6 lg:px-16 py-20 text-center">
        <span className="px-4 py-1.5 rounded-full bg-emerald-100/80 dark:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300 text-xs font-bold uppercase tracking-wider inline-block mb-6 shadow-xs">
          Academic Excellence Redefined
        </span>
        <h1 className="text-4xl sm:text-6xl font-black text-slate-900 dark:text-white tracking-tight max-w-4xl mx-auto leading-tight">
          {settings?.academy_name || 'Shri Rajlaxmi Royal Academy Of Science Vita'}
        </h1>
        <p className="mt-4 text-slate-600 dark:text-slate-400 max-w-2xl mx-auto text-base sm:text-lg">
          Empowering future doctors and engineers with structured coaching for JEE, NEET, and MHT-CET in {settings?.city || 'Vita & Sangli District'}.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-4">
          <Link to="/admissions" className="px-8 py-4 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-2xl shadow-lg shadow-emerald-600/25 transition flex items-center gap-2">
            <Calendar className="w-5 h-5" /> Book Consultation <ArrowRight className="w-5 h-5" />
          </Link>
          <Link to="/halloffame" className="px-8 py-4 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-slate-800 border border-emerald-200 dark:border-slate-800 text-emerald-800 dark:text-emerald-300 font-semibold rounded-2xl shadow-xs transition flex items-center gap-2">
            View Hall of Fame &rarr;
          </Link>
        </div>
      </header>

      {/* Featured Courses from DB */}
      <section className="px-6 lg:px-16 py-20 max-w-7xl mx-auto">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/70 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800/60">
            Curriculum & Batches
          </span>
          <h2 className="text-3xl font-bold text-slate-900 dark:text-white mt-3">Specialized Academic Programs</h2>
        </div>

        {loading ? (
          <div className="py-10 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-emerald-600" /></div>
        ) : courses.length === 0 ? (
          <p className="text-center text-sm text-slate-500">Explore our upcoming programs on the <Link to="/courses" className="text-emerald-600 font-bold hover:underline">Courses</Link> page.</p>
        ) : (
          <div className="grid md:grid-cols-3 gap-8">
            {courses.map((course) => (
              <div key={course.id} className="bg-white dark:bg-slate-900/80 border border-emerald-100 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-500/50 p-8 rounded-3xl shadow-sm transition flex flex-col justify-between">
                <div>
                  <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/80 px-3 py-1 rounded-md inline-block mb-4">
                    {course.code}
                  </span>
                  <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-3">{course.name}</h3>
                  <p className="text-slate-600 dark:text-slate-300 text-sm leading-relaxed mb-6">{course.description || 'Structured entrance exam and board preparation.'}</p>
                  <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 font-semibold">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>{course.duration_months} Months • Fee ₹{Number(course.base_fee).toLocaleString()}</span>
                  </div>
                </div>
                <div className="pt-6 mt-6 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <Link to="/courses" className="text-xs font-semibold text-slate-500 hover:text-emerald-600">Details</Link>
                  <Link to="/admissions" className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline">Apply Now &rarr;</Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </PublicLayout>
  );
}
