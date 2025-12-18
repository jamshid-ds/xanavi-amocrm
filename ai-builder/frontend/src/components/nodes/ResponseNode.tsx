'use client';

import { memo } from 'react';
import { NodeProps } from '@xyflow/react';
import { BaseNode } from './BaseNode';
import { ResponseNodeData } from '@/lib/types';
import { useLanguage } from '@/lib/LanguageContext';

function ResponseNode({ data, selected }: NodeProps) {
  const nodeData = data as ResponseNodeData;
  const { t } = useLanguage();

  return (
    <BaseNode
      type="response"
      label={nodeData.label}
      selected={selected}
      hasOutput={false}
    >
      <div className="text-sm" style={{ color: 'var(--muted)' }}>
        {nodeData.message ? (
          <div
            className="p-2 rounded-lg max-h-20 overflow-hidden"
            style={{ background: 'var(--background)' }}
          >
            {nodeData.message.slice(0, 100)}
            {nodeData.message.length > 100 && '...'}
          </div>
        ) : (
          <span>{t('noMessageConfigured')}</span>
        )}
      </div>
    </BaseNode>
  );
}

export default memo(ResponseNode);
