'use client';

import { memo } from 'react';
import { NodeProps } from '@xyflow/react';
import { BaseNode } from './BaseNode';
import { InputNodeData } from '@/lib/types';
import { useLanguage } from '@/lib/LanguageContext';

function InputNode({ data, selected }: NodeProps) {
  const nodeData = data as InputNodeData;
  const { t } = useLanguage();

  return (
    <BaseNode type="userInput" label={nodeData.label} selected={selected}>
      <div className="space-y-2 text-sm">
        <div className="flex items-center justify-between">
          <span style={{ color: 'var(--muted)' }}>{t('type')}</span>
          <span className="px-2 py-1 rounded text-xs" style={{ background: 'var(--background)' }}>
            {nodeData.inputType || 'text'}
          </span>
        </div>
        <div className="p-2 rounded-lg" style={{ background: 'var(--background)' }}>
          <span style={{ color: 'var(--muted)' }}>
            {nodeData.prompt || t('enterPrompt')}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span style={{ color: 'var(--muted)' }}>{t('saveTo')}</span>
          <code className="text-xs px-2 py-1 rounded" style={{ background: 'var(--secondary)', color: '#fff' }}>
            ${nodeData.saveToVariable || 'input'}
          </code>
        </div>
      </div>
    </BaseNode>
  );
}

export default memo(InputNode);
