import React, { useState } from 'react';
import { User, Lock, Camera, Save, Loader2 } from 'lucide-react';
import { api } from '../../api/client';

export default function TeacherProfileTab({ user, onProfileUpdated, notify }) {
  const [profile, setProfile] = useState({
    name: user?.name || '',
    phone: user?.phone || '',
    email: user?.email || '',
    qualification: user?.qualification || '',
    address: user?.address || '',
  });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const saveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.patch('/api/auth/profile', profile);
      if (res.success) {
        onProfileUpdated?.(res.data);
        notify?.('success', 'Profile saved to database.');
      }
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setSaving(false);
    }
  };

  const uploadPhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await api.upload('/api/auth/photo', fd);
      if (res.success) {
        onProfileUpdated?.({ photo_url: res.data.photo_url, photo_path: res.data.photo_path });
        notify?.('success', 'Profile photo uploaded.');
      }
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    if (pw.newPassword !== pw.confirmPassword) {
      notify?.('error', 'New passwords do not match.');
      return;
    }
    setSaving(true);
    try {
      const res = await api.post('/api/auth/change-password', {
        currentPassword: pw.currentPassword,
        newPassword: pw.newPassword,
      });
      if (res.success) {
        setPw({ currentPassword: '', newPassword: '', confirmPassword: '' });
        notify?.('success', 'Password changed successfully.');
      }
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-2 gap-6">
      <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-5">
        <div className="flex items-center gap-4">
          <div className="relative">
            {user?.photo_url ? (
              <img src={user.photo_url} alt={user?.name} className="w-20 h-20 rounded-2xl object-cover border-2 border-emerald-500" />
            ) : (
              <div className="w-20 h-20 rounded-2xl bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-black text-3xl flex items-center justify-center">
                {(user?.name || 'T').charAt(0)}
              </div>
            )}
            <label className="absolute -bottom-1 -right-1 p-1.5 bg-emerald-600 text-white rounded-full cursor-pointer hover:bg-emerald-700">
              <Camera className="w-3.5 h-3.5" />
              <input type="file" accept="image/*" className="hidden" onChange={uploadPhoto} disabled={uploading} />
            </label>
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-1.5"><User className="w-4 h-4 text-emerald-600" /> Profile Details</h3>
            <p className="text-xs text-slate-500">@{user?.username} • {user?.subject || user?.role}</p>
          </div>
        </div>

        <form onSubmit={saveProfile} className="space-y-3 text-xs">
          <label className="block space-y-1"><span className="font-bold">Full Name</span><input required value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" /></label>
          <label className="block space-y-1"><span className="font-bold">Phone</span><input required value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" /></label>
          <label className="block space-y-1"><span className="font-bold">Email</span><input type="email" value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" /></label>
          <label className="block space-y-1"><span className="font-bold">Qualification</span><input value={profile.qualification} onChange={(e) => setProfile({ ...profile, qualification: e.target.value })} className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" /></label>
          <label className="block space-y-1"><span className="font-bold">Address</span><input value={profile.address} onChange={(e) => setProfile({ ...profile, address: e.target.value })} className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" /></label>
          <button type="submit" disabled={saving} className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} Save Profile
          </button>
        </form>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-4">
        <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2"><Lock className="w-4 h-4 text-emerald-600" /> Change Password</h3>
        <form onSubmit={changePassword} className="space-y-3 text-xs">
          <label className="block space-y-1"><span className="font-bold">Current Password</span><input type="password" required value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" /></label>
          <label className="block space-y-1"><span className="font-bold">New Password (min 6 chars)</span><input type="password" required minLength={6} value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" /></label>
          <label className="block space-y-1"><span className="font-bold">Confirm New Password</span><input type="password" required minLength={6} value={pw.confirmPassword} onChange={(e) => setPw({ ...pw, confirmPassword: e.target.value })} className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" /></label>
          <button type="submit" disabled={saving} className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Lock className="w-3.5 h-3.5" />} Update Password
          </button>
        </form>
      </div>
    </div>
  );
}
