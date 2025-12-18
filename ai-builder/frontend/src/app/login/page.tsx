'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Zap, LogIn, Eye, EyeOff, AlertCircle } from 'lucide-react';
import api from '@/lib/api';
import { useLanguage, LanguageToggle } from '@/lib/LanguageContext';

export default function LoginPage() {
  const router = useRouter();
  const { t } = useLanguage();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      await api.login(username, password);
      router.push('/');
    } catch (err: any) {
      setError(err.message || t('loginError'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="min-h-screen flex items-center justify-center p-4"
      style={{ background: 'var(--background)' }}
    >
      {/* Background decoration */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background: 'radial-gradient(circle at 50% 0%, rgba(200, 255, 0, 0.08) 0%, transparent 50%)'
        }}
      />

      <div className="w-full max-w-md animate-fade-in">
        {/* Language Toggle */}
        <div className="flex justify-end mb-4">
          <LanguageToggle />
        </div>

        {/* Logo */}
        <div className="text-center mb-8">
          <div
            className="w-16 h-16 rounded-2xl mx-auto mb-5 flex items-center justify-center"
            style={{
              background: 'linear-gradient(135deg, var(--primary) 0%, #a0cc00 100%)',
              boxShadow: '0 8px 32px rgba(200, 255, 0, 0.25)'
            }}
          >
            <Zap className="w-8 h-8 text-black" />
          </div>
          <h1 className="text-3xl font-bold tracking-tight mb-2">{t('appName')}</h1>
          <p className="text-muted">{t('loginSubtitle')}</p>
        </div>

        {/* Login Form */}
        <div
          className="rounded-2xl p-8"
          style={{
            background: 'var(--card)',
            border: '1px solid var(--border)',
            boxShadow: '0 20px 60px rgba(0, 0, 0, 0.3)'
          }}
        >
          <form onSubmit={handleLogin} className="space-y-5">
            {error && (
              <div
                className="flex items-center gap-3 p-4 rounded-xl"
                style={{ background: 'var(--danger-dim)' }}
              >
                <AlertCircle className="w-5 h-5 text-danger shrink-0" />
                <span className="text-sm text-danger">{error}</span>
              </div>
            )}

            <div>
              <label className="block text-sm font-medium mb-2">{t('login')}</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={t('username')}
                required
                autoFocus
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-2">{t('password')}</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="pr-12"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 icon-btn"
                  style={{ width: '32px', height: '32px' }}
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || !username || !password}
              className="btn btn-primary btn-lg w-full"
              style={{ marginTop: '24px' }}
            >
              {loading ? (
                <div className="spinner" />
              ) : (
                <>
                  <LogIn className="w-5 h-5" />
                  {t('loginButton')}
                </>
              )}
            </button>
          </form>
        </div>

        {/* Footer */}
        <p className="text-center text-sm text-muted mt-6">
          {t('copyright')}
        </p>
      </div>
    </div>
  );
}
