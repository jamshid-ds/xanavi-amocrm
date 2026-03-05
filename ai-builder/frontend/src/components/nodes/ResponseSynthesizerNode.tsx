'use client';

import { memo } from 'react';
import { NodeProps } from '@xyflow/react';
import { BaseNode } from './BaseNode';
import { ResponseSynthesizerNodeData } from '@/lib/types';
import { useLanguage } from '@/lib/LanguageContext';

function ResponseSynthesizerNode({ data, selected }: NodeProps) {
  const nodeData = data as ResponseSynthesizerNodeData;
  const { t } = useLanguage();

  return (
    <BaseNode
      type="responseSynthesizer"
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
          {nodeData.provider || 'gemini'} / {nodeData.model || 'gemini-2.5-flash'}
        </div>

        {/* Synthesis mode */}
        <div
          className="text-xs px-2 py-1.5 rounded-md"
          style={{ background: 'var(--background)', color: 'var(--foreground)' }}
        >
          {nodeData.skipIfSingle ? 'Skip if single' : 'Always synthesize'}
        </div>

        {/* Variables */}
        <div className="text-xs px-2 py-1" style={{ color: 'var(--muted)' }}>
          {nodeData.inputVariable || 'parallel_responses'} → {nodeData.outputVariable || 'synthesized_response'}
        </div>
      </div>
    </BaseNode>
  );
}

export default memo(ResponseSynthesizerNode);
