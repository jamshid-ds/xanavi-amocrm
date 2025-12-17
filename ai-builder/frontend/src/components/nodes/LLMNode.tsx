'use client';

import { memo } from 'react';
import { NodeProps } from '@xyflow/react';
import { BaseNode } from './BaseNode';
import { LLMNodeData } from '@/lib/types';
import { Wrench } from 'lucide-react';

const TOOL_LABELS: Record<string, string> = {
  stats: 'Stats',
  operators: 'Operators',
  quality: 'Quality',
  objections: 'Objections',
  search: 'Search'
};

function LLMNode({ data, selected }: NodeProps) {
  const nodeData = data as LLMNodeData;

  return (
    <BaseNode type="llm" label={nodeData.label} selected={selected}>
      <div className="space-y-2 text-sm">
        <div className="flex items-center justify-between">
          <span style={{ color: 'var(--muted)' }}>Provider</span>
          <span className="px-2 py-1 rounded text-xs" style={{ background: 'var(--background)' }}>
            {nodeData.provider || 'gemini'}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span style={{ color: 'var(--muted)' }}>Model</span>
          <span className="px-2 py-1 rounded text-xs" style={{ background: 'var(--background)' }}>
            {nodeData.model || 'gemini-2.5-flash'}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span style={{ color: 'var(--muted)' }}>Temperature</span>
          <span>{nodeData.temperature || 0.7}</span>
        </div>
        {nodeData.enableTools && nodeData.tools && nodeData.tools.length > 0 && (
          <div className="pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
            <div className="flex items-center gap-1 mb-1.5">
              <Wrench className="w-3 h-3" style={{ color: 'var(--primary)' }} />
              <span style={{ color: 'var(--muted)' }}>Tools ({nodeData.tools.length})</span>
            </div>
            <div className="flex flex-wrap gap-1">
              {nodeData.tools.map(tool => (
                <span
                  key={tool}
                  className="px-1.5 py-0.5 rounded text-xs"
                  style={{ background: 'var(--primary-dim)', color: 'var(--primary)' }}
                >
                  {TOOL_LABELS[tool] || tool}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </BaseNode>
  );
}

export default memo(LLMNode);
