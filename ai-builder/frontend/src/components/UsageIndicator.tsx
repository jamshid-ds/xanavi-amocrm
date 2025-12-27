'use client';

import React, { useState, useEffect } from 'react';
import { Activity, TrendingUp, Zap } from 'lucide-react';
import { useLanguage } from '@/lib/LanguageContext';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

interface TodayUsage {
  requests: number;
  total_tokens: number;
  cost: number;
}

interface Props {
  onClick: () => void;
}

export function UsageIndicator({ onClick }: Props) {
  const { t } = useLanguage();
  const [usage, setUsage] = useState<TodayUsage | null>(null);
  const [pulse, setPulse] = useState(false);
  const [prevRequests, setPrevRequests] = useState(0);

  const fetchUsage = async () => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`${API_BASE}/api/usage/today`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        if (data.requests > prevRequests && prevRequests > 0) {
          setPulse(true);
          setTimeout(() => setPulse(false), 1000);
        }
        setPrevRequests(data.requests);
        setUsage(data);
      }
    } catch (err) {
      console.error('Failed to fetch usage:', err);
    }
  };

  useEffect(() => {
    fetchUsage();
    const interval = setInterval(fetchUsage, 5000);
    return () => clearInterval(interval);
  }, []);

  const formatCost = (cost: number) => {
    if (cost < 0.01) return cost.toFixed(4);
    if (cost < 1) return cost.toFixed(3);
    return cost.toFixed(2);
  };

  const formatTokens = (tokens: number) => {
    if (tokens >= 1000000) return `${(tokens / 1000000).toFixed(1)}M`;
    if (tokens >= 1000) return `${(tokens / 1000).toFixed(1)}K`;
    return tokens.toString();
  };

  const displayUsage = usage || { requests: 0, total_tokens: 0, cost: 0 };

  return (
    <button
      onClick={onClick}
      className={`btn btn-secondary ${pulse ? 'animate-pulse' : ''}`}
      style={{
        padding: '8px 14px',
        gap: '12px',
        borderRadius: 'var(--radius-xl)',
      }}
      title={`${t('usageToday')} - ${t('usageDesc')}`}
    >
      {/* Live indicator */}
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
        <Activity style={{ width: 16, height: 16, color: 'var(--primary)' }} />
        <span
          style={{
            position: 'absolute',
            top: -2,
            right: -2,
            width: 6,
            height: 6,
            background: 'var(--success)',
            borderRadius: '50%',
            boxShadow: '0 0 4px var(--success)',
          }}
        />
      </div>

      {/* Stats */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 'var(--font-size-xs)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <Zap style={{ width: 12, height: 12, color: 'var(--warning)' }} />
          <span style={{ fontWeight: 500, color: 'var(--text-primary)' }}>
            {displayUsage.requests}
          </span>
        </div>

        <div style={{ width: 1, height: 12, background: 'var(--border-light)' }} />

        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <TrendingUp style={{ width: 12, height: 12, color: 'var(--info)' }} />
          <span style={{ fontWeight: 500, color: 'var(--text-primary)' }}>
            {formatTokens(displayUsage.total_tokens)}
          </span>
        </div>

        <div style={{ width: 1, height: 12, background: 'var(--border-light)' }} />

        <span style={{ fontWeight: 600, color: 'var(--success)' }}>
          ${formatCost(displayUsage.cost)}
        </span>
      </div>
    </button>
  );
}
