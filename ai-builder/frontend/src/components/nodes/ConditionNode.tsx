'use client';

import { memo } from 'react';
import { NodeProps, Handle, Position } from '@xyflow/react';
import { BaseNode } from './BaseNode';
import { ConditionNodeData } from '@/lib/types';
import { useLanguage } from '@/lib/LanguageContext';

function ConditionNode({ data, selected }: NodeProps) {
  const nodeData = data as ConditionNodeData;
  const branches = nodeData.branches || [];
  const { t } = useLanguage();

  return (
    <BaseNode
      type="condition"
      label={nodeData.label}
      selected={selected}
      hasOutput={false}
    >
      <div className="space-y-2">
        {/* Branches with handles */}
        {branches.map((branch, index) => {
          const isDefault = branch.id === nodeData.defaultBranchId || !branch.expression;

          return (
            <div
              key={branch.id}
              className="flex items-center justify-between px-3 py-2 rounded-lg relative"
              style={{
                background: isDefault ? 'rgba(239, 68, 68, 0.1)' : 'var(--background)'
              }}
            >
              <div className="flex-1 min-w-0">
                <span
                  className="text-sm font-medium"
                  style={{ color: isDefault ? 'var(--danger)' : 'inherit' }}
                >
                  {branch.name}
                </span>
                {branch.expression && (
                  <div
                    className="text-xs truncate font-mono"
                    style={{ color: 'var(--muted)', maxWidth: '150px' }}
                  >
                    {branch.expression}
                  </div>
                )}
              </div>
              <Handle
                type="source"
                position={Position.Right}
                id={branch.id}
                style={{
                  background: isDefault ? 'var(--danger)' : '#06b6d4',
                  right: '-24px',
                  top: '50%',
                  transform: 'translateY(-50%)'
                }}
              />
            </div>
          );
        })}
      </div>
    </BaseNode>
  );
}

export default memo(ConditionNode);
