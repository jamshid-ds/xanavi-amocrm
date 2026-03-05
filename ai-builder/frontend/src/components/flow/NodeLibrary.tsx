'use client';

import { memo, useState } from 'react';
import { NODE_LIBRARY, NodeLibraryItem, NodeType } from '@/lib/types';
import { useLanguage } from '@/lib/LanguageContext';
import {
  Play, Sparkles, GitBranch, Database, Globe,
  MessageSquare, GitMerge, FileJson, UserCog, Send,
  Search, ChevronDown, ChevronRight, Layers,
  Brain, Thermometer, ShoppingCart, Crosshair
} from 'lucide-react';

const icons: Record<string, typeof Play> = {
  Play,
  Sparkles,
  GitBranch,
  Database,
  Globe,
  MessageSquare,
  GitMerge,
  FileJson,
  UserCog,
  Send,
  Brain,
  Thermometer,
  ShoppingCart,
  Crosshair
};

interface NodeLibraryProps {
  onDragStart: (event: React.DragEvent, nodeType: NodeType) => void;
}

function NodeLibrary({ onDragStart }: NodeLibraryProps) {
  const { t } = useLanguage();
  const [search, setSearch] = useState('');

  const categories = [
    { id: 'ai', label: t('categoryAI'), icon: Sparkles },
    { id: 'flow', label: t('categoryFlow'), icon: GitMerge },
    { id: 'data', label: t('categoryData'), icon: Database },
    { id: 'interaction', label: t('categoryInteraction'), icon: MessageSquare }
  ];

  const [expandedCategories, setExpandedCategories] = useState<string[]>(
    ['ai', 'flow', 'data', 'interaction']
  );

  const toggleCategory = (id: string) => {
    setExpandedCategories(prev =>
      prev.includes(id) ? prev.filter(c => c !== id) : [...prev, id]
    );
  };

  const filteredNodes = search
    ? NODE_LIBRARY.filter(n =>
        n.label.toLowerCase().includes(search.toLowerCase()) ||
        n.description.toLowerCase().includes(search.toLowerCase())
      )
    : NODE_LIBRARY;

  return (
    <div
      className="w-72 h-full overflow-hidden flex flex-col"
      style={{
        background: 'var(--card)',
        borderRight: '1px solid var(--border)'
      }}
    >
      {/* Header */}
      <div className="p-4 border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="flex items-center gap-2 mb-3">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center"
            style={{ background: 'var(--primary-dim)' }}
          >
            <Layers className="w-4 h-4" style={{ color: 'var(--primary)' }} />
          </div>
          <div>
            <h3 className="font-semibold text-sm">{t('nodes')}</h3>
            <p className="text-xs text-muted">{t('dragAndDrop')}</p>
          </div>
        </div>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" />
          <input
            type="text"
            placeholder={t('searchNodes')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full text-sm"
            style={{ borderRadius: '10px', paddingLeft: '40px' }}
          />
        </div>
      </div>

      {/* Node List */}
      <div className="flex-1 overflow-y-auto p-3">
        {search ? (
          // Search results
          <div className="flex flex-col gap-3">
            {filteredNodes.length === 0 ? (
              <div className="text-center py-8">
                <Search className="w-8 h-8 mx-auto mb-2 text-muted opacity-50" />
                <p className="text-sm text-muted">{t('nothingFound')}</p>
              </div>
            ) : (
              filteredNodes.map((node) => (
                <NodeItem
                  key={node.type}
                  node={node}
                  onDragStart={onDragStart}
                  t={t}
                />
              ))
            )}
          </div>
        ) : (
          // Categories
          categories.map((category) => {
            const categoryNodes = NODE_LIBRARY.filter(n => n.category === category.id);
            if (categoryNodes.length === 0) return null;

            const isExpanded = expandedCategories.includes(category.id);
            const CategoryIcon = category.icon;

            return (
              <div key={category.id} className="mb-2">
                <button
                  onClick={() => toggleCategory(category.id)}
                  className="w-full flex items-center gap-2 px-2 py-2 rounded-lg hover:bg-[var(--card-hover)] transition-colors"
                >
                  {isExpanded ? (
                    <ChevronDown className="w-4 h-4 text-muted" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-muted" />
                  )}
                  <CategoryIcon className="w-4 h-4 text-muted" />
                  <span className="text-xs font-semibold uppercase tracking-wider flex-1 text-left" style={{ color: 'var(--muted)' }}>
                    {category.label}
                  </span>
                  <span
                    className="text-xs px-1.5 py-0.5 rounded-full"
                    style={{ background: 'var(--background)', color: 'var(--muted)' }}
                  >
                    {categoryNodes.length}
                  </span>
                </button>

                {isExpanded && (
                  <div className="mt-2 pl-2 flex flex-col gap-3">
                    {categoryNodes.map((node) => (
                      <NodeItem
                        key={node.type}
                        node={node}
                        onDragStart={onDragStart}
                        t={t}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Footer hint */}
      <div className="p-3 border-t text-center" style={{ borderColor: 'var(--border)' }}>
        <p className="text-xs text-muted">
          {t('dragToCanvas')}
        </p>
      </div>
    </div>
  );
}

// Map node types to translation keys
const nodeTranslationKeys: Record<NodeType, { label: string; desc: string }> = {
  start: { label: 'nodeStart', desc: 'nodeStartDesc' },
  llm: { label: 'nodeLLM', desc: 'nodeLLMDesc' },
  router: { label: 'nodeRouter', desc: 'nodeRouterDesc' },
  knowledge: { label: 'nodeKnowledge', desc: 'nodeKnowledgeDesc' },
  api: { label: 'nodeAPI', desc: 'nodeAPIDesc' },
  userInput: { label: 'nodeUserInput', desc: 'nodeUserInputDesc' },
  logic: { label: 'nodeLogic', desc: 'nodeLogicDesc' },
  extractor: { label: 'nodeExtractor', desc: 'nodeExtractorDesc' },
  human: { label: 'nodeHuman', desc: 'nodeHumanDesc' },
  response: { label: 'nodeResponse', desc: 'nodeResponseDesc' },
  memoryStore: { label: 'nodeMemoryStore', desc: 'nodeMemoryStoreDesc' },
  leadScoring: { label: 'nodeLeadScoring', desc: 'nodeLeadScoringDesc' },
  orderCollector: { label: 'nodeOrderCollector', desc: 'nodeOrderCollectorDesc' },
  agentRouter: { label: 'nodeAgentRouter', desc: 'nodeAgentRouterDesc' },
  classifier: { label: 'nodeClassifier', desc: 'nodeClassifierDesc' },
  condition: { label: 'nodeCondition', desc: 'nodeConditionDesc' },
  responseSynthesizer: { label: 'nodeResponseSynthesizer', desc: 'nodeResponseSynthesizerDesc' }
};

function NodeItem({
  node,
  onDragStart,
  t
}: {
  node: NodeLibraryItem;
  onDragStart: (event: React.DragEvent, nodeType: NodeType) => void;
  t: (key: any) => string;
}) {
  const Icon = icons[node.icon];

  // Get translation keys for this node type
  const keys = nodeTranslationKeys[node.type];
  const label = t(keys.label);
  const description = t(keys.desc);

  return (
    <div
      draggable
      onDragStart={(e) => onDragStart(e, node.type)}
      className="group flex items-center gap-3 p-2.5 rounded-xl cursor-grab active:cursor-grabbing transition-all hover:scale-[1.02]"
      style={{
        background: 'var(--background)',
        border: '1px solid var(--border)'
      }}
    >
      <div
        className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 transition-transform group-hover:scale-110"
        style={{
          background: `${node.color}15`,
          boxShadow: `0 0 0 1px ${node.color}30`
        }}
      >
        {Icon && <Icon className="w-4 h-4" style={{ color: node.color }} />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium truncate">{label}</div>
        <div className="text-xs truncate" style={{ color: 'var(--muted)' }}>
          {description}
        </div>
      </div>
    </div>
  );
}

export default memo(NodeLibrary);
