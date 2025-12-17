'use client';

import { memo } from 'react';
import { NodeProps } from '@xyflow/react';
import { BaseNode } from './BaseNode';
import { StartNodeData } from '@/lib/types';

function StartNode({ data, selected }: NodeProps) {
  const nodeData = data as StartNodeData;

  return (
    <BaseNode
      type="start"
      label={nodeData.label}
      selected={selected}
      hasInput={false}
      hasOutput={true}
    >
      <div className="text-sm" style={{ color: 'var(--muted)' }}>
        Trigger: <span className="text-white">{nodeData.trigger || 'On Message'}</span>
      </div>
    </BaseNode>
  );
}

export default memo(StartNode);
