'use client';

import { memo } from 'react';
import { NodeProps } from '@xyflow/react';
import { BaseNode } from './BaseNode';
import { ExtractorNodeData } from '@/lib/types';
import { useLanguage } from '@/lib/LanguageContext';

function ExtractorNode({ data, selected }: NodeProps) {
  const nodeData = data as ExtractorNodeData;
  const schemaFields = Object.keys(nodeData.schema || {});
  const { t } = useLanguage();

  return (
    <BaseNode type="extractor" label={nodeData.label} selected={selected}>
      <div className="space-y-2 text-sm">
        <div className="flex items-center justify-between">
          <span style={{ color: 'var(--muted)' }}>{t('input')}</span>
          <code className="text-xs px-2 py-1 rounded" style={{ background: 'var(--background)' }}>
            ${nodeData.inputVariable || 'input'}
          </code>
        </div>
        <div className="p-2 rounded-lg" style={{ background: 'var(--background)' }}>
          {schemaFields.length > 0 ? (
            <div className="space-y-1">
              {schemaFields.slice(0, 3).map(field => (
                <div key={field} className="flex items-center gap-2">
                  <span className="text-xs" style={{ color: 'var(--muted)' }}>{field}:</span>
                  <span className="text-xs" style={{ color: 'var(--secondary)' }}>
                    {(nodeData.schema as Record<string, { type: string }>)[field]?.type}
                  </span>
                </div>
              ))}
              {schemaFields.length > 3 && (
                <span className="text-xs" style={{ color: 'var(--muted)' }}>
                  +{schemaFields.length - 3} {t('more')}
                </span>
              )}
            </div>
          ) : (
            <span style={{ color: 'var(--muted)' }}>{t('noSchemaDefined')}</span>
          )}
        </div>
      </div>
    </BaseNode>
  );
}

export default memo(ExtractorNode);
