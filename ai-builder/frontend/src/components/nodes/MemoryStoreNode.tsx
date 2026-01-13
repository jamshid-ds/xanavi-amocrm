'use client';

import { memo } from 'react';
import { NodeProps } from '@xyflow/react';
import { BaseNode } from './BaseNode';
import { MemoryStoreNodeData } from '@/lib/types';
import { useLanguage } from '@/lib/LanguageContext';

function MemoryStoreNode({ data, selected }: NodeProps) {
  const nodeData = data as MemoryStoreNodeData;
  const { t } = useLanguage();

  const actionLabels: Record<string, string> = {
    save: 'Save',
    load: 'Load',
    update: 'Update',
    clear: 'Clear'
  };

  return (
    <BaseNode type="memoryStore" label={nodeData.label} selected={selected}>
      <div className="space-y-2 text-sm">
        <div className="flex items-center justify-between">
          <span style={{ color: 'var(--muted)' }}>{t('action' as any) || 'Action'}</span>
          <span
            className="px-2 py-1 rounded text-xs font-medium"
            style={{
              background: nodeData.action === 'save' ? 'var(--success-dim)' :
                         nodeData.action === 'load' ? 'var(--info-dim)' :
                         nodeData.action === 'clear' ? 'var(--danger-dim)' : 'var(--warning-dim)',
              color: nodeData.action === 'save' ? 'var(--success)' :
                     nodeData.action === 'load' ? 'var(--info)' :
                     nodeData.action === 'clear' ? 'var(--danger)' : 'var(--warning)'
            }}
          >
            {actionLabels[nodeData.action || 'save']}
          </span>
        </div>
        {nodeData.fields && nodeData.fields.length > 0 && (
          <div className="pt-2 border-t" style={{ borderColor: 'var(--border)' }}>
            <span className="text-xs" style={{ color: 'var(--muted)' }}>
              {nodeData.fields.length} field(s)
            </span>
            <div className="flex flex-wrap gap-1 mt-1">
              {nodeData.fields.slice(0, 3).map((field, i) => (
                <span
                  key={i}
                  className="px-1.5 py-0.5 rounded text-xs"
                  style={{ background: 'var(--background)', color: 'var(--muted)' }}
                >
                  {field.key}
                </span>
              ))}
              {nodeData.fields.length > 3 && (
                <span className="text-xs" style={{ color: 'var(--muted)' }}>
                  +{nodeData.fields.length - 3} {t('more' as any)}
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </BaseNode>
  );
}

export default memo(MemoryStoreNode);
