'use client';

import { memo } from 'react';
import { NodeProps, Handle, Position } from '@xyflow/react';
import { BaseNode } from './BaseNode';
import { LogicNodeData } from '@/lib/types';
import { useLanguage } from '@/lib/LanguageContext';

function LogicNode({ data, selected }: NodeProps) {
  const nodeData = data as LogicNodeData;
  const { t } = useLanguage();

  return (
    <BaseNode
      type="logic"
      label={nodeData.label}
      selected={selected}
      hasOutput={false}
    >
      <div className="space-y-2 text-sm">
        <div className="flex items-center justify-between mb-2">
          <span style={{ color: 'var(--muted)' }}>{t('logic')}</span>
          <span className="px-2 py-1 rounded text-xs font-bold" style={{ background: 'var(--warning)', color: '#000' }}>
            {nodeData.logic?.toUpperCase() || 'AND'}
          </span>
        </div>

        <div className="flex items-center justify-between px-3 py-2 rounded-lg relative" style={{ background: 'rgba(34, 197, 94, 0.1)' }}>
          <span style={{ color: 'var(--success)' }}>{t('nodeTrue')}</span>
          <Handle
            type="source"
            position={Position.Right}
            id="true"
            style={{ background: 'var(--success)', right: '-24px' }}
          />
        </div>

        <div className="flex items-center justify-between px-3 py-2 rounded-lg relative" style={{ background: 'rgba(239, 68, 68, 0.1)' }}>
          <span style={{ color: 'var(--danger)' }}>{t('nodeFalse')}</span>
          <Handle
            type="source"
            position={Position.Right}
            id="false"
            style={{ background: 'var(--danger)', right: '-24px' }}
          />
        </div>
      </div>
    </BaseNode>
  );
}

export default memo(LogicNode);
