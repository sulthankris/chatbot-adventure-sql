'use client';

import { useState, FormEvent, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import Link from 'next/link';
import { getRandomScenario } from '@/lib/gameData';
import Toast from '@/components/Toast';

async function readError(res: Response, fallback: string) {
  try {
    const data = await res.json();
    return data.error || fallback;
  } catch {
    return fallback;
  }
}

export default function NewChatPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [transitioning, setTransitioning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [characterName, setCharacterName] = useState('');
  const [scenario, setScenario] = useState('');
  const [language, setLanguage] = useState<'ID' | 'EN'>('ID');

  useEffect(() => {
    if (!user) router.push('/login');
  }, [user, router]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;

    setLoading(true);
    setError(null);

    try {
      const inputScenario = scenario.trim() || getRandomScenario();
      const res = await fetch('/api/chats', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          characterName,
          scenario: inputScenario,
          language,
        }),
      });

      if (!res.ok) throw new Error(await readError(res, 'Failed to create adventure.'));

      const data = await res.json();
      setTransitioning(true);
      await new Promise(resolve => setTimeout(resolve, 350));
      router.push(`/chat/${data.chat.id}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create adventure.');
      setLoading(false);
      setTransitioning(false);
    }
  };

  if (!user) return null;

  return (
    <div className={`min-h-screen bg-gradient-to-b from-slate-950 via-gray-900 to-slate-950 text-gray-100 p-8 flex flex-col justify-center items-center font-fantasy w-full relative transition-opacity duration-500 ${transitioning ? 'opacity-0' : 'opacity-100'}`}>
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-indigo-900/20 via-transparent to-transparent pointer-events-none" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_transparent_0%,_rgba(0,0,0,0.3)_100%)] pointer-events-none" />

      {error && <Toast message={error} onClose={() => setError(null)} />}

      <div className="max-w-md w-full relative z-10">
        <Link
          href="/"
          className="absolute -top-12 left-0 text-gray-500 hover:text-blue-400 flex items-center gap-2 transition-colors text-sm"
        >
          Back to Dashboard
        </Link>

        <div className="bg-gray-800 p-8 rounded-lg shadow-2xl border border-gray-700">
          <h1 className="text-3xl mb-6 text-center text-yellow-500">New Adventure</h1>

          <form onSubmit={handleCreate} className="space-y-6">
            <div>
              <label className="block mb-2 text-sm text-gray-400">Character Name</label>
              <input
                required
                type="text"
                value={characterName}
                onChange={(e) => setCharacterName(e.target.value)}
                className="w-full bg-gray-900 border border-gray-600 rounded p-3 focus:border-yellow-500 focus:outline-none transition-colors"
                placeholder="Elara"
              />
            </div>

            <div>
              <label className="block mb-2 text-sm text-gray-400">Language</label>
              <div className="flex gap-4">
                <button
                  type="button"
                  onClick={() => setLanguage('ID')}
                  className={`flex-1 py-2 px-4 rounded border transition-colors ${language === 'ID'
                    ? 'bg-yellow-600 border-yellow-500 text-white'
                    : 'bg-gray-900 border-gray-600 text-gray-400 hover:bg-gray-800'
                    }`}
                >
                  Bahasa Indonesia
                </button>
                <button
                  type="button"
                  onClick={() => setLanguage('EN')}
                  className={`flex-1 py-2 px-4 rounded border transition-colors ${language === 'EN'
                    ? 'bg-blue-600 border-blue-500 text-white'
                    : 'bg-gray-900 border-gray-600 text-gray-400 hover:bg-gray-800'
                    }`}
                >
                  English
                </button>
              </div>
            </div>

            <div>
              <label className="block mb-2 text-sm text-gray-400">Theme</label>
              <textarea
                value={scenario}
                onChange={(e) => setScenario(e.target.value)}
                className="w-full bg-gray-900 border border-gray-600 rounded p-3 h-32 focus:border-yellow-500 focus:outline-none transition-colors"
                placeholder="Leave empty to let the app pick a starter theme"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-yellow-600 hover:bg-yellow-700 text-white font-bold py-3 rounded transition duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? 'Forging World...' : 'Start Adventure'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
