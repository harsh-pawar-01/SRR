import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { GraduationCap, ArrowLeft, Key, Lock, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import ThemeToggle from '../../components/ThemeToggle';
import { api } from '../../api/client';

export default function ForgotPassword() {
  const [searchParams] = useSearchParams();
  const rawRole = searchParams.get('role');
  const backRole = ['student', 'teacher', 'reception', 'receptionist', 'admin'].includes(rawRole)
    ? (rawRole === 'receptionist' ? 'reception' : rawRole)
    : 'student';
  const loginPath = `/login/${backRole}`;
  const initialToken = searchParams.get('token') || '';
  const [mode, setMode] = useState(initialToken ? 'reset' : 'request');
  const [identifier, setIdentifier] = useState('');
  const [token, setToken] = useState(initialToken);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const handleRequest = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    setLoading(true);
    try {
      const res = await api.post('/api/auth/forgot-password', { identifier });
      setMessage(res.message || 'Password reset request submitted.');
    } catch (err) {
      setError(err.message || 'Could not submit reset request.');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.post('/api/auth/reset-password', { token, newPassword });
      setMessage(res.message || 'Password reset successfully.');
      setToken('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(err.message || 'Password reset failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col justify-between transition-colors duration-300">
      <nav className="bg-white/95 dark:bg-slate-900/90 border-b border-emerald-100 dark:border-slate-800 px-6 lg:px-16 py-4 flex items-center justify-between shadow-sm">
        <Link to="/" className="flex items-center gap-3">
          <div className="p-2.5 bg-emerald-600 rounded-xl text-white"><GraduationCap className="w-6 h-6" /></div>
          <span className="text-xl font-extrabold">SRR</span>
        </Link>
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <Link to={loginPath} className="px-4 py-2 bg-emerald-50 dark:bg-slate-800 border border-emerald-200 dark:border-slate-700 text-emerald-700 dark:text-emerald-300 text-xs font-bold rounded-xl flex items-center gap-1.5">
            <ArrowLeft className="w-4 h-4" /> Back to Login
          </Link>
        </div>
      </nav>

      <main className="max-w-md w-full mx-auto px-6 py-12">
        <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-8 shadow-sm space-y-5">
          <div className="text-center">
            <h1 className="text-2xl font-black flex items-center justify-center gap-2">
              <Key className="w-5 h-5 text-emerald-600" /> Password Recovery
            </h1>
            <p className="text-xs text-slate-500 mt-1">Request a password reset or redeem a reset token.</p>
          </div>

          <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-bold">
            <button type="button" onClick={() => { setMode('request'); setError(''); setMessage(''); }} className={`py-2 rounded-lg cursor-pointer ${mode === 'request' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}>Request Reset</button>
            <button type="button" onClick={() => { setMode('reset'); setError(''); setMessage(''); }} className={`py-2 rounded-lg cursor-pointer ${mode === 'reset' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}>Have a Token</button>
          </div>

          {error && <div className="p-3 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 rounded-xl text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2"><AlertCircle className="w-4 h-4 shrink-0" /> {error}</div>}
          {message && <div className="p-3 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 rounded-xl text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2"><CheckCircle2 className="w-4 h-4 shrink-0" /> {message}</div>}

          {mode === 'request' ? (
            <form onSubmit={handleRequest} className="space-y-4 text-xs">
              <label className="block space-y-1.5">
                <span className="font-bold uppercase text-slate-600 dark:text-slate-300">Username or Registered Email</span>
                <input required placeholder="e.g. rohan.joshi or student@email.com" value={identifier} onChange={(e) => setIdentifier(e.target.value)} className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm" />
              </label>
              <button type="submit" disabled={loading} className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50">
                {loading && <Loader2 className="w-4 h-4 animate-spin" />} Submit Reset Request
              </button>
            </form>
          ) : (
            <form onSubmit={handleReset} className="space-y-3 text-xs">
              <label className="block space-y-1"><span className="font-bold uppercase">Reset Token</span><input required value={token} onChange={(e) => setToken(e.target.value)} placeholder="Paste reset token" className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" /></label>
              <label className="block space-y-1"><span className="font-bold uppercase">New Password (min 6)</span><input type="password" required minLength={6} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" /></label>
              <label className="block space-y-1"><span className="font-bold uppercase">Confirm Password</span><input type="password" required minLength={6} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" /></label>
              <button type="submit" disabled={loading} className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50">
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />} Reset Password
              </button>
            </form>
          )}
        </div>
      </main>

      <footer className="text-center py-6 text-xs text-slate-400">SRR Academy of Science</footer>
    </div>
  );
}
