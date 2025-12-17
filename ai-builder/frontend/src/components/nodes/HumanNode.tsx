'use client';

import { memo } from 'react';
import { NodeProps } from '@xyflow/react';
import { BaseNode } from './BaseNode';
import { HumanNodeData } from '@/lib/types';
import { Bell, BellOff } from 'lucide-react';

function HumanNode({ data, selected }: NodeProps) {
  const nodeData = data as HumanNodeData;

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
            {nodeData.reason || 'User requested assistance'}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span style={{ color: 'var(--muted)' }}>Notify Admin</span>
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
