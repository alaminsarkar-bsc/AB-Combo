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
import { makeL } from '../i18n';
import type { LangCode, UserProfile } from '../types';
import { formatUserError } from '../utils/friendlyError';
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
  const L = makeL(lang);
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
        formatUserError(
          err,
          lang,
          L('ছবি প্রসেস করা যায়নি।', 'Failed to process image.', 'छवि प्रोसेस नहीं हो सकी।', 'تصویر پروسیس نہیں ہو سکی۔')
        )
      );
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      setErrorMsg(L('আপনার নাম লিখুন।', 'Display name is required.', 'कृपया अपना नाम लिखें।', 'براہ کرم اپنا نام لکھیں۔'));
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
        L(
          'আপনার প্রোফাইল সফলভাবে আপডেট হয়েছে!',
          'Your profile has been updated!',
          'आपकी प्रोफ़ाइल सफलतापूर्वक अपडेट हो गई!',
          'آپ کی پروفائل کامیابی سے اپ ڈیٹ ہو گئی!'
        )
      );
    } catch (err) {
      setErrorMsg(
        formatUserError(
          err,
          lang,
          L('প্রোফাইল আপডেট করা যায়নি।', 'Could not update your profile.', 'प्रोफ़ाइल अपडेट नहीं हो सकी।', 'پروفائل اپ ڈیٹ نہیں ہو سکی۔')
        )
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
                {L('প্রোফাইল এডিট (ছবি ও বায়ো)', 'Edit My Profile', 'प्रोफ़ाइल संपादित करें', 'پروفائل میں ترمیم کریں')}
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
                title={L('ছবি পরিবর্তন করুন', 'Change photo', 'फ़ोटो बदलें', 'تصویر تبدیل کریں')}
                className="absolute -bottom-1.5 -end-1.5 w-7 h-7 rounded-lg bg-slate-900 dark:bg-blue-600 text-white flex items-center justify-center border-2 border-white dark:border-slate-900 shadow-sm hover:opacity-90 disabled:opacity-50"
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
                  {L(
                    'গ্যালারি/কম্পিউটার থেকে ছবি আপলোড করুন অথবা Google ছবি ব্যবহার করুন।',
                    'Upload a profile photo from your device, use your Google photo, or paste an image link.',
                    'डिवाइस से फ़ोटो अपलोड करें, Google फ़ोटो उपयोग करें या लिंक पेस्ट करें।',
                    'ڈیوائس سے تصویر اپ لوڈ کریں، Google تصویر استعمال کریں یا لنک پیسٹ کریں۔'
                  )}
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
                    ? L('প্রসেস হচ্ছে...', 'Processing...', 'प्रोसेस हो रहा है...', 'پروسیس ہو رہا ہے...')
                    : L('ছবি আপলোড', 'Upload Photo', 'फ़ोटो अपलोड करें', 'تصویر اپ لوڈ کریں')}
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
                    {L('Google ছবি নিন', 'Use Google Photo', 'Google फ़ोटो लें', 'Google تصویر استعمال کریں')}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowUrlInput((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  {L('লিংক', 'Image URL', 'लिंक', 'لنک')}
                </button>

                {photoUrl && (
                  <button
                    type="button"
                    onClick={() => setPhotoUrl('')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-red-600 dark:text-red-400 border border-red-200 dark:border-red-900/60 rounded-lg font-medium hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {L('মুছুন', 'Remove', 'हटाएं', 'ہٹائیں')}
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
                {L('আপনার নাম (মেমোতে দেখাবে) *', 'Display Name *', 'आपका नाम *', 'آپ کا نام *')}
              </label>
              <input
                required
                maxLength={120}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Al Amin Sarkar"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
              />
              <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                {L('আবশ্যক: মেমো ও লগে আপনার এই নাম দেখাবে।', 'Required: shown on memos and logs.')}
              </p>
            </div>

            <div>
              <label className="block font-medium mb-1">
                {L('পদবি / Designation', 'Designation / Role Title', 'पदनाम / Designation', 'عہدہ / Designation')}
              </label>
              <input
                maxLength={80}
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                placeholder="Proprietor / Sales Manager"
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
              />
              <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                {L('ঐচ্ছিক: আপনার দায়িত্ব/পদবি। ফাঁকা রাখলেও হবে।', 'Optional role title.')}
              </p>
            </div>

            <div>
              <label className="block font-medium mb-1">
                {L('ফোন / WhatsApp নম্বর', 'Phone / WhatsApp', 'फ़ोन / WhatsApp', 'فون / WhatsApp')}
              </label>
              <div className="relative">
                <Phone className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                <input
                  maxLength={30}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+880 / +91 / +92..."
                  className="w-full ps-8 pe-3 py-2 font-mono border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                {L('ঐচ্ছিক: যোগাযোগের নম্বর।', 'Optional phone/WhatsApp number.')}
              </p>
            </div>

            <div>
              <label className="block font-medium mb-1">
                {L('ঠিকানা / শহর / কাউন্টার', 'Location / Counter', 'शहर / काउंटर', 'شہر / کاؤنٹر')}
              </label>
              <div className="relative">
                <MapPin className="w-3.5 h-3.5 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2" />
                <input
                  maxLength={100}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder={L('ঢাকা / মেইন কাউন্টার', 'City / Main Counter', 'शहर / मुख्य काउंटर', 'شہر / مین کاؤنٹر')}
                  className="w-full ps-8 pe-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
                />
              </div>
              <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                {L('ঐচ্ছিক: শহর বা কাউন্টার নম্বর।', 'Optional city or counter.')}
              </p>
            </div>

            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="font-medium">
                  {L('বায়ো / নিজের সম্পর্কে', 'Bio / About Me', 'परिचय / बायो', 'تعارف / بایو')}
                </label>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {bio.length}/300
                </span>
              </div>
              <textarea
                rows={3}
                maxLength={300}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder={L(
                  'আপনার দোকানের দায়িত্ব, অভিজ্ঞতা বা সংক্ষিপ্ত পরিচিতি লিখুন...',
                  'Short introduction, role focus, or note about yourself...',
                  'अपनी भूमिका या अनुभव का संक्षिप्त परिचय लिखें...',
                  'اپنی ذمہ داری یا تجربے کا مختصر تعارف لکھیں...'
                )}
                className="w-full px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 resize-none"
              />
              <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                {L('ঐচ্ছিক: নিজের সম্পর্কে সংক্ষিপ্ত নোট। ফাঁকা রাখলেও হবে।', 'Optional short introduction.')}
              </p>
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
              {L('বন্ধ করুন', 'Close', 'बंद करें', 'بند کریں')}
            </button>
            <button
              type="submit"
              disabled={saving || uploadingImage}
              className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {saving
                ? L('সেভ হচ্ছে...', 'Saving...', 'सेव हो रहा है...', 'محفوظ ہو رہا ہے...')
                : L('প্রোফাইল সেভ করুন', 'Save Profile', 'प्रोफ़ाइल सेव करें', 'پروفائل محفوظ کریں')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
