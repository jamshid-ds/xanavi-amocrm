'use client';

import { useCallback, useRef } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  ReactFlowProvider,
  Node,
  BackgroundVariant,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import { nodeTypes } from '@/components/nodes';
import { useFlowStore } from '@/lib/store';
import { NodeType } from '@/lib/types';
import { useLanguage } from '@/lib/LanguageContext';
import NodeLibrary from './NodeLibrary';
import NodeConfigPanel from './NodeConfigPanel';

export default function FlowEditor() {
  const reactFlowWrapper = useRef<HTMLDivElement>(null);
  const { t } = useLanguage();
  const {
    nodes,
    edges,
    selectedNode,
    onNodesChange,
    onEdgesChange,
    onConnect,
    addNode,
    selectNode
  } = useFlowStore();

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }, []);

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();

      const type = event.dataTransfer.getData('application/reactflow') as NodeType;
      if (!type || !reactFlowWrapper.current) return;

      const bounds = reactFlowWrapper.current.getBoundingClientRect();
      const position = {
        x: event.clientX - bounds.left - 140,
        y: event.clientY - bounds.top - 20,
      };

      addNode(type, position);
    },
    [addNode]
  );

  const onDragStart = (event: React.DragEvent, nodeType: NodeType) => {
    event.dataTransfer.setData('application/reactflow', nodeType);
    event.dataTransfer.effectAllowed = 'move';
  };

  const onNodeClick = useCallback(
    (_: React.MouseEvent, node: Node) => {
      selectNode(node as any);
    },
    [selectNode]
  );

  const onPaneClick = useCallback(() => {
    selectNode(null);
  }, [selectNode]);

  return (
    <div className="flex h-full">
      {/* Node Library */}
      <NodeLibrary onDragStart={onDragStart} />

      {/* Flow Canvas */}
      <div
        className="flex-1 h-full relative"
        ref={reactFlowWrapper}
        style={{ background: 'var(--background)' }}
      >
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onDrop={onDrop}
          onDragOver={onDragOver}
          onNodeClick={onNodeClick}
          onPaneClick={onPaneClick}
          nodeTypes={nodeTypes}
          fitView
          snapToGrid
          snapGrid={[15, 15]}
          defaultEdgeOptions={{
            type: 'smoothstep',
            animated: true,
            style: { strokeWidth: 2 }
          }}
          proOptions={{ hideAttribution: true }}
        >
          <Background
            color="var(--border)"
            gap={20}
            variant={BackgroundVariant.Dots}
            size={1}
          />
          <Controls
            showInteractive={false}
            position="bottom-left"
            style={{ left: '16px', bottom: '16px' }}
          />
          <MiniMap
            nodeColor={(node) => {
              const colors: Record<string, string> = {
                start: '#22c55e',
                llm: '#6366f1',
                router: '#f59e0b',
                knowledge: '#06b6d4',
                api: '#8b5cf6',
                input: '#ec4899',
                userInput: '#ec4899',
                logic: '#f97316',
                extractor: '#14b8a6',
                human: '#ef4444',
                response: '#22c55e',
                memoryStore: '#a855f7',
                leadScoring: '#f43f5e',
                agentRouter: '#8b5cf6',
              };
              return colors[node.type || ''] || '#71717a';
            }}
            maskColor="rgba(0, 0, 0, 0.85)"
            style={{
              right: '16px',
              bottom: '16px',
            }}
            pannable
            zoomable
          />
        </ReactFlow>

        {/* Empty state hint */}
        {nodes.length <= 1 && (
          <div
            className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 text-center pointer-events-none"
            style={{ marginLeft: '40px' }}
          >
            <p className="text-muted text-sm mb-1">{t('dropNodesHint')}</p>
            <p className="text-muted text-xs">{t('orConnectNodes')}</p>
          </div>
        )}
      </div>

      {/* Config Panel */}
      {selectedNode && (
        <NodeConfigPanel
          node={selectedNode}
          onClose={() => selectNode(null)}
        />
      )}
    </div>
  );
}

export function FlowEditorWithProvider() {
  return (
    <ReactFlowProvider>
      <FlowEditor />
    </ReactFlowProvider>
  );
}
