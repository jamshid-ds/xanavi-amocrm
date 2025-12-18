'use client';

import { memo } from 'react';
import { NodeProps, Handle, Position } from '@xyflow/react';
import { BaseNode } from './BaseNode';
import { RouterNodeData } from '@/lib/types';
import { useLanguage } from '@/lib/LanguageContext';

function RouterNode({ data, selected }: NodeProps) {
  const nodeData = data as RouterNodeData;
  const routes = nodeData.routes || [];
  const { t } = useLanguage();

  return (
    <BaseNode
      type="router"
      label={nodeData.label}
      selected={selected}
      hasOutput={false}
    >
      <div className="space-y-2">
        {routes.map((route, index) => (
          <div
            key={route.id}
            className="flex items-center justify-between px-3 py-2 rounded-lg relative"
            style={{ background: 'var(--background)' }}
          >
            <span className="text-sm">{route.name}</span>
            <Handle
              type="source"
              position={Position.Right}
              id={route.id}
              style={{
                background: '#f59e0b',
                right: '-24px',
                top: '50%',
                transform: 'translateY(-50%)'
              }}
            />
          </div>
        ))}
        {nodeData.fallbackRoute && (
          <div
            className="flex items-center justify-between px-3 py-2 rounded-lg relative"
            style={{ background: 'rgba(239, 68, 68, 0.1)' }}
          >
            <span className="text-sm" style={{ color: 'var(--danger)' }}>{t('fallback')}</span>
            <Handle
              type="source"
              position={Position.Right}
              id="fallback"
              style={{
                background: 'var(--danger)',
                right: '-24px',
                top: '50%',
                transform: 'translateY(-50%)'
              }}
            />
          </div>
        )}
      </div>
    </BaseNode>
  );
}

export default memo(RouterNode);
