'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import Toast from '@/components/Toast';

async function readError(res: Response, fallback: string) {
  try {
    const data = await res.json();
    return data.error || fallback;
  } catch {
    return fallback;
  }
}

export default function SettingsPage() {
  const { user } = useAuth();
  const router = useRouter();

  const [openrouterApiKey, setOpenrouterApiKey] = useState('');
  const [textModelSlug, setTextModelSlug] = useState('');
  const [imageModelSlug, setImageModelSlug] = useState('');
  const [hasOpenRouterApiKey, setHasOpenRouterApiKey] = useState(false);
  const [clearApiKey, setClearApiKey] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'error' | 'success' } | null>(null);

  useEffect(() => {
    if (!user) {
      router.push('/login');
      return;
    }

    const loadSettings = async () => {
      const res = await fetch('/api/settings', { cache: 'no-store' });
      if (!res.ok) throw new Error(await readError(res, 'Failed to load settings.'));

      const data = await res.json();
      const settings = data.settings;
      setHasOpenRouterApiKey(Boolean(settings.hasOpenRouterApiKey));
      setTextModelSlug(settings.textModelSlug || '');
      setImageModelSlug(settings.imageModelSlug || '');
    };

    loadSettings()
      .catch((err: unknown) => {
        setToast({ message: err instanceof Error ? err.message : 'Failed to load settings.', type: 'error' });
      })
      .finally(() => setLoading(false));
  }, [user, router]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setToast(null);

    try {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          openrouterApiKey,
          textModelSlug,
          imageModelSlug,
          clearApiKey,
        }),
      });

      if (!res.ok) throw new Error(await readError(res, 'Failed to save settings.'));

      const data = await res.json();
      setHasOpenRouterApiKey(Boolean(data.settings.hasOpenRouterApiKey));
      setTextModelSlug(data.settings.textModelSlug || '');
      setImageModelSlug(data.settings.imageModelSlug || '');
      setOpenrouterApiKey('');
      setClearApiKey(false);
      setToast({ message: 'Settings saved.', type: 'success' });
    } catch (err: unknown) {
      setToast({ message: err instanceof Error ? err.message : 'Failed to save settings.', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  if (!user) return null;

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-gray-900 to-slate-950 text-gray-100 p-8 flex flex-col justify-center items-center font-fantasy w-full relative">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-indigo-900/20 via-transparent to-transparent pointer-events-none" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_transparent_0%,_rgba(0,0,0,0.3)_100%)] pointer-events-none" />

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      <div className="max-w-xl w-full relative z-10">
        <Link
          href="/"
          className="absolute -top-12 left-0 text-gray-500 hover:text-blue-400 flex items-center gap-2 transition-colors text-sm"
        >
          Back to Dashboard
        </Link>

        <div className="bg-gray-800 p-8 rounded-lg shadow-2xl border border-gray-700">
          <h1 className="text-3xl mb-2 text-center text-yellow-500">Settings</h1>
          <p className="text-center text-sm text-gray-400 mb-6">
            Your OpenRouter key and model slugs are stored only in the local SQLite database.
          </p>

          {loading ? (
            <div className="text-center text-gray-400 py-8">Loading...</div>
          ) : (
            <form onSubmit={handleSave} className="space-y-6">
              <div>
                <label className="block mb-2 text-sm text-gray-400">OpenRouter API Key</label>
                <input
                  type="password"
                  value={openrouterApiKey}
                  onChange={(e) => setOpenrouterApiKey(e.target.value)}
                  className="w-full bg-gray-900 border border-gray-600 rounded p-3 focus:border-yellow-500 focus:outline-none transition-colors"
                  placeholder={hasOpenRouterApiKey ? 'Saved - paste a new key to replace it' : 'sk-or-v1-...'}
                />
                {hasOpenRouterApiKey && (
                  <label className="mt-3 flex items-center gap-2 text-sm text-gray-400">
                    <input
                      type="checkbox"
                      checked={clearApiKey}
                      onChange={(e) => setClearApiKey(e.target.checked)}
                      className="h-4 w-4 accent-yellow-600"
                    />
                    Clear saved API key
                  </label>
                )}
              </div>

              <div>
                <label className="block mb-2 text-sm text-gray-400">Text Model Slug</label>
                <input
                  type="text"
                  value={textModelSlug}
                  onChange={(e) => setTextModelSlug(e.target.value)}
                  className="w-full bg-gray-900 border border-gray-600 rounded p-3 focus:border-yellow-500 focus:outline-none transition-colors"
                  placeholder="google/gemini-3.5-flash"
                />
              </div>

              <div>
                <label className="block mb-2 text-sm text-gray-400">Image Model Slug</label>
                <input
                  type="text"
                  value={imageModelSlug}
                  onChange={(e) => setImageModelSlug(e.target.value)}
                  className="w-full bg-gray-900 border border-gray-600 rounded p-3 focus:border-yellow-500 focus:outline-none transition-colors"
                  placeholder="Optional"
                />
                <p className="text-xs text-gray-500 mt-2">
                  Leave this empty to play without generated scene backgrounds.
                </p>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full bg-yellow-600 hover:bg-yellow-700 text-white font-bold py-3 rounded transition duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {saving ? 'Saving...' : 'Save Settings'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
