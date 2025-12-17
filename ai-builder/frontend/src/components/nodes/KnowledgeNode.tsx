'use client';

import { memo } from 'react';
import { NodeProps } from '@xyflow/react';
import { BaseNode } from './BaseNode';
import { KnowledgeNodeData } from '@/lib/types';

function KnowledgeNode({ data, selected }: NodeProps) {
  const nodeData = data as KnowledgeNodeData;

  return (
    <BaseNode type="knowledge" label={nodeData.label} selected={selected}>
      <div className="space-y-2 text-sm">
        <div className="flex items-center justify-between">
          <span style={{ color: 'var(--muted)' }}>Top K</span>
          <span>{nodeData.topK || 3}</span>
        </div>
        <div className="flex items-center justify-between">
          <span style={{ color: 'var(--muted)' }}>Threshold</span>
          <span>{nodeData.threshold || 0.75}</span>
        </div>
        {nodeData.knowledgeBaseId && (
          <div className="px-2 py-1 rounded text-xs truncate" style={{ background: 'var(--background)' }}>
            KB: {nodeData.knowledgeBaseId.slice(0, 8)}...
          </div>
        )}
      </div>
    </BaseNode>
  );
}

export default memo(KnowledgeNode);
