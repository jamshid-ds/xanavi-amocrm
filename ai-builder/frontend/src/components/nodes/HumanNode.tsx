'use client';

import { memo } from 'react';
import { NodeProps } from '@xyflow/react';
import { BaseNode } from './BaseNode';
import { HumanNodeData } from '@/lib/types';
import { Bell, BellOff } from 'lucide-react';
import { useLanguage } from '@/lib/LanguageContext';

function HumanNode({ data, selected }: NodeProps) {
  const nodeData = data as HumanNodeData;
  const { t } = useLanguage();

  return (
    <BaseNode
      type="human"
      label={nodeData.label}
      selected={selected}
      hasOutput={false}
    >
      <div className="space-y-2 text-sm">
        <div className="p-2 rounded-lg" style={{ background: 'var(--background)' }}>
          <span style={{ color: 'var(--muted)' }}>
            {nodeData.reason || t('userRequestedAssistance')}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span style={{ color: 'var(--muted)' }}>{t('notifyAdmin')}</span>
          {nodeData.notifyAdmin ? (
            <Bell className="w-4 h-4" style={{ color: 'var(--warning)' }} />
          ) : (
            <BellOff className="w-4 h-4" style={{ color: 'var(--muted)' }} />
          )}
        </div>
      </div>
    </BaseNode>
  );
}

export default memo(HumanNode);
