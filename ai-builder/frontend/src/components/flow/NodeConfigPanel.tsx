'use client';

import { memo } from 'react';
import { Node } from '@xyflow/react';
import { X, Trash2, Settings, Tag, AlertTriangle, Plus } from 'lucide-react';
import { NodeData, NodeType, LLMNodeData, RouterNodeData, KnowledgeNodeData, APINodeData, InputNodeData, LogicNodeData, ExtractorNodeData, HumanNodeData, ResponseNodeData, StartNodeData, MemoryStoreNodeData, LeadScoringNodeData, OrderCollectorNodeData, NODE_LIBRARY } from '@/lib/types';
import { useFlowStore } from '@/lib/store';
import { useLanguage } from '@/lib/LanguageContext';
import { v4 as uuid } from 'uuid';

interface NodeConfigPanelProps {
  node: Node<NodeData>;
  onClose: () => void;
}

// Translation keys for node descriptions
const nodeDescKeys: Record<NodeType, string> = {
  start: 'nodeStartDesc',
  llm: 'nodeLLMDesc',
  router: 'nodeRouterDesc',
  knowledge: 'nodeKnowledgeDesc',
  api: 'nodeAPIDesc',
  userInput: 'nodeUserInputDesc',
  logic: 'nodeLogicDesc',
  extractor: 'nodeExtractorDesc',
  human: 'nodeHumanDesc',
  response: 'nodeResponseDesc',
  memoryStore: 'nodeMemoryStoreDesc',
  leadScoring: 'nodeLeadScoringDesc',
  orderCollector: 'nodeOrderCollectorDesc'
};

function NodeConfigPanel({ node, onClose }: NodeConfigPanelProps) {
  const { updateNodeData, deleteNode } = useFlowStore();
  const { t } = useLanguage();

  const handleUpdate = (data: Partial<NodeData>) => {
    updateNodeData(node.id, data);
  };

  const handleDelete = () => {
    if (confirm(t('deleteNodeConfirm'))) {
      deleteNode(node.id);
      onClose();
    }
  };

  const nodeInfo = NODE_LIBRARY.find(n => n.type === node.type);
  const nodeDesc = t(nodeDescKeys[node.type as NodeType] as any);

  const renderConfig = () => {
    switch (node.type as NodeType) {
      case 'start':
        return <StartConfig data={node.data as StartNodeData} onUpdate={handleUpdate} t={t} />;
      case 'llm':
        return <LLMConfig data={node.data as LLMNodeData} onUpdate={handleUpdate} t={t} />;
      case 'router':
        return <RouterConfig data={node.data as RouterNodeData} onUpdate={handleUpdate} t={t} />;
      case 'knowledge':
        return <KnowledgeConfig data={node.data as KnowledgeNodeData} onUpdate={handleUpdate} t={t} />;
      case 'api':
        return <APIConfig data={node.data as APINodeData} onUpdate={handleUpdate} t={t} />;
      case 'userInput':
        return <InputConfig data={node.data as InputNodeData} onUpdate={handleUpdate} t={t} />;
      case 'logic':
        return <LogicConfig data={node.data as LogicNodeData} onUpdate={handleUpdate} t={t} />;
      case 'extractor':
        return <ExtractorConfig data={node.data as ExtractorNodeData} onUpdate={handleUpdate} t={t} />;
      case 'human':
        return <HumanConfig data={node.data as HumanNodeData} onUpdate={handleUpdate} t={t} />;
      case 'response':
        return <ResponseConfig data={node.data as ResponseNodeData} onUpdate={handleUpdate} t={t} />;
      case 'memoryStore':
        return <MemoryStoreConfig data={node.data as MemoryStoreNodeData} onUpdate={handleUpdate} t={t} />;
      case 'leadScoring':
        return <LeadScoringConfig data={node.data as LeadScoringNodeData} onUpdate={handleUpdate} t={t} />;
      case 'orderCollector':
        return <OrderCollectorConfig data={node.data as OrderCollectorNodeData} onUpdate={handleUpdate} t={t} />;
      default:
        return <div>{t('errorUnknown')}</div>;
    }
  };

  return (
    <div
      className="w-80 h-full overflow-hidden flex flex-col animate-slide-in-right"
      style={{
        background: 'var(--card)',
        borderLeft: '1px solid var(--border)',
        boxShadow: '-4px 0 16px rgba(0,0,0,0.1)'
      }}
    >
      {/* Header */}
      <div
        className="p-4 flex items-center justify-between"
        style={{ borderBottom: '1px solid var(--border)' }}
      >
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center"
            style={{
              background: nodeInfo ? `${nodeInfo.color}15` : 'var(--background)',
              boxShadow: nodeInfo ? `0 0 0 1px ${nodeInfo.color}30` : 'none'
            }}
          >
            <Settings className="w-5 h-5" style={{ color: nodeInfo?.color || 'var(--foreground)' }} />
          </div>
          <div>
            <h3 className="font-semibold text-sm">{(node.data as NodeData).label}</h3>
            <p className="text-xs text-muted">{nodeDesc}</p>
          </div>
        </div>
        <button onClick={onClose} className="icon-btn" title={t('close')}>
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4">
        {/* Label input */}
        <div className="mb-5">
          <label className="flex items-center gap-2 text-sm font-medium mb-2">
            <Tag className="w-4 h-4 text-muted" />
            {t('name')}
          </label>
          <input
            type="text"
            value={(node.data as NodeData).label}
            onChange={(e) => handleUpdate({ label: e.target.value })}
            style={{ borderRadius: '10px' }}
          />
        </div>

        {/* Node-specific config */}
        <div className="space-y-4">
          {renderConfig()}
        </div>
      </div>

      {/* Footer - Delete button */}
      <div className="p-4" style={{ borderTop: '1px solid var(--border)' }}>
        <button
          onClick={handleDelete}
          className="w-full flex items-center justify-center transition-all hover:opacity-90"
          style={{
            background: 'var(--danger-dim)',
            color: 'var(--danger)',
            padding: '14px 20px',
            borderRadius: '12px',
            fontSize: '15px',
            fontWeight: 600,
            gap: '10px'
          }}
        >
          <Trash2 className="w-5 h-5" />
          {t('deleteNode')}
        </button>
      </div>
    </div>
  );
}

// Helper component for form sections
function FormSection({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div>
      <label className="block text-sm font-medium mb-2">{label}</label>
      {children}
      {hint && <p className="text-xs text-muted mt-1.5">{hint}</p>}
    </div>
  );
}

type TFunc = (key: any) => string;

// Config components for each node type
function StartConfig({ data, onUpdate, t }: { data: StartNodeData; onUpdate: (d: Partial<StartNodeData>) => void; t: TFunc }) {
  return (
    <div className="space-y-4">
      <FormSection label={t('trigger')}>
        <select
          value={data.trigger ?? 'message'}
          onChange={(e) => onUpdate({ trigger: e.target.value as StartNodeData['trigger'] })}
          style={{ borderRadius: '10px' }}
        >
          <option value="message">{t('triggerMessage')}</option>
          <option value="webhook">{t('triggerWebhook')}</option>
          <option value="scheduled">{t('triggerScheduled')}</option>
        </select>
      </FormSection>
    </div>
  );
}

function LLMConfig({ data, onUpdate, t }: { data: LLMNodeData; onUpdate: (d: Partial<LLMNodeData>) => void; t: TFunc }) {
  const toggleTool = (toolId: string) => {
    const currentTools = data.tools || [];
    if (currentTools.includes(toolId)) {
      onUpdate({ tools: currentTools.filter(t => t !== toolId) });
    } else {
      onUpdate({ tools: [...currentTools, toolId] });
    }
  };

  const AVAILABLE_TOOLS = [
    { id: 'stats', name: t('toolStats'), description: t('toolStatsDesc') },
    { id: 'operators', name: t('toolOperators'), description: t('toolOperatorsDesc') },
    { id: 'quality', name: t('toolQuality'), description: t('toolQualityDesc') },
    { id: 'objections', name: t('toolObjections'), description: t('toolObjectionsDesc') },
    { id: 'search', name: t('toolSearch'), description: t('toolSearchDesc') }
  ];

  return (
    <div className="space-y-4">
      <FormSection label={t('provider')}>
        <select
          value={data.provider ?? 'gemini'}
          onChange={(e) => onUpdate({ provider: e.target.value as LLMNodeData['provider'] })}
          style={{ borderRadius: '10px' }}
        >
          <option value="gemini">Google Gemini</option>
          <option value="openai">OpenAI</option>
          <option value="anthropic">Anthropic</option>
        </select>
      </FormSection>

      <FormSection label={t('model')}>
        <select
          value={data.model ?? 'gemini-2.5-flash'}
          onChange={(e) => onUpdate({ model: e.target.value })}
          style={{ borderRadius: '10px' }}
        >
          {(data.provider ?? 'gemini') === 'gemini' && (
            <>
              <option value="gemini-2.5-flash">Gemini 2.5 Flash</option>
              <option value="gemini-2.5-pro">Gemini 2.5 Pro</option>
              <option value="gemini-2.0-flash">Gemini 2.0 Flash</option>
            </>
          )}
          {data.provider === 'openai' && (
            <>
              <option value="gpt-4o">GPT-4o</option>
              <option value="gpt-4o-mini">GPT-4o Mini</option>
              <option value="gpt-4-turbo">GPT-4 Turbo</option>
            </>
          )}
          {data.provider === 'anthropic' && (
            <>
              <option value="claude-3-5-sonnet">Claude 3.5 Sonnet</option>
              <option value="claude-3-opus">Claude 3 Opus</option>
            </>
          )}
        </select>
      </FormSection>

      <FormSection label={`${t('temperature')}: ${data.temperature ?? 0.7}`} hint={t('temperatureHint')}>
        <input
          type="range"
          min="0"
          max="1"
          step="0.1"
          value={data.temperature ?? 0.7}
          onChange={(e) => onUpdate({ temperature: parseFloat(e.target.value) })}
          className="w-full"
        />
      </FormSection>

      <FormSection label={t('maxTokens')}>
        <input
          type="number"
          value={data.maxTokens ?? 2048}
          onChange={(e) => onUpdate({ maxTokens: parseInt(e.target.value) || 2048 })}
          style={{ borderRadius: '10px' }}
        />
      </FormSection>

      <FormSection label={t('systemPrompt')} hint={t('systemPromptHint')}>
        <textarea
          rows={6}
          value={data.systemPrompt ?? ''}
          onChange={(e) => onUpdate({ systemPrompt: e.target.value })}
          style={{ borderRadius: '10px' }}
        />
      </FormSection>

      {/* Tools Section */}
      <div
        className="flex items-center justify-between p-3 rounded-xl"
        style={{ background: 'var(--background)', border: '1px solid var(--border)' }}
      >
        <div>
          <label className="text-sm font-medium">{t('enableTools')}</label>
          <p className="text-xs text-muted">{t('enableToolsHint')}</p>
        </div>
        <label className="relative inline-flex items-center cursor-pointer">
          <input
            type="checkbox"
            checked={data.enableTools || false}
            onChange={(e) => onUpdate({ enableTools: e.target.checked })}
            className="sr-only peer"
          />
          <div
            className="w-11 h-6 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:rounded-full after:h-5 after:w-5 after:transition-all"
            style={{
              background: data.enableTools ? 'var(--primary)' : 'var(--border)',
            }}
          >
            <div
              className="absolute top-[2px] rounded-full h-5 w-5 transition-all"
              style={{
                background: 'white',
                left: data.enableTools ? '22px' : '2px'
              }}
            />
          </div>
        </label>
      </div>

      {data.enableTools && (
        <div className="space-y-2">
          {AVAILABLE_TOOLS.map(tool => (
            <div
              key={tool.id}
              onClick={() => toggleTool(tool.id)}
              className="flex items-center justify-between p-3 rounded-xl cursor-pointer transition-all"
              style={{
                background: (data.tools || []).includes(tool.id) ? 'var(--primary-dim)' : 'var(--background)',
                border: `1px solid ${(data.tools || []).includes(tool.id) ? 'var(--primary)' : 'var(--border)'}`
              }}
            >
              <div>
                <div className="text-sm font-medium">{tool.name}</div>
                <div className="text-xs text-muted">{tool.description}</div>
              </div>
              <div
                className="w-5 h-5 rounded-md flex items-center justify-center"
                style={{
                  background: (data.tools || []).includes(tool.id) ? 'var(--primary)' : 'var(--border)',
                  color: 'white'
                }}
              >
                {(data.tools || []).includes(tool.id) && '✓'}
              </div>
            </div>
          ))}
        </div>
      )}

      <FormSection label={t('outputVariable')} hint={t('outputVariableHint')}>
        <input
          type="text"
          value={data.outputVariable || ''}
          onChange={(e) => onUpdate({ outputVariable: e.target.value })}
          placeholder="llm_response"
          style={{ borderRadius: '10px' }}
        />
      </FormSection>
    </div>
  );
}

function RouterConfig({ data, onUpdate, t }: { data: RouterNodeData; onUpdate: (d: Partial<RouterNodeData>) => void; t: TFunc }) {
  const addRoute = () => {
    onUpdate({
      routes: [...(data.routes || []), { id: uuid(), name: `${t('routes')} ${(data.routes?.length || 0) + 1}`, description: '' }]
    });
  };

  const updateRoute = (id: string, field: string, value: string) => {
    onUpdate({
      routes: data.routes.map(r => r.id === id ? { ...r, [field]: value } : r)
    });
  };

  const removeRoute = (id: string) => {
    onUpdate({ routes: data.routes.filter(r => r.id !== id) });
  };

  return (
    <div className="space-y-4">
      <FormSection label={t('routes')}>
        <div className="space-y-2">
          {data.routes?.map((route, idx) => (
            <div
              key={route.id}
              className="p-3 rounded-xl"
              style={{ background: 'var(--background)', border: '1px solid var(--border)' }}
            >
              <div className="flex items-center gap-2 mb-2">
                <span
                  className="w-6 h-6 rounded-md flex items-center justify-center text-xs font-bold"
                  style={{ background: 'var(--warning-dim)', color: 'var(--warning)' }}
                >
                  {idx + 1}
                </span>
                <input
                  type="text"
                  value={route.name}
                  onChange={(e) => updateRoute(route.id, 'name', e.target.value)}
                  placeholder={t('routeName')}
                  className="flex-1"
                  style={{ borderRadius: '8px' }}
                />
              </div>
              <textarea
                rows={2}
                value={route.description}
                onChange={(e) => updateRoute(route.id, 'description', e.target.value)}
                placeholder={t('routeDescription')}
                style={{ borderRadius: '8px' }}
              />
              <button
                onClick={() => removeRoute(route.id)}
                className="text-xs mt-2 px-2 py-1 rounded-md transition-colors hover:bg-[var(--danger-dim)]"
                style={{ color: 'var(--danger)' }}
              >
                {t('remove')}
              </button>
            </div>
          ))}
        </div>
        <button
          onClick={addRoute}
          className="btn btn-secondary w-full mt-3"
          style={{ borderRadius: '10px' }}
        >
          <Plus className="w-4 h-4" />
          {t('addRoute')}
        </button>
      </FormSection>
    </div>
  );
}

function KnowledgeConfig({ data, onUpdate, t }: { data: KnowledgeNodeData; onUpdate: (d: Partial<KnowledgeNodeData>) => void; t: TFunc }) {
  return (
    <div className="space-y-4">
      <FormSection label={t('knowledgeBase')}>
        <select
          value={data.knowledgeBaseId ?? ''}
          onChange={(e) => onUpdate({ knowledgeBaseId: e.target.value })}
          style={{ borderRadius: '10px' }}
        >
          <option value="">{t('selectKB')}</option>
        </select>
      </FormSection>

      <FormSection label={`${t('topK')}: ${data.topK ?? 3}`} hint={t('topKHint')}>
        <input
          type="range"
          min="1"
          max="10"
          value={data.topK ?? 3}
          onChange={(e) => onUpdate({ topK: parseInt(e.target.value) })}
          className="w-full"
        />
      </FormSection>

      <FormSection label={`${t('threshold')}: ${data.threshold ?? 0.75}`} hint={t('thresholdHint')}>
        <input
          type="range"
          min="0"
          max="1"
          step="0.05"
          value={data.threshold ?? 0.75}
          onChange={(e) => onUpdate({ threshold: parseFloat(e.target.value) })}
          className="w-full"
        />
      </FormSection>

      <FormSection label={t('outputVariable')}>
        <input
          type="text"
          value={data.outputVariable ?? ''}
          onChange={(e) => onUpdate({ outputVariable: e.target.value })}
          placeholder="context"
          style={{ borderRadius: '10px' }}
        />
      </FormSection>
    </div>
  );
}

function APIConfig({ data, onUpdate, t }: { data: APINodeData; onUpdate: (d: Partial<APINodeData>) => void; t: TFunc }) {
  return (
    <div className="space-y-4">
      <FormSection label={t('method')}>
        <select
          value={data.method ?? 'POST'}
          onChange={(e) => onUpdate({ method: e.target.value as APINodeData['method'] })}
          style={{ borderRadius: '10px' }}
        >
          <option value="GET">GET</option>
          <option value="POST">POST</option>
          <option value="PUT">PUT</option>
          <option value="DELETE">DELETE</option>
        </select>
      </FormSection>

      <FormSection label={t('url')} hint={t('urlHint')}>
        <input
          type="text"
          value={data.url ?? ''}
          onChange={(e) => onUpdate({ url: e.target.value })}
          placeholder="https://api.example.com/endpoint"
          style={{ borderRadius: '10px' }}
        />
      </FormSection>

      <FormSection label={t('body')} hint={t('bodyHint')}>
        <textarea
          rows={4}
          value={data.body ?? ''}
          onChange={(e) => onUpdate({ body: e.target.value })}
          placeholder='{"key": "{{variable}}"}'
          style={{ borderRadius: '10px', fontFamily: 'monospace', fontSize: '12px' }}
        />
      </FormSection>

      <FormSection label={t('outputVariable')}>
        <input
          type="text"
          value={data.outputVariable ?? ''}
          onChange={(e) => onUpdate({ outputVariable: e.target.value })}
          placeholder="api_response"
          style={{ borderRadius: '10px' }}
        />
      </FormSection>
    </div>
  );
}

function InputConfig({ data, onUpdate, t }: { data: InputNodeData; onUpdate: (d: Partial<InputNodeData>) => void; t: TFunc }) {
  return (
    <div className="space-y-4">
      <FormSection label={t('inputType')}>
        <select
          value={data.inputType ?? 'text'}
          onChange={(e) => onUpdate({ inputType: e.target.value as InputNodeData['inputType'] })}
          style={{ borderRadius: '10px' }}
        >
          <option value="text">{t('inputTypeText')}</option>
          <option value="number">{t('inputTypeNumber')}</option>
          <option value="email">{t('inputTypeEmail')}</option>
          <option value="phone">{t('inputTypePhone')}</option>
          <option value="select">{t('inputTypeSelect')}</option>
        </select>
      </FormSection>

      <FormSection label={t('prompt')} hint={t('promptHint')}>
        <textarea
          rows={3}
          value={data.prompt ?? ''}
          onChange={(e) => onUpdate({ prompt: e.target.value })}
          style={{ borderRadius: '10px' }}
        />
      </FormSection>

      <FormSection label={t('saveToVariable')}>
        <input
          type="text"
          value={data.saveToVariable ?? ''}
          onChange={(e) => onUpdate({ saveToVariable: e.target.value })}
          placeholder="user_input"
          style={{ borderRadius: '10px' }}
        />
      </FormSection>

      <FormSection label={t('timeout')}>
        <input
          type="number"
          value={data.timeout ?? 30}
          onChange={(e) => onUpdate({ timeout: parseInt(e.target.value) || 30 })}
          style={{ borderRadius: '10px' }}
        />
      </FormSection>
    </div>
  );
}

function LogicConfig({ data, onUpdate, t }: { data: LogicNodeData; onUpdate: (d: Partial<LogicNodeData>) => void; t: TFunc }) {
  const addCondition = () => {
    onUpdate({
      conditions: [...(data.conditions || []), { id: uuid(), variable: '', operator: 'equals', value: '' }]
    });
  };

  const removeCondition = (id: string) => {
    onUpdate({ conditions: (data.conditions || []).filter(c => c.id !== id) });
  };

  return (
    <div className="space-y-4">
      <FormSection label={t('logic')}>
        <select
          value={data.logic ?? 'and'}
          onChange={(e) => onUpdate({ logic: e.target.value as LogicNodeData['logic'] })}
          style={{ borderRadius: '10px' }}
        >
          <option value="and">{t('logicAnd')}</option>
          <option value="or">{t('logicOr')}</option>
        </select>
      </FormSection>

      <FormSection label={t('conditions')}>
        <div className="space-y-2">
          {data.conditions?.map((cond, idx) => (
            <div
              key={cond.id}
              className="p-3 rounded-xl"
              style={{ background: 'var(--background)', border: '1px solid var(--border)' }}
            >
              <div className="flex items-center gap-2 mb-2">
                <span
                  className="w-6 h-6 rounded-md flex items-center justify-center text-xs font-bold"
                  style={{ background: 'var(--info-dim)', color: 'var(--info)' }}
                >
                  {idx + 1}
                </span>
                <input
                  type="text"
                  value={cond.variable}
                  onChange={(e) => {
                    const newConds = [...data.conditions];
                    newConds[idx].variable = e.target.value;
                    onUpdate({ conditions: newConds });
                  }}
                  placeholder={t('variable')}
                  className="flex-1"
                  style={{ borderRadius: '8px' }}
                />
              </div>
              <select
                value={cond.operator}
                onChange={(e) => {
                  const newConds = [...data.conditions];
                  newConds[idx].operator = e.target.value as typeof cond.operator;
                  onUpdate({ conditions: newConds });
                }}
                className="mb-2"
                style={{ borderRadius: '8px' }}
              >
                <option value="equals">{t('opEquals')}</option>
                <option value="not_equals">{t('opNotEquals')}</option>
                <option value="contains">{t('opContains')}</option>
                <option value="greater">{t('opGreater')}</option>
                <option value="less">{t('opLess')}</option>
                <option value="regex">{t('opRegex')}</option>
              </select>
              <input
                type="text"
                value={cond.value}
                onChange={(e) => {
                  const newConds = [...data.conditions];
                  newConds[idx].value = e.target.value;
                  onUpdate({ conditions: newConds });
                }}
                placeholder={t('value')}
                style={{ borderRadius: '8px' }}
              />
              <button
                onClick={() => removeCondition(cond.id)}
                className="text-xs mt-2 px-2 py-1 rounded-md transition-colors hover:bg-[var(--danger-dim)]"
                style={{ color: 'var(--danger)' }}
              >
                {t('remove')}
              </button>
            </div>
          ))}
        </div>
        <button
          onClick={addCondition}
          className="btn btn-secondary w-full mt-3"
          style={{ borderRadius: '10px' }}
        >
          <Plus className="w-4 h-4" />
          {t('addCondition')}
        </button>
      </FormSection>
    </div>
  );
}

function ExtractorConfig({ data, onUpdate, t }: { data: ExtractorNodeData; onUpdate: (d: Partial<ExtractorNodeData>) => void; t: TFunc }) {
  return (
    <div className="space-y-4">
      <FormSection label={t('inputVariable')}>
        <input
          type="text"
          value={data.inputVariable ?? ''}
          onChange={(e) => onUpdate({ inputVariable: e.target.value })}
          placeholder="llm_response"
          style={{ borderRadius: '10px' }}
        />
      </FormSection>

      <FormSection label={t('schema')} hint={t('schemaHint')}>
        <textarea
          rows={6}
          value={JSON.stringify(data.schema ?? {}, null, 2)}
          onChange={(e) => {
            try {
              onUpdate({ schema: JSON.parse(e.target.value) });
            } catch {}
          }}
          placeholder='{"name": {"type": "string"}}'
          style={{ borderRadius: '10px', fontFamily: 'monospace', fontSize: '12px' }}
        />
      </FormSection>

      <FormSection label={t('outputVariable')}>
        <input
          type="text"
          value={data.outputVariable ?? ''}
          onChange={(e) => onUpdate({ outputVariable: e.target.value })}
          placeholder="extracted_data"
          style={{ borderRadius: '10px' }}
        />
      </FormSection>
    </div>
  );
}

function HumanConfig({ data, onUpdate, t }: { data: HumanNodeData; onUpdate: (d: Partial<HumanNodeData>) => void; t: TFunc }) {
  return (
    <div className="space-y-4">
      <FormSection label={t('reason')} hint={t('reasonHint')}>
        <input
          type="text"
          value={data.reason ?? ''}
          onChange={(e) => onUpdate({ reason: e.target.value })}
          style={{ borderRadius: '10px' }}
        />
      </FormSection>

      <FormSection label={t('systemMessage')} hint={t('systemMessageHint')}>
        <textarea
          rows={3}
          value={data.systemMessage ?? ''}
          onChange={(e) => onUpdate({ systemMessage: e.target.value })}
          style={{ borderRadius: '10px' }}
        />
      </FormSection>

      <div
        className="flex items-center justify-between p-3 rounded-xl"
        style={{ background: 'var(--background)', border: '1px solid var(--border)' }}
      >
        <div>
          <label className="text-sm font-medium">{t('notifyAdmin')}</label>
          <p className="text-xs text-muted">{t('notifyAdminHint')}</p>
        </div>
        <label className="relative inline-flex items-center cursor-pointer">
          <input
            type="checkbox"
            checked={data.notifyAdmin ?? true}
            onChange={(e) => onUpdate({ notifyAdmin: e.target.checked })}
            className="sr-only peer"
          />
          <div
            className="w-11 h-6 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:rounded-full after:h-5 after:w-5 after:transition-all"
            style={{
              background: (data.notifyAdmin ?? true) ? 'var(--primary)' : 'var(--border)',
            }}
          >
            <div
              className="absolute top-[2px] rounded-full h-5 w-5 transition-all"
              style={{
                background: 'white',
                left: (data.notifyAdmin ?? true) ? '22px' : '2px'
              }}
            />
          </div>
        </label>
      </div>
    </div>
  );
}

function ResponseConfig({ data, onUpdate, t }: { data: ResponseNodeData; onUpdate: (d: Partial<ResponseNodeData>) => void; t: TFunc }) {
  return (
    <div className="space-y-4">
      <FormSection label={t('message')} hint={t('messageHint')}>
        <textarea
          rows={6}
          value={data.message ?? ''}
          onChange={(e) => onUpdate({ message: e.target.value })}
          style={{ borderRadius: '10px' }}
        />
      </FormSection>

      <div
        className="flex items-center justify-between p-3 rounded-xl"
        style={{ background: 'var(--background)', border: '1px solid var(--border)' }}
      >
        <div>
          <label className="text-sm font-medium">{t('markdown')}</label>
          <p className="text-xs text-muted">{t('markdownHint')}</p>
        </div>
        <label className="relative inline-flex items-center cursor-pointer">
          <input
            type="checkbox"
            checked={data.markdown ?? true}
            onChange={(e) => onUpdate({ markdown: e.target.checked })}
            className="sr-only peer"
          />
          <div
            className="w-11 h-6 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:rounded-full after:h-5 after:w-5 after:transition-all"
            style={{
              background: (data.markdown ?? true) ? 'var(--primary)' : 'var(--border)',
            }}
          >
            <div
              className="absolute top-[2px] rounded-full h-5 w-5 transition-all"
              style={{
                background: 'white',
                left: (data.markdown ?? true) ? '22px' : '2px'
              }}
            />
          </div>
        </label>
      </div>
    </div>
  );
}

function MemoryStoreConfig({ data, onUpdate, t }: { data: MemoryStoreNodeData; onUpdate: (d: Partial<MemoryStoreNodeData>) => void; t: TFunc }) {
  const addField = () => {
    onUpdate({
      fields: [...(data.fields || []), { key: '', variable: '', defaultValue: '' }]
    });
  };

  const updateField = (index: number, field: string, value: string) => {
    const newFields = [...(data.fields || [])];
    newFields[index] = { ...newFields[index], [field]: value };
    onUpdate({ fields: newFields });
  };

  const removeField = (index: number) => {
    onUpdate({ fields: (data.fields || []).filter((_, i) => i !== index) });
  };

  return (
    <div className="space-y-4">
      <FormSection label={t('memoryAction' as any) || 'Action'}>
        <select
          value={data.action ?? 'load'}
          onChange={(e) => onUpdate({ action: e.target.value as MemoryStoreNodeData['action'] })}
          style={{ borderRadius: '10px' }}
        >
          <option value="load">{t('memoryLoad' as any) || 'Load (get context)'}</option>
          <option value="save">{t('memorySave' as any) || 'Save (store context)'}</option>
          <option value="update">{t('memoryUpdate' as any) || 'Update (merge context)'}</option>
          <option value="clear">{t('memoryClear' as any) || 'Clear (reset context)'}</option>
        </select>
      </FormSection>

      <FormSection label={t('memorySessionKey' as any) || 'Session Key'} hint={t('memorySessionKeyHint' as any) || 'Unique ID for this conversation'}>
        <input
          type="text"
          value={data.sessionKey ?? '{{chat_id}}'}
          onChange={(e) => onUpdate({ sessionKey: e.target.value })}
          placeholder="{{chat_id}}"
          style={{ borderRadius: '10px' }}
        />
      </FormSection>

      <FormSection label={t('memoryFields' as any) || 'Fields'}>
        <div className="space-y-2">
          {(data.fields || []).map((field, idx) => (
            <div
              key={idx}
              className="p-3 rounded-xl"
              style={{ background: 'var(--background)', border: '1px solid var(--border)' }}
            >
              <div className="grid grid-cols-2 gap-2 mb-2">
                <input
                  type="text"
                  value={field.key}
                  onChange={(e) => updateField(idx, 'key', e.target.value)}
                  placeholder={t('memoryKey' as any) || 'Key (e.g., client_name)'}
                  style={{ borderRadius: '8px', fontSize: '12px' }}
                />
                <input
                  type="text"
                  value={field.variable}
                  onChange={(e) => updateField(idx, 'variable', e.target.value)}
                  placeholder={t('memoryVariable' as any) || 'Variable'}
                  style={{ borderRadius: '8px', fontSize: '12px' }}
                />
              </div>
              <input
                type="text"
                value={field.defaultValue || ''}
                onChange={(e) => updateField(idx, 'defaultValue', e.target.value)}
                placeholder={t('memoryDefault' as any) || 'Default value (optional)'}
                style={{ borderRadius: '8px', fontSize: '12px' }}
              />
              <button
                onClick={() => removeField(idx)}
                className="text-xs mt-2 px-2 py-1 rounded-md transition-colors hover:bg-[var(--danger-dim)]"
                style={{ color: 'var(--danger)' }}
              >
                {t('remove')}
              </button>
            </div>
          ))}
        </div>
        <button
          onClick={addField}
          className="btn btn-secondary w-full mt-3"
          style={{ borderRadius: '10px' }}
        >
          <Plus className="w-4 h-4" />
          {t('memoryAddField' as any) || 'Add Field'}
        </button>
      </FormSection>
    </div>
  );
}

function LeadScoringConfig({ data, onUpdate, t }: { data: LeadScoringNodeData; onUpdate: (d: Partial<LeadScoringNodeData>) => void; t: TFunc }) {
  const conditionLabels: Record<string, string> = {
    has_phone: t('leadHasPhone' as any) || 'Has phone number',
    has_name: t('leadHasName' as any) || 'Has name',
    said_want: t('leadSaidWant' as any) || 'Said "want/xohlayman"',
    response_time: t('leadResponseTime' as any) || 'Response time (min)',
    custom: t('leadCustom' as any) || 'Custom condition'
  };

  return (
    <div className="space-y-4">
      {/* Hot threshold */}
      <FormSection label={`${t('leadHotThreshold' as any) || 'Hot threshold'}: ${data.hotThreshold || 70}%`}>
        <input
          type="range"
          min="50"
          max="100"
          value={data.hotThreshold ?? 70}
          onChange={(e) => onUpdate({ hotThreshold: parseInt(e.target.value) })}
          className="w-full"
        />
      </FormSection>

      {/* Warm threshold */}
      <FormSection label={`${t('leadWarmThreshold' as any) || 'Warm threshold'}: ${data.warmThreshold || 40}%`}>
        <input
          type="range"
          min="20"
          max="70"
          value={data.warmThreshold ?? 40}
          onChange={(e) => onUpdate({ warmThreshold: parseInt(e.target.value) })}
          className="w-full"
        />
      </FormSection>

      {/* Hot rules preview */}
      <div
        className="p-3 rounded-xl"
        style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)' }}
      >
        <div className="flex items-center gap-2 mb-2">
          <span className="text-sm font-medium" style={{ color: '#ef4444' }}>
            {t('leadHotRules' as any) || 'Hot Lead Rules'}
          </span>
        </div>
        <div className="space-y-1">
          {(data.rules?.hot || []).map((rule) => (
            <div key={rule.id} className="text-xs flex justify-between" style={{ color: 'var(--muted)' }}>
              <span>{conditionLabels[rule.condition]}</span>
              <span>+{rule.weight}%</span>
            </div>
          ))}
        </div>
      </div>

      {/* Warm rules preview */}
      <div
        className="p-3 rounded-xl"
        style={{ background: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.3)' }}
      >
        <div className="flex items-center gap-2 mb-2">
          <span className="text-sm font-medium" style={{ color: '#f59e0b' }}>
            {t('leadWarmRules' as any) || 'Warm Lead Rules'}
          </span>
        </div>
        <div className="space-y-1">
          {(data.rules?.warm || []).map((rule) => (
            <div key={rule.id} className="text-xs flex justify-between" style={{ color: 'var(--muted)' }}>
              <span>{conditionLabels[rule.condition]}</span>
              <span>+{rule.weight}%</span>
            </div>
          ))}
        </div>
      </div>

      {/* Output variables */}
      <FormSection label={t('leadScoreVariable' as any) || 'Score output variable'}>
        <input
          type="text"
          value={data.outputVariable ?? 'lead_score'}
          onChange={(e) => onUpdate({ outputVariable: e.target.value })}
          placeholder="lead_score"
          style={{ borderRadius: '10px' }}
        />
      </FormSection>

      <FormSection label={t('leadTemperatureVariable' as any) || 'Temperature output variable'} hint={t('leadTemperatureHint' as any) || 'Will contain: hot, warm, or cold'}>
        <input
          type="text"
          value={data.scoreVariable ?? 'lead_temperature'}
          onChange={(e) => onUpdate({ scoreVariable: e.target.value })}
          placeholder="lead_temperature"
          style={{ borderRadius: '10px' }}
        />
      </FormSection>
    </div>
  );
}

function OrderCollectorConfig({ data, onUpdate, t }: { data: OrderCollectorNodeData; onUpdate: (d: Partial<OrderCollectorNodeData>) => void; t: TFunc }) {
  return (
    <div className="space-y-4">
      {/* Telegram Channel ID */}
      <FormSection
        label={t('orderChannelId' as any) || 'Telegram kanal ID'}
        hint={t('orderChannelIdHint' as any) || 'Masalan: -1001234567890 yoki @kanal_nomi'}
      >
        <input
          type="text"
          value={data.telegramChannelId ?? ''}
          onChange={(e) => onUpdate({ telegramChannelId: e.target.value })}
          placeholder="-1001234567890"
          style={{ borderRadius: '10px' }}
        />
      </FormSection>

      {/* Customer data variables */}
      <div
        className="p-3 rounded-xl"
        style={{ background: 'var(--background)', border: '1px solid var(--border)' }}
      >
        <div className="text-sm font-medium mb-3">{t('orderCustomerVars' as any) || 'Mijoz ma\'lumotlari'}</div>
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="text-xs w-20" style={{ color: 'var(--muted)' }}>Ism:</span>
            <input
              type="text"
              value={data.customerNameVar ?? 'client_name'}
              onChange={(e) => onUpdate({ customerNameVar: e.target.value })}
              placeholder="client_name"
              className="flex-1"
              style={{ borderRadius: '8px', fontSize: '12px' }}
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs w-20" style={{ color: 'var(--muted)' }}>Telefon:</span>
            <input
              type="text"
              value={data.customerPhoneVar ?? 'client_phone'}
              onChange={(e) => onUpdate({ customerPhoneVar: e.target.value })}
              placeholder="client_phone"
              className="flex-1"
              style={{ borderRadius: '8px', fontSize: '12px' }}
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs w-20" style={{ color: 'var(--muted)' }}>Manzil:</span>
            <input
              type="text"
              value={data.deliveryAddressVar ?? 'delivery_address'}
              onChange={(e) => onUpdate({ deliveryAddressVar: e.target.value })}
              placeholder="delivery_address"
              className="flex-1"
              style={{ borderRadius: '8px', fontSize: '12px' }}
            />
          </div>
        </div>
      </div>

      {/* Product data variables */}
      <div
        className="p-3 rounded-xl"
        style={{ background: 'var(--background)', border: '1px solid var(--border)' }}
      >
        <div className="text-sm font-medium mb-3">{t('orderProductVars' as any) || 'Mahsulot ma\'lumotlari'}</div>
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="text-xs w-20" style={{ color: 'var(--muted)' }}>Nomi:</span>
            <input
              type="text"
              value={data.productNameVar ?? 'product_name'}
              onChange={(e) => onUpdate({ productNameVar: e.target.value })}
              placeholder="product_name"
              className="flex-1"
              style={{ borderRadius: '8px', fontSize: '12px' }}
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs w-20" style={{ color: 'var(--muted)' }}>Miqdor:</span>
            <input
              type="text"
              value={data.productQuantityVar ?? 'product_quantity'}
              onChange={(e) => onUpdate({ productQuantityVar: e.target.value })}
              placeholder="product_quantity"
              className="flex-1"
              style={{ borderRadius: '8px', fontSize: '12px' }}
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs w-20" style={{ color: 'var(--muted)' }}>Narx:</span>
            <input
              type="text"
              value={data.productPriceVar ?? 'product_price'}
              onChange={(e) => onUpdate({ productPriceVar: e.target.value })}
              placeholder="product_price"
              className="flex-1"
              style={{ borderRadius: '8px', fontSize: '12px' }}
            />
          </div>
        </div>
      </div>

      {/* Delivery pricing info */}
      <div
        className="p-3 rounded-xl"
        style={{ background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.3)' }}
      >
        <div className="text-sm font-medium mb-2" style={{ color: '#10b981' }}>
          {t('orderDeliveryPrices' as any) || 'Yetkazib berish narxlari'}
        </div>
        <div className="space-y-1 text-xs" style={{ color: 'var(--muted)' }}>
          <div className="flex justify-between">
            <span>Toshkent:</span>
            <span>25,000 so'm</span>
          </div>
          <div className="flex justify-between">
            <span>Viloyat (pochtaga):</span>
            <span>25,000 so'm</span>
          </div>
          <div className="flex justify-between">
            <span>Viloyat (uyga):</span>
            <span>50,000 so'm</span>
          </div>
        </div>
      </div>

      {/* Payment requirement toggle */}
      <div
        className="flex items-center justify-between p-3 rounded-xl"
        style={{ background: 'var(--background)', border: '1px solid var(--border)' }}
      >
        <div>
          <label className="text-sm font-medium">{t('orderRequirePayment' as any) || 'Viloyat uchun to\'lov'}</label>
          <p className="text-xs text-muted">{t('orderRequirePaymentHint' as any) || 'Viloyat buyurtmalarida oldindan to\'lov talab qilinsin'}</p>
        </div>
        <label className="relative inline-flex items-center cursor-pointer">
          <input
            type="checkbox"
            checked={data.requirePaymentForRegion ?? true}
            onChange={(e) => onUpdate({ requirePaymentForRegion: e.target.checked })}
            className="sr-only peer"
          />
          <div
            className="w-11 h-6 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:rounded-full after:h-5 after:w-5 after:transition-all"
            style={{
              background: (data.requirePaymentForRegion ?? true) ? 'var(--primary)' : 'var(--border)',
            }}
          >
            <div
              className="absolute top-[2px] rounded-full h-5 w-5 transition-all"
              style={{
                background: 'white',
                left: (data.requirePaymentForRegion ?? true) ? '22px' : '2px'
              }}
            />
          </div>
        </label>
      </div>

      {/* Always require payment toggle */}
      <div
        className="flex items-center justify-between p-3 rounded-xl"
        style={{ background: 'var(--background)', border: '1px solid var(--border)' }}
      >
        <div>
          <div className="text-sm font-medium">{t('orderAlwaysRequirePayment' as any) || 'Barcha buyurtmalar uchun to\'lov'}</div>
          <p className="text-xs text-muted">{t('orderAlwaysRequirePaymentHint' as any) || 'Toshkent buyurtmalari ham to\'lovni talab qilsin'}</p>
        </div>
        <label className="relative inline-flex items-center cursor-pointer">
          <input
            type="checkbox"
            checked={data.alwaysRequirePayment ?? false}
            onChange={(e) => onUpdate({ alwaysRequirePayment: e.target.checked })}
            className="sr-only peer"
          />
          <div
            className="w-11 h-6 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:rounded-full after:h-5 after:w-5 after:transition-all"
            style={{
              background: (data.alwaysRequirePayment ?? false) ? 'var(--primary)' : 'var(--border)',
            }}
          >
            <div
              className="absolute top-[2px] rounded-full h-5 w-5 transition-all"
              style={{
                background: 'white',
                left: (data.alwaysRequirePayment ?? false) ? '22px' : '2px'
              }}
            />
          </div>
        </label>
      </div>

      {/* Output variables */}
      <div
        className="p-3 rounded-xl"
        style={{ background: 'var(--background)', border: '1px solid var(--border)' }}
      >
        <div className="text-sm font-medium mb-3">{t('orderOutputVars' as any) || 'Chiqish o\'zgaruvchilari'}</div>
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="text-xs w-24" style={{ color: 'var(--muted)' }}>Order ID:</span>
            <input
              type="text"
              value={data.orderIdVar ?? 'order_id'}
              onChange={(e) => onUpdate({ orderIdVar: e.target.value })}
              placeholder="order_id"
              className="flex-1"
              style={{ borderRadius: '8px', fontSize: '12px' }}
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs w-24" style={{ color: 'var(--muted)' }}>Jami narx:</span>
            <input
              type="text"
              value={data.totalPriceVar ?? 'total_price'}
              onChange={(e) => onUpdate({ totalPriceVar: e.target.value })}
              placeholder="total_price"
              className="flex-1"
              style={{ borderRadius: '8px', fontSize: '12px' }}
            />
          </div>
        </div>
      </div>

      {/* Routing info */}
      <div
        className="p-3 rounded-xl text-xs"
        style={{ background: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.3)' }}
      >
        <div className="font-medium mb-2" style={{ color: '#f59e0b' }}>
          {t('orderRouting' as any) || 'Yo\'naltiriladi'}
        </div>
        <div className="space-y-1" style={{ color: 'var(--muted)' }}>
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full" style={{ background: '#10b981' }} />
            <span>success - Toshkent (to'lovsiz)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-full" style={{ background: '#f59e0b' }} />
            <span>payment_required - Viloyat (to'lov kerak)</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default memo(NodeConfigPanel);
