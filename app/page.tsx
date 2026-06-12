'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

interface ChatSession {
  id: string;
  title: string;
  characterName: string;
  scenario: string;
}

interface SettingsState {
  hasOpenRouterApiKey: boolean;
  textModelSlug: string;
}

async function readError(res: Response, fallback: string) {
  try {
    const data = await res.json();
    return data.error || fallback;
  } catch {
    return fallback;
  }
}

export default function Dashboard() {
  const { user, logOut } = useAuth();
  const [chats, setChats] = useState<ChatSession[]>([]);
  const [settings, setSettings] = useState<SettingsState | null>(null);
  const [error, setError] = useState('');
  const router = useRouter();

  useEffect(() => {
    if (!user) {
      router.push('/login');
      return;
    }

    const load = async () => {
      const [chatsRes, settingsRes] = await Promise.all([
        fetch('/api/chats', { cache: 'no-store' }),
        fetch('/api/settings', { cache: 'no-store' }),
      ]);

      if (!chatsRes.ok) throw new Error(await readError(chatsRes, 'Failed to load adventures.'));
      if (!settingsRes.ok) throw new Error(await readError(settingsRes, 'Failed to load settings.'));

      const chatsData = await chatsRes.json();
      const settingsData = await settingsRes.json();
      setChats(chatsData.chats || []);
      setSettings(settingsData.settings || null);
    };

    load().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
    });
  }, [user, router]);

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.preventDefault();
    if (!confirm('Delete this adventure?')) return;

    const res = await fetch(`/api/chats/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      setError(await readError(res, 'Failed to delete adventure.'));
      return;
    }

    setChats((current) => current.filter((chat) => chat.id !== id));
  };

  if (!user) return null;

  const settingsReady = Boolean(settings?.hasOpenRouterApiKey && settings?.textModelSlug);

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-gray-900 to-slate-950 font-fantasy p-8 text-gray-100 relative">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-indigo-900/20 via-transparent to-transparent pointer-events-none" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_transparent_0%,_rgba(0,0,0,0.3)_100%)] pointer-events-none" />

      <header className="flex flex-col gap-4 md:flex-row md:justify-between md:items-center mb-8 max-w-5xl mx-auto border-b border-gray-800/50 pb-6 relative z-10">
        <div>
          <h1 className="text-4xl text-yellow-500 tracking-wide">Your Adventures</h1>
          <p className="text-sm text-gray-500 mt-2">Signed in as {user.username}</p>
        </div>
        <div className="gap-4 flex items-center">
          <Link href="/settings" className="text-blue-300 hover:text-blue-200 hover:underline transition">
            Settings
          </Link>
          <button onClick={logOut} className="text-red-400 hover:text-red-300 hover:underline transition">
            Log Out
          </button>
        </div>
      </header>

      <div className="max-w-5xl mx-auto relative z-10">
        {error && (
          <div className="mb-4 bg-red-950/70 border border-red-700 text-red-100 rounded-md p-3 text-sm">
            {error}
          </div>
        )}

        {settings && !settingsReady && (
          <Link
            href="/settings"
            className="mb-6 block border border-yellow-700/60 bg-yellow-950/30 text-yellow-100 rounded-md p-4 hover:bg-yellow-950/50 transition"
          >
            Add your OpenRouter API key and text model slug before starting an adventure.
          </Link>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          <Link href="/new" className="flex flex-col justify-center items-center h-48 border-2 border-dashed border-gray-700 rounded-lg hover:border-yellow-500 hover:bg-gray-800 transition cursor-pointer text-gray-500 hover:text-yellow-500 group">
            <span className="text-4xl mb-2 group-hover:scale-110 transition duration-200">+</span>
            <span className="font-medium">Start New Adventure</span>
          </Link>

          {chats.map(chat => (
            <Link href={`/chat/${chat.id}`} key={chat.id} className="relative block bg-gray-800 p-6 rounded-lg shadow-lg hover:shadow-2xl transition border border-gray-700 group hover:border-gray-600">
              <h2 className="text-xl font-bold text-gray-100 mb-1 group-hover:text-yellow-400 transition">{chat.title}</h2>
              <p className="text-sm text-gray-400 mb-4 line-clamp-2">{chat.scenario}</p>
              <div className="absolute top-4 right-4 opacity-0 group-hover:opacity-100 transition">
                <button
                  onClick={(e) => handleDelete(e, chat.id)}
                  className="text-gray-500 hover:text-red-500 cursor-pointer p-1 rounded hover:bg-gray-700 transition"
                  title="Delete Adventure"
                >
                  Delete
                </button>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
