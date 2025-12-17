'use client';

import { memo } from 'react';
import { NodeProps } from '@xyflow/react';
import { BaseNode } from './BaseNode';
import { APINodeData } from '@/lib/types';

function APINode({ data, selected }: NodeProps) {
  const nodeData = data as APINodeData;

  const methodColors: Record<string, string> = {
    GET: '#22c55e',
    POST: '#6366f1',
    PUT: '#f59e0b',
    DELETE: '#ef4444'
  };

  return (
    <BaseNode type="api" label={nodeData.label} selected={selected}>
      <div className="space-y-2 text-sm">
        <div className="flex items-center gap-2">
          <span
            className="px-2 py-1 rounded text-xs font-bold"
            style={{ background: methodColors[nodeData.method || 'POST'], color: '#000' }}
          >
            {nodeData.method || 'POST'}
          </span>
          <span className="truncate" style={{ color: 'var(--muted)', maxWidth: '180px' }}>
            {nodeData.url || 'https://api.example.com'}
          </span>
        </div>
      </div>
    </BaseNode>
  );
}

export default memo(APINode);
