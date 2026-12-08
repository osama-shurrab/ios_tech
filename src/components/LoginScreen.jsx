import React, { useState } from 'react';
import { LockKeyhole, ShieldCheck, Loader2 } from 'lucide-react';

export default function LoginScreen({ onLogin, expectedRole = 'technician' }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Login failed');
      if (data.user.role !== expectedRole) {
        await fetch('/api/auth/logout', { method: 'POST' });
        throw new Error(
          expectedRole === 'boss'
            ? 'This page is for the management account.'
            : 'This page is for the technician account.'
        );
      }
      onLogin(data.user);
    } catch (loginError) {
      setError(loginError.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4" dir="ltr">
      <form onSubmit={submit} className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-slate-200 p-7">
        <div className="flex items-center gap-3 mb-7">
          <div className={`w-12 h-12 rounded-2xl text-white flex items-center justify-center ${expectedRole === 'boss' ? 'bg-blue-700' : 'bg-emerald-600'}`}>
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900">Safety Zone</h1>
            <p className="text-sm text-slate-500">
              {expectedRole === 'boss' ? 'Management Dashboard' : 'Technician Reports'}
            </p>
          </div>
        </div>
        <h2 className="text-lg font-bold text-slate-900 mb-5">
          {expectedRole === 'boss' ? 'Management Sign in' : 'Technician Sign in'}
        </h2>
        <label className="block text-sm font-semibold text-slate-700 mb-1.5">Username</label>
        <input
          value={username}
          onChange={event => setUsername(event.target.value)}
          autoComplete="username"
          required
          className="w-full h-12 rounded-xl border-2 border-slate-400 bg-slate-50 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-inner mb-4 focus:border-emerald-500 focus:bg-white focus:ring-emerald-500"
        />
        <label className="block text-sm font-semibold text-slate-700 mb-1.5">Password</label>
        <div className="relative">
          <LockKeyhole className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="password"
            value={password}
            onChange={event => setPassword(event.target.value)}
            autoComplete="current-password"
            required
            className="w-full h-12 rounded-xl border-2 border-slate-400 bg-slate-50 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-inner focus:border-emerald-500 focus:bg-white focus:ring-emerald-500"
          />
        </div>
        {error && <p className="mt-3 text-sm font-semibold text-red-600">{error}</p>}
        <button
          type="submit"
          disabled={loading}
          className="mt-6 w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold py-3 flex items-center justify-center gap-2"
        >
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}
          {loading ? 'Signing in...' : 'Sign in'}
        </button>
      </form>
    </div>
  );
}
