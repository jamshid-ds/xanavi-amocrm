'use client';

import { memo } from 'react';
import { NodeProps } from '@xyflow/react';
import { BaseNode } from './BaseNode';
import { StartNodeData } from '@/lib/types';
import { useLanguage } from '@/lib/LanguageContext';

function StartNode({ data, selected }: NodeProps) {
  const nodeData = data as StartNodeData;
  const { t } = useLanguage();

  const getTriggerText = (trigger: string) => {
    switch (trigger) {
      case 'message': return t('triggerMessage');
      case 'webhook': return t('triggerWebhook');
      case 'scheduled': return t('triggerScheduled');
      default: return t('onMessage');
    }
  };

  return (
    <BaseNode
      type="start"
      label={nodeData.label}
      selected={selected}
      hasInput={false}
      hasOutput={true}
    >
      <div className="text-sm" style={{ color: 'var(--muted)' }}>
        {t('triggerLabel')}: <span className="text-white">{getTriggerText(nodeData.trigger)}</span>
      </div>
    </BaseNode>
  );
}

export default memo(StartNode);
