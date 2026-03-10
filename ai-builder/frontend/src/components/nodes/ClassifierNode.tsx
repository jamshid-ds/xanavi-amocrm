'use client';

import { memo } from 'react';
import { NodeProps } from '@xyflow/react';
import { BaseNode } from './BaseNode';
import { ClassifierNodeData } from '@/lib/types';
import { useLanguage } from '@/lib/LanguageContext';

function ClassifierNode({ data, selected }: NodeProps) {
  const nodeData = data as ClassifierNodeData;
  const { t } = useLanguage();

  // Get first line of instructions for preview
  const instructionsPreview = (nodeData.instructions || '')
    .split('\n')[0]
    .slice(0, 50) + ((nodeData.instructions || '').length > 50 ? '...' : '');

  return (
    <BaseNode
      type="classifier"
      label={nodeData.label}
      selected={selected}
      hasOutput={true}
    >
      <div className="space-y-2">
        {/* Model info */}
        <div
          className="text-xs px-2 py-1.5 rounded-md"
          style={{ background: 'var(--background)', color: 'var(--muted)' }}
        >
          {nodeData.provider || 'gemini'} / {nodeData.model || 'gemini-2.0-flash'}
        </div>

        {/* Instructions preview */}
        {instructionsPreview && (
          <div
            className="text-xs px-2 py-1.5 rounded-md font-mono"
            style={{ background: 'var(--background)', color: 'var(--foreground)' }}
          >
            {instructionsPreview}
          </div>
        )}

        {/* Output variable */}
        <div className="text-xs px-2 py-1" style={{ color: 'var(--muted)' }}>
          → {nodeData.outputVariable || 'output_parsed'}
        </div>
      </div>
    </BaseNode>
  );
}

export default memo(ClassifierNode);
