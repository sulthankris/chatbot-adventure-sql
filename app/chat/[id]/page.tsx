'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import ChatInterface from '@/components/ChatInterface';
import { useAuth } from '@/context/AuthContext';

export default function ChatPage() {
  const { id } = useParams();
  const router = useRouter();
  const { user } = useAuth();

  useEffect(() => {
    if (!user) router.push('/login');
  }, [user, router]);

  const chatId = Array.isArray(id) ? id[0] : id;

  if (!user) return null;

  return (
    <div className="flex flex-col h-screen overflow-hidden font-fantasy text-gray-100 bg-gradient-to-b from-slate-950 via-gray-900 to-slate-950">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-indigo-900/20 via-transparent to-transparent pointer-events-none" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_transparent_0%,_rgba(0,0,0,0.4)_100%)] pointer-events-none" />

      <header className="absolute top-0 left-0 right-0 z-20 px-6 py-4 flex justify-between items-center text-gray-300 pointer-events-auto">
        <Link href="/" className="hover:text-white flex items-center gap-2 transition-colors bg-black/30 backdrop-blur-sm px-3 py-1 rounded-full pointer-events-auto">
          <span>Dashboard</span>
        </Link>
        <span className="text-xs uppercase tracking-widest opacity-50 bg-black/30 backdrop-blur-sm px-3 py-1 rounded-full">
          Session {chatId?.slice(0, 6)}
        </span>
      </header>

      <main className="flex-1 flex flex-col overflow-hidden relative z-10">
        <div className="flex-1 h-full w-full">
          {chatId && <ChatInterface chatId={chatId} />}
        </div>
      </main>
    </div>
  );
}
