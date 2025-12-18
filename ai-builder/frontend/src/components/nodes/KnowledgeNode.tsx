'use client';

import { memo } from 'react';
import { NodeProps } from '@xyflow/react';
import { BaseNode } from './BaseNode';
import { KnowledgeNodeData } from '@/lib/types';
import { useLanguage } from '@/lib/LanguageContext';

function KnowledgeNode({ data, selected }: NodeProps) {
  const nodeData = data as KnowledgeNodeData;
  const { t } = useLanguage();

  return (
    <BaseNode type="knowledge" label={nodeData.label} selected={selected}>
      <div className="space-y-2 text-sm">
        <div className="flex items-center justify-between">
          <span style={{ color: 'var(--muted)' }}>{t('topK')}</span>
          <span>{nodeData.topK || 3}</span>
        </div>
        <div className="flex items-center justify-between">
          <span style={{ color: 'var(--muted)' }}>{t('threshold')}</span>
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
