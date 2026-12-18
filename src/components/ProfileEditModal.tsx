import { updateProfile } from 'firebase/auth';
import {
  Camera,
  CheckCircle2,
  Link2,
  MapPin,
  Phone,
  Save,
  Trash2,
  UserCog,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { auth } from '../firebase';
import {
  type SanitizedUserProfileUpdate,
  updateMyUserProfile,
} from '../services/erpService';
import type { LangCode, UserProfile } from '../types';
import { compressProfileImageFile } from '../utils/profileImage';
import { UserAvatar } from './UserAvatar';

interface ProfileEditModalProps {
  open: boolean;
  onClose: () => void;
  lang: LangCode;
  uid: string;
  profile: UserProfile;
  googlePhotoUrl?: string;
  onSaved: (updated: SanitizedUserProfileUpdate) => void;
}

export function ProfileEditModal({
  open,
  onClose,
  lang,
  uid,
  profile,
  googlePhotoUrl = '',
  onSaved,
}: ProfileEditModalProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [designation, setDesignation] = useState(profile.designation || '');
  const [photoUrl, setPhotoUrl] = useState(profile.photoUrl || '');
  const [phone, setPhone] = useState(profile.phone || '');
  const [location, setLocation] = useState(profile.location || '');
  const [bio, setBio] = useState(profile.bio || '');
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setDisplayName(profile.displayName);
    setDesignation(profile.designation || '');
    setPhotoUrl(profile.photoUrl || '');
    setPhone(profile.phone || '');
    setLocation(profile.location || '');
    setBio(profile.bio || '');
    setShowUrlInput(false);
    setErrorMsg('');
    setSuccessMsg('');
  }, [open, profile]);

  if (!open) return null;

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingImage(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const compressed = await compressProfileImageFile(file);
      setPhotoUrl(compressed);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : lang === 'bn'
          ? 'ছবি প্রসেস করা যায়নি।'
          : 'Failed to process image.'
      );
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      setErrorMsg(lang === 'bn' ? 'আপনার নাম লিখুন।' : 'Display name is required.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const updated = await updateMyUserProfile(uid, {
        displayName,
        designation,
        photoUrl,
        bio,
        phone,
        location,
      });

      if (auth.currentUser) {
        const authPhoto = /^https:\/\//i.test(updated.photoUrl)
          ? updated.photoUrl
          : undefined;
        await updateProfile(auth.currentUser, {
          displayName: updated.displayName,
          ...(authPhoto ? { photoURL: authPhoto } : {}),
        }).catch(() => {});
      }

      onSaved(updated);
      setSuccessMsg(
        lang === 'bn'
          ? 'আপনার প্রোফাইল সফলভাবে আপডেট হয়েছে!'
          : 'Your profile has been updated!'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not update your profile.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <UserCog className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                {lang === 'bn' ? 'প্রোফাইল এডিট (ছবি ও বায়ো)' : 'Edit My Profile'}
              </h2>
              <p className="text-[11px] font-mono text-slate-500 truncate">
                {profile.email}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
            aria-label="Close Profile Modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5 text-xs">
          {/* Avatar Section */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="relative self-start sm:self-auto">
              <UserAvatar
                photoUrl={photoUrl}
                name={displayName || profile.displayName}
                size="xl"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingImage}
                title={lang === 'bn' ? 'ছবি পরিবর্তন করুন' : 'Change photo'}
                className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-lg bg-slate-900 dark:bg-blue-600 text-white flex items-center justify-center border-2 border-white dark:border-slate-900 shadow-sm hover:opacity-90 disabled:opacity-50"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/*"
                onChange={handleFileSelected}
                className="hidden"
              />
            </div>

            <div className="flex-1 space-y-2 min-w-0">
              <div>
                <div className="font-semibold text-slate-900 dark:text-white text-sm truncate">
                  {displayName || profile.displayName}
                </div>
                <div className="text-[11px] text-slate-500">
                  {lang === 'bn'
                    ? 'গ্যালারি/কম্পিউটার থেকে ছবি আপলোড করুন অথবা Google ছবি ব্যবহার করুন।'
                    : 'Upload a profile photo from your device, use your Google photo, or paste an image link.'}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingImage}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 dark:bg-blue-600 text-white font-semibold rounded-lg hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
                >
                  <Camera className="w-3.5 h-3.5" />
                  {uploadingImage
                    ? lang === 'bn'
                      ? 'প্রসেস হচ্ছে...'
                      : 'Processing...'
                    : lang === 'bn'
                    ? 'ছবি আপলোড'
                    : 'Upload Photo'}
                </button>

                {googlePhotoUrl && photoUrl !== googlePhotoUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoUrl(googlePhotoUrl);
                      setErrorMsg('');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    {lang === 'bn' ? 'Google ছবি নিন' : 'Use Google Photo'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowUrlInput((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  {lang === 'bn' ? 'লিংক' : 'Image URL'}
                </button>

                {photoUrl && (
                  <button
                    type="button"
                    onClick={() => setPhotoUrl('')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900/60 rounded-lg font-medium hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {lang === 'bn' ? 'মুছুন' : 'Remove'}
                  </button>
                )}
              </div>

              {showUrlInput && (
                <input
                  type="url"
                  value={photoUrl.startsWith('data:') ? '' : photoUrl}
                  onChange={(e) => setPhotoUrl(e.target.value)}
                  placeholder="https://example.com/avatar.jpg"
                  className="w-full px-3 py-1.5 font-mono text-[11px] border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
              )}
            </div>
          </div>

          {/* Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-medium mb-1">
                {lang === 'bn' ? 'আপনার নাম (মেমোতে দেখাবে) *' : 'Display Name *'}
              </label>
              <input
                required
                maxLength={120}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Al Amin Sarkar"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block font-medium mb-1">
                {lang === 'bn' ? 'পদবি / Designation' : 'Designation / Role Title'}
              </label>
              <input
                maxLength={80}
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                placeholder="Proprietor / Sales Manager"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block font-medium mb-1">
                {lang === 'bn' ? 'ফোন / WhatsApp নম্বর' : 'Phone / WhatsApp'}
              </label>
              <div className="relative">
                <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  maxLength={30}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="017XX-XXXXXX"
                  className="w-full pl-8 pr-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
              </div>
            </div>

            <div>
              <label className="block font-medium mb-1">
                {lang === 'bn' ? 'ঠিকানা / শহর / কাউন্টার' : 'Location / Counter'}
              </label>
              <div className="relative">
                <MapPin className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  maxLength={100}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder={lang === 'bn' ? 'গুলিস্তান, ঢাকা / কাউন্টার ১' : 'Dhaka / Main Counter'}
                  className="w-full pl-8 pr-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="font-medium">
                  {lang === 'bn' ? 'বায়ো / নিজের সম্পর্কে' : 'Bio / About Me'}
                </label>
                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                  {bio.length}/300
                </span>
              </div>
              <textarea
                rows={3}
                maxLength={300}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder={
                  lang === 'bn'
                    ? 'আপনার দোকানের দায়িত্ব, অভিজ্ঞতা বা সংক্ষিপ্ত পরিচিতি লিখুন...'
                    : 'Short introduction, role focus, or note about yourself...'
                }
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 resize-none"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 font-medium">
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 font-medium flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-200 dark:border-slate-700 rounded-lg font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
            </button>
            <button
              type="submit"
              disabled={saving || uploadingImage}
              className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {saving
                ? lang === 'bn'
                  ? 'সেভ হচ্ছে...'
                  : 'Saving...'
                : lang === 'bn'
                ? 'প্রোফাইল সেভ করুন'
                : 'Save Profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
