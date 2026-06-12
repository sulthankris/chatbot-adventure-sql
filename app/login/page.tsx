'use client';

import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import { useEffect, useState, FormEvent } from 'react';

export default function LoginPage() {
  const { user, login, register } = useAuth();
  const router = useRouter();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);

  useEffect(() => {
    if (user) router.push('/');
  }, [user, router]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (isRegistering && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);

    try {
      if (isRegistering) {
        await register(username, password);
      } else {
        await login(username, password);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to log in. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-slate-950 via-gray-900 to-slate-950 font-fantasy relative px-4">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-indigo-900/20 via-transparent to-transparent pointer-events-none" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_transparent_0%,_rgba(0,0,0,0.3)_100%)] pointer-events-none" />

      <div className="p-8 bg-gray-800 rounded-lg shadow-2xl text-center w-full max-w-md border border-gray-700 relative z-10">
        <h1 className="text-3xl font-bold mb-2 text-yellow-500">
          {isRegistering ? 'New Adventurer' : 'Welcome Back'}
        </h1>
        <p className="mb-6 text-gray-400">
          {isRegistering ? 'Create a local save profile.' : 'Sign in to your local save files.'}
        </p>

        <form onSubmit={handleSubmit} className="space-y-4 text-left">
          {error && (
            <div className="bg-red-900/50 border border-red-500 text-red-200 p-3 rounded text-sm text-center">
              {error}
            </div>
          )}

          <div>
            <label className="block text-sm text-gray-400 mb-1">Username</label>
            <input
              type="text"
              required
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full p-2 rounded bg-gray-900 border border-gray-600 text-white focus:border-yellow-500 focus:outline-none"
              placeholder="adventurer"
            />
          </div>

          <div>
            <label className="block text-sm text-gray-400 mb-1">Password</label>
            <input
              type="password"
              required
              autoComplete={isRegistering ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full p-2 rounded bg-gray-900 border border-gray-600 text-white focus:border-yellow-500 focus:outline-none"
              placeholder="Password"
            />
          </div>

          {isRegistering && (
            <div>
              <label className="block text-sm text-gray-400 mb-1">Confirm Password</label>
              <input
                type="password"
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className={`w-full p-2 rounded bg-gray-900 border text-white focus:outline-none ${
                  confirmPassword && password !== confirmPassword
                    ? 'border-red-500 focus:border-red-500'
                    : 'border-gray-600 focus:border-yellow-500'
                }`}
                placeholder="Password"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full bg-yellow-600 text-white py-2 rounded hover:bg-yellow-700 transition font-bold disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? 'Working...' : isRegistering ? 'Sign Up' : 'Log In'}
          </button>
        </form>

        <p className="mt-6 text-sm text-gray-400">
          {isRegistering ? 'Already have a local account?' : "Don't have a local account?"}
          <button
            onClick={() => {
              setIsRegistering(!isRegistering);
              setError('');
            }}
            className="ml-2 text-yellow-500 hover:underline"
          >
            {isRegistering ? 'Log In' : 'Sign Up'}
          </button>
        </p>
      </div>
    </div>
  );
}
