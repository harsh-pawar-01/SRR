import React, { useState, useRef, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  ArrowRight, ShieldCheck, GraduationCap, Phone, Briefcase,
  UserCheck, Lock, Menu, X
} from 'lucide-react';
import ThemeToggle from './ThemeToggle';
import { api } from '../api/client';

const NAV_LINKS = [
  { to: '/about', label: 'About' },
  { to: '/courses', label: 'Courses' },
  { to: '/faculty', label: 'Faculty' },
  { to: '/halloffame', label: 'Results' },
  { to: '/gallery', label: 'Gallery' },
  { to: '/testimonials', label: 'Testimonials' },
  { to: '/contact', label: 'Contact' },
];

export default function PublicLayout({ children }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [isStaffMenuOpen, setIsStaffMenuOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [settings, setSettings] = useState(null);
  const logoMenuRef = useRef(null);

  useEffect(() => {
    api.get('/api/admin/public/settings')
      .then((res) => { if (res.success) setSettings(res.data); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    function handleClickOutside(event) {
      if (logoMenuRef.current && !logoMenuRef.current.contains(event.target)) {
        setIsStaffMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const academyName = settings?.academy_name || 'Shri Rajlaxmi Royal Academy of Science';
  const shortName = settings?.short_name || 'SRR';
  const tagline = settings?.tagline || 'JEE • NEET • CET';
  const phone = settings?.phone || '+91 98220 12345';
  const city = settings?.city || 'Vita & Sangli District';
  const announcement = settings?.announcement_text || 'Admissions Open for 11th & 12th Integrated Batches';

  return (
    <div className="min-h-screen bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans flex flex-col transition-colors duration-300">
      {/* Top Announcement Bar */}
      <div className="bg-emerald-600 dark:bg-emerald-950 dark:border-b dark:border-emerald-800/40 text-white dark:text-emerald-200 text-xs py-2 px-6 lg:px-16 flex flex-wrap justify-between items-center gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-100 dark:text-emerald-400" />
          <span>{announcement}</span>
        </div>
        <div className="flex items-center gap-6">
          <span className="flex items-center gap-1.5"><Phone className="w-3.5 h-3.5" /> Counseling: {phone}</span>
          <span className="hidden sm:inline">{city}</span>
        </div>
      </div>

      {/* Main Navigation Bar */}
      <nav className="sticky top-0 z-50 bg-white/95 dark:bg-slate-900/90 backdrop-blur-md border-b border-emerald-100 dark:border-slate-800 px-6 lg:px-16 py-3.5 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-3 relative" ref={logoMenuRef}>
          <button
            onClick={() => setIsStaffMenuOpen((v) => !v)}
            className="p-2.5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 rounded-xl text-white shadow-md shadow-emerald-500/20 cursor-pointer transition flex items-center justify-center group"
            title="Click logo for Staff Portals"
          >
            <GraduationCap className="w-6 h-6 group-hover:rotate-12 transition-transform duration-200" />
          </button>

          <Link to="/" className="flex flex-col">
            <span className="text-xl font-extrabold tracking-tight leading-none">{shortName}</span>
            <span className="text-[10px] tracking-widest uppercase font-semibold text-emerald-600 dark:text-emerald-400">{tagline}</span>
          </Link>

          {isStaffMenuOpen && (
            <div className="absolute top-14 left-0 w-60 bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-2xl shadow-2xl py-2 z-50">
              <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800 flex justify-between items-center">
                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Staff Portals</span>
                <span className="text-[9px] bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 rounded-full font-bold">Authorized</span>
              </div>
              <button onClick={() => { setIsStaffMenuOpen(false); navigate('/login/teacher'); }} className="w-full px-4 py-2.5 text-left text-xs font-semibold hover:bg-emerald-50 dark:hover:bg-slate-800 flex items-center gap-3 cursor-pointer">
                <div className="p-1.5 bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 rounded-lg"><Briefcase className="w-4 h-4" /></div>
                <div><p className="font-bold">Teacher Login</p><p className="text-[10px] text-slate-400 font-normal">Batches, Attendance & Marks</p></div>
              </button>
              <button onClick={() => { setIsStaffMenuOpen(false); navigate('/login/reception'); }} className="w-full px-4 py-2.5 text-left text-xs font-semibold hover:bg-emerald-50 dark:hover:bg-slate-800 flex items-center gap-3 cursor-pointer">
                <div className="p-1.5 bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 rounded-lg"><UserCheck className="w-4 h-4" /></div>
                <div><p className="font-bold">Reception Login</p><p className="text-[10px] text-slate-400 font-normal">Admissions & Office Desk</p></div>
              </button>
              <button onClick={() => { setIsStaffMenuOpen(false); navigate('/login/admin'); }} className="w-full px-4 py-2.5 text-left text-xs font-semibold hover:bg-emerald-50 dark:hover:bg-slate-800 flex items-center gap-3 cursor-pointer">
                <div className="p-1.5 bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 rounded-lg"><Lock className="w-4 h-4" /></div>
                <div><p className="font-bold">Admin Login</p><p className="text-[10px] text-slate-400 font-normal">Director &amp; Management</p></div>
              </button>
            </div>
          )}
        </div>

        <div className="hidden xl:flex items-center gap-6 text-sm font-semibold text-slate-700 dark:text-slate-300">
          {NAV_LINKS.map((l) => (
            <Link key={l.to} to={l.to} className={`hover:text-emerald-600 dark:hover:text-emerald-400 transition ${location.pathname === l.to ? 'text-emerald-600 dark:text-emerald-400' : ''}`}>
              {l.label}
            </Link>
          ))}
        </div>

        <div className="flex items-center gap-2.5">
          <ThemeToggle />
          <Link to="/login/student" className="hidden sm:flex px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-xl transition shadow-md shadow-emerald-600/20 items-center gap-2">
            <span>Student Login</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
          <button onClick={() => setMobileOpen((v) => !v)} className="xl:hidden p-2 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer">
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </nav>

      {mobileOpen && (
        <div className="xl:hidden bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-6 py-4 space-y-2 text-sm font-semibold">
          {NAV_LINKS.map((l) => (
            <Link key={l.to} to={l.to} onClick={() => setMobileOpen(false)} className="block py-2 hover:text-emerald-600">{l.label}</Link>
          ))}
          <Link to="/admissions" onClick={() => setMobileOpen(false)} className="block py-2 text-emerald-600">Admissions Inquiry</Link>
          <Link to="/login/student" onClick={() => setMobileOpen(false)} className="block py-2 text-emerald-700 font-bold">Student Login &rarr;</Link>
          <Link to="/login/teacher" onClick={() => setMobileOpen(false)} className="block py-2 text-slate-700 dark:text-slate-200 font-semibold">Teacher Login</Link>
          <Link to="/login/reception" onClick={() => setMobileOpen(false)} className="block py-2 text-slate-700 dark:text-slate-200 font-semibold">Reception Login</Link>
          <Link to="/login/admin" onClick={() => setMobileOpen(false)} className="block py-2 text-slate-700 dark:text-slate-200 font-semibold">Admin Login</Link>
        </div>
      )}

      <main className="flex-1">{children}</main>

      <footer className="border-t border-emerald-800 dark:border-slate-800 bg-emerald-950 dark:bg-slate-950 text-white px-6 lg:px-16 py-10 mt-12">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-center gap-6 text-xs text-emerald-200/80 dark:text-slate-400">
          <p>&copy; {new Date().getFullYear()} {academyName}. All rights reserved.</p>
          <div className="flex flex-wrap gap-4">
            <Link to="/about" className="hover:text-white transition">About</Link>
            <Link to="/courses" className="hover:text-white transition">Courses</Link>
            <Link to="/faculty" className="hover:text-white transition">Faculty</Link>
            <Link to="/admissions" className="hover:text-white transition">Admissions</Link>
            <Link to="/contact" className="hover:text-white transition">Contact</Link>
            <Link to="/login/student" className="hover:text-white transition font-bold text-emerald-400">Student Login</Link>
            <Link to="/login/teacher" className="hover:text-white transition font-semibold">Teacher Login</Link>
            <Link to="/login/reception" className="hover:text-white transition font-semibold">Reception Login</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
