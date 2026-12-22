import React, { useState } from 'react';
import { AlertCircle, ShieldCheck } from 'lucide-react';

interface InitialAdminSetupProps {
  onCreateAdmin: (details: {
    name: string;
    username: string;
    password: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}

export const InitialAdminSetup: React.FC<InitialAdminSetupProps> = ({ onCreateAdmin }) => {
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (password !== confirmPassword) {
      setError('The passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await onCreateAdmin({ name, username, password });
      if (!result.ok) setError(result.error || 'Unable to create the administrator account.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-gradient-to-b from-[#EDF4FF] via-[#F5F6F7] to-[#F5F6F7] flex items-center justify-center p-4">
      <section className="w-full max-w-lg bg-white border border-[#DCE3EC] rounded-2xl p-6 sm:p-8 shadow-[0_16px_45px_rgba(0,20,74,0.12)]">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-11 h-11 rounded-xl bg-blue-50 text-[#0070F2] flex items-center justify-center">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-[#0070F2]">
              First-time setup
            </p>
            <h1 className="text-xl font-bold text-slate-900">Create the ERP administrator</h1>
          </div>
        </div>

        <p className="text-sm text-slate-600 mb-5">
          Set the first administrator login. This one-time step keeps sample accounts disabled
          and carries forward any ERP data already in this browser. Setup is available only from
          the administrator network configured on the server.
        </p>

        {error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg flex gap-2 text-sm text-red-800">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block text-sm font-medium text-slate-700">
            Administrator name
            <input
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="name"
              minLength={2}
              maxLength={100}
              required
              className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#0070F2]"
            />
          </label>

          <label className="block text-sm font-medium text-slate-700">
            Login username
            <input
              type="text"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              minLength={3}
              maxLength={50}
              pattern="[A-Za-z0-9._-]+"
              required
              className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#0070F2]"
            />
            <span className="mt-1 block text-xs font-normal text-slate-500">
              Use 3–50 letters, numbers, dots, underscores, or hyphens.
            </span>
          </label>

          <label className="block text-sm font-medium text-slate-700">
            Password
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              required
              className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#0070F2]"
            />
            <span className="mt-1 block text-xs font-normal text-slate-500">
              Use at least 12 characters.
            </span>
          </label>

          <label className="block text-sm font-medium text-slate-700">
            Confirm password
            <input
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              required
              className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#0070F2]"
            />
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-[#0070F2] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0057D2] disabled:opacity-60"
          >
            {submitting ? 'Creating administrator…' : 'Create administrator and continue'}
          </button>
        </form>
      </section>
    </main>
  );
};
