'use client';

import { memo } from 'react';
import { NodeProps, Handle, Position } from '@xyflow/react';
import { BaseNode } from './BaseNode';
import { LeadScoringNodeData } from '@/lib/types';
import { useLanguage } from '@/lib/LanguageContext';
import { Flame, ThermometerSun, Snowflake } from 'lucide-react';

function LeadScoringNode({ data, selected }: NodeProps) {
  const nodeData = data as LeadScoringNodeData;
  const { t } = useLanguage();

  return (
    <BaseNode
      type="leadScoring"
      label={nodeData.label}
      selected={selected}
      hasOutput={false}
    >
      <div className="space-y-2 text-sm">
        {/* Thresholds */}
        <div className="flex items-center justify-between text-xs">
          <div className="flex items-center gap-1">
            <Flame className="w-3 h-3" style={{ color: '#ef4444' }} />
            <span style={{ color: 'var(--muted)' }}>Hot</span>
          </div>
          <span style={{ color: '#ef4444' }}>
            {nodeData.hotThreshold || 70}%+
          </span>
        </div>
        <div className="flex items-center justify-between text-xs">
          <div className="flex items-center gap-1">
            <ThermometerSun className="w-3 h-3" style={{ color: '#f59e0b' }} />
            <span style={{ color: 'var(--muted)' }}>Warm</span>
          </div>
          <span style={{ color: '#f59e0b' }}>
            {nodeData.warmThreshold || 40}%+
          </span>
        </div>
        <div className="flex items-center justify-between text-xs">
          <div className="flex items-center gap-1">
            <Snowflake className="w-3 h-3" style={{ color: '#3b82f6' }} />
            <span style={{ color: 'var(--muted)' }}>Cold</span>
          </div>
          <span style={{ color: '#3b82f6' }}>
            &lt;{nodeData.warmThreshold || 40}%
          </span>
        </div>

        {/* Output handles indicators */}
        <div className="pt-2 border-t mt-2" style={{ borderColor: 'var(--border)' }}>
          <div className="text-xs" style={{ color: 'var(--muted)' }}>
            {t('outputVariable' as any) || 'Output'}: {nodeData.scoreVariable || 'lead_temperature'}
          </div>
        </div>
      </div>

      {/* Custom output handles for hot/warm/cold */}
      <Handle
        type="source"
        position={Position.Right}
        id="hot"
        style={{
          background: '#ef4444',
          top: '35%'
        }}
      />
      <Handle
        type="source"
        position={Position.Right}
        id="warm"
        style={{
          background: '#f59e0b',
          top: '55%'
        }}
      />
      <Handle
        type="source"
        position={Position.Right}
        id="cold"
        style={{
          background: '#3b82f6',
          top: '75%'
        }}
      />
    </BaseNode>
  );
}

export default memo(LeadScoringNode);
