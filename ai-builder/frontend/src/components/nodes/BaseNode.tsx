'use client';

import { memo, ReactNode } from 'react';
import { Handle, Position, NodeProps } from '@xyflow/react';
import { NodeType, NodeData } from '@/lib/types';
import {
  Play, Sparkles, GitBranch, Database, Globe,
  MessageSquare, GitMerge, FileJson, UserCog, Send
} from 'lucide-react';

interface BaseNodeProps {
  type: NodeType;
  label: string;
  children?: ReactNode;
  selected?: boolean;
  hasInput?: boolean;
  hasOutput?: boolean;
  outputHandles?: { id: string; label?: string }[];
}

const nodeIcons: Record<NodeType, typeof Play> = {
  start: Play,
  llm: Sparkles,
  router: GitBranch,
  knowledge: Database,
  api: Globe,
  userInput: MessageSquare,
  logic: GitMerge,
  extractor: FileJson,
  human: UserCog,
  response: Send
};

const nodeColors: Record<NodeType, string> = {
  start: '#22c55e',
  llm: '#6366f1',
  router: '#f59e0b',
  knowledge: '#06b6d4',
  api: '#8b5cf6',
  userInput: '#ec4899',
  logic: '#f97316',
  extractor: '#14b8a6',
  human: '#ef4444',
  response: '#22c55e'
};

const nodeLabels: Record<NodeType, string> = {
  start: 'START',
  llm: 'LLM GENERATION',
  router: 'SEMANTIC ROUTER',
  knowledge: 'KNOWLEDGE BASE',
  api: 'API ACTION',
  userInput: 'USER INPUT',
  logic: 'LOGIC / CONDITION',
  extractor: 'STRUCTURED EXTRACTOR',
  human: 'HUMAN TAKEOVER',
  response: 'RESPONSE'
};

export function BaseNode({
  type,
  label,
  children,
  selected,
  hasInput = true,
  hasOutput = true,
  outputHandles
}: BaseNodeProps) {
  const Icon = nodeIcons[type];
  const color = nodeColors[type];

  return (
    <div className={`custom-node node-${type}`}>
      {hasInput && (
        <Handle
          type="target"
          position={Position.Left}
          style={{ background: color }}
        />
      )}

      <div className="custom-node-header" style={{ borderLeftColor: color }}>
        <div
          className="w-10 h-10 rounded-xl flex items-center justify-center transition-transform"
          style={{
            background: `linear-gradient(135deg, ${color}25 0%, ${color}10 100%)`,
            boxShadow: `0 2px 8px ${color}20`
          }}
        >
          <Icon className="w-5 h-5" style={{ color }} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="custom-node-label truncate">{label}</div>
          <div className="custom-node-type">{nodeLabels[type]}</div>
        </div>
      </div>

      {children && (
        <div className="custom-node-body">
          {children}
        </div>
      )}

      {hasOutput && !outputHandles && (
        <Handle
          type="source"
          position={Position.Right}
          style={{ background: color }}
        />
      )}

      {outputHandles && outputHandles.map((handle, index) => (
        <Handle
          key={handle.id}
          type="source"
          position={Position.Right}
          id={handle.id}
          style={{
            background: color,
            top: `${30 + (index + 1) * 30}px`
          }}
        />
      ))}
    </div>
  );
}

export default memo(BaseNode);
