'use client';

import { useState, useEffect } from 'react';
import { MessageCircle, X, ChevronUp, ChevronDown } from 'lucide-react';

interface RunningBot {
  bot_id: string;
  bot_name: string;
  username: string;
  status: string;
  messages_sent: number;
  started_at: string;
  current_step: string;
}

export default function RunningBotsNotification() {
  const [runningBot, setRunningBot] = useState<RunningBot | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isVisible, setIsVisible] = useState(true);

  useEffect(() => {
    const checkRunningBots = async () => {
      try {
        const token = localStorage.getItem('token');
        if (!token) return;

        const response = await fetch('/api/telegram/status', {
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });

        if (response.ok) {
          const data = await response.json();
          if (data.is_running) {
            setRunningBot({
              bot_id: data.bot_id,
              bot_name: data.bot_name || 'Bot',
              username: data.username || '',
              status: data.status,
              messages_sent: data.messages_sent || 0,
              started_at: data.started_at,
              current_step: data.current_step || 'Running'
            });
          } else {
            setRunningBot(null);
          }
        }
      } catch (error) {
        // Silently ignore errors
      }
    };

    // Check immediately
    checkRunningBots();

    // Poll every 5 seconds
    const interval = setInterval(checkRunningBots, 5000);

    return () => clearInterval(interval);
  }, []);

  if (!runningBot || !isVisible) return null;

  const formatUptime = (startedAt: string) => {
    const start = new Date(startedAt);
    const now = new Date();
    const diff = Math.floor((now.getTime() - start.getTime()) / 1000);

    const hours = Math.floor(diff / 3600);
    const minutes = Math.floor((diff % 3600) / 60);
    const seconds = diff % 60;

    if (hours > 0) {
      return `${hours}h ${minutes}m`;
    } else if (minutes > 0) {
      return `${minutes}m ${seconds}s`;
    }
    return `${seconds}s`;
  };

  return (
    <div className="fixed bottom-4 right-4 z-50">
      <div className="bg-gray-900 text-white rounded-lg shadow-2xl border border-gray-700 overflow-hidden min-w-[280px]">
        {/* Header */}
        <div
          className="flex items-center justify-between px-3 py-2 bg-green-600 cursor-pointer"
          onClick={() => setIsExpanded(!isExpanded)}
        >
          <div className="flex items-center gap-2">
            <div className="relative">
              <MessageCircle size={18} />
              <span className="absolute -top-1 -right-1 w-2 h-2 bg-green-300 rounded-full animate-pulse" />
            </div>
            <span className="font-medium text-sm">Telegram Bot Running</span>
          </div>
          <div className="flex items-center gap-1">
            {isExpanded ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
            <button
              onClick={(e) => { e.stopPropagation(); setIsVisible(false); }}
              className="ml-1 hover:bg-green-700 rounded p-0.5"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {/* Content */}
        {isExpanded && (
          <div className="px-3 py-2 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-400">Bot:</span>
              <span className="font-medium">{runningBot.bot_name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Account:</span>
              <span className="font-medium">@{runningBot.username}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Messages:</span>
              <span className="font-medium text-green-400">{runningBot.messages_sent}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Uptime:</span>
              <span className="font-medium">{formatUptime(runningBot.started_at)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Status:</span>
              <span className="font-medium text-green-400">{runningBot.current_step}</span>
            </div>
          </div>
        )}

        {/* Collapsed mini view */}
        {!isExpanded && (
          <div className="px-3 py-1.5 flex items-center justify-between text-xs text-gray-300">
            <span>@{runningBot.username}</span>
            <span className="text-green-400">{runningBot.messages_sent} msgs</span>
          </div>
        )}
      </div>
    </div>
  );
}
