'use client';

import { memo } from 'react';
import { NodeProps } from '@xyflow/react';
import { BaseNode } from './BaseNode';
import { AgentRouterNodeData } from '@/lib/types';
import { useLanguage } from '@/lib/LanguageContext';
import { Brain, Sparkles, Package, Percent, MessageCircle, Bot } from 'lucide-react';

// Agent icon mapping
const AGENT_ICONS: Record<string, typeof Brain> = {
  brain: Brain,
  package: Package,
  percent: Percent,
  'shopping-cart': Package,
  'message-circle': MessageCircle,
  bot: Bot,
  sparkles: Sparkles,
};

const AGENT_ICON_COLORS: Record<string, string> = {
  brain: '#8b5cf6',
  package: '#3b82f6',
  percent: '#f97316',
  'shopping-cart': '#22c55e',
  'message-circle': '#06b6d4',
  bot: '#ec4899',
  sparkles: '#eab308',
};

function AgentRouterNode({ data, selected }: NodeProps) {
  const nodeData = data as AgentRouterNodeData;
  const agent = nodeData.agent;
  const { t } = useLanguage();

  const IconComponent = agent ? (AGENT_ICONS[agent.icon] || Brain) : Brain;
  const iconColor = agent ? (AGENT_ICON_COLORS[agent.icon] || '#8b5cf6') : '#8b5cf6';

  return (
    <BaseNode
      type="agentRouter"
      label={nodeData.label}
      selected={selected}
    >
      <div className="space-y-2">
        {/* Agent Info */}
        {!agent ? (
          <div
            className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs"
            style={{ background: 'var(--background)', color: 'var(--muted)' }}
          >
            <Brain className="w-4 h-4 opacity-50" />
            <span>{t('noAgentsConfigured') || 'No agent configured'}</span>
          </div>
        ) : (
          <div
            className="flex items-center gap-2 px-3 py-2 rounded-lg"
            style={{ background: 'var(--background)', border: '1px solid var(--border)' }}
          >
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
              style={{ background: `${iconColor}15` }}
            >
              <IconComponent className="w-4 h-4" style={{ color: iconColor }} />
            </div>
            <div className="flex-1 min-w-0">
              <span className="text-sm font-medium truncate block">{agent.name}</span>
              <span className="text-[10px] text-muted truncate block">
                {agent.provider} / {agent.model}
              </span>
            </div>
          </div>
        )}

        {/* Output Variable */}
        <div className="text-xs px-2 py-1" style={{ color: 'var(--muted)' }}>
          → {nodeData.outputVariable || 'agent_response'}
        </div>
      </div>
    </BaseNode>
  );
}

export default memo(AgentRouterNode);
