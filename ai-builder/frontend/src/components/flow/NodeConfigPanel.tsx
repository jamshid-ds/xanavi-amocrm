'use client';

import { memo } from 'react';
import { Node } from '@xyflow/react';
import { X, Trash2, Settings, Tag, AlertTriangle, Plus } from 'lucide-react';
import { NodeData, NodeType, LLMNodeData, RouterNodeData, KnowledgeNodeData, APINodeData, InputNodeData, LogicNodeData, ExtractorNodeData, HumanNodeData, ResponseNodeData, StartNodeData, NODE_LIBRARY } from '@/lib/types';
import { useFlowStore } from '@/lib/store';
import { useLanguage } from '@/lib/LanguageContext';
import { v4 as uuid } from 'uuid';

interface NodeConfigPanelProps {
  node: Node<NodeData>;
  onClose: () => void;
}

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

  const renderConfig = () => {
    switch (node.type as NodeType) {
      case 'start':
        return <StartConfig data={node.data as StartNodeData} onUpdate={handleUpdate} />;
      case 'llm':
        return <LLMConfig data={node.data as LLMNodeData} onUpdate={handleUpdate} />;
      case 'router':
        return <RouterConfig data={node.data as RouterNodeData} onUpdate={handleUpdate} />;
      case 'knowledge':
        return <KnowledgeConfig data={node.data as KnowledgeNodeData} onUpdate={handleUpdate} />;
      case 'api':
        return <APIConfig data={node.data as APINodeData} onUpdate={handleUpdate} />;
      case 'userInput':
        return <InputConfig data={node.data as InputNodeData} onUpdate={handleUpdate} />;
      case 'logic':
        return <LogicConfig data={node.data as LogicNodeData} onUpdate={handleUpdate} />;
      case 'extractor':
        return <ExtractorConfig data={node.data as ExtractorNodeData} onUpdate={handleUpdate} />;
      case 'human':
        return <HumanConfig data={node.data as HumanNodeData} onUpdate={handleUpdate} />;
      case 'response':
        return <ResponseConfig data={node.data as ResponseNodeData} onUpdate={handleUpdate} />;
      default:
        return <div>Noma'lum node turi</div>;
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
            <p className="text-xs text-muted">{nodeInfo?.description || node.type}</p>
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
          className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-all"
          style={{
            background: 'var(--danger-dim)',
            color: 'var(--danger)'
          }}
        >
          <Trash2 className="w-4 h-4" />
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

// Config components for each node type
function StartConfig({ data, onUpdate }: { data: StartNodeData; onUpdate: (d: Partial<StartNodeData>) => void }) {
  return (
    <div className="space-y-4">
      <FormSection label="Trigger turi">
        <select
          value={data.trigger}
          onChange={(e) => onUpdate({ trigger: e.target.value as StartNodeData['trigger'] })}
          style={{ borderRadius: '10px' }}
        >
          <option value="message">Xabar kelganda</option>
          <option value="webhook">Webhook</option>
          <option value="scheduled">Rejali</option>
        </select>
      </FormSection>
    </div>
  );
}

const AVAILABLE_TOOLS = [
  { id: 'stats', name: 'Statistika', description: 'Umumiy statistika olish' },
  { id: 'operators', name: 'Operatorlar', description: 'Operatorlar reytingi' },
  { id: 'quality', name: 'Sifat', description: 'Sifat baholash' },
  { id: 'objections', name: 'E\'tirozlar', description: 'E\'tirozlar statistikasi' },
  { id: 'search', name: 'Qidiruv', description: 'Ma\'lumotlarni qidirish' }
];

function LLMConfig({ data, onUpdate }: { data: LLMNodeData; onUpdate: (d: Partial<LLMNodeData>) => void }) {
  const toggleTool = (toolId: string) => {
    const currentTools = data.tools || [];
    if (currentTools.includes(toolId)) {
      onUpdate({ tools: currentTools.filter(t => t !== toolId) });
    } else {
      onUpdate({ tools: [...currentTools, toolId] });
    }
  };

  return (
    <div className="space-y-4">
      <FormSection label="Provider">
        <select
          value={data.provider}
          onChange={(e) => onUpdate({ provider: e.target.value as LLMNodeData['provider'] })}
          style={{ borderRadius: '10px' }}
        >
          <option value="gemini">Google Gemini</option>
          <option value="openai">OpenAI</option>
          <option value="anthropic">Anthropic</option>
        </select>
      </FormSection>

      <FormSection label="Model">
        <select
          value={data.model}
          onChange={(e) => onUpdate({ model: e.target.value })}
          style={{ borderRadius: '10px' }}
        >
          {data.provider === 'gemini' && (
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

      <FormSection label={`Temperatura: ${data.temperature}`} hint="Yuqori = kreativ, past = aniq">
        <input
          type="range"
          min="0"
          max="1"
          step="0.1"
          value={data.temperature}
          onChange={(e) => onUpdate({ temperature: parseFloat(e.target.value) })}
          className="w-full"
        />
      </FormSection>

      <FormSection label="Maksimal tokenlar">
        <input
          type="number"
          value={data.maxTokens}
          onChange={(e) => onUpdate({ maxTokens: parseInt(e.target.value) })}
          style={{ borderRadius: '10px' }}
        />
      </FormSection>

      <FormSection label="System Prompt" hint="AI ga berilgan ko'rsatmalar">
        <textarea
          rows={6}
          value={data.systemPrompt}
          onChange={(e) => onUpdate({ systemPrompt: e.target.value })}
          placeholder="Siz foydali yordamchisiz..."
          style={{ borderRadius: '10px' }}
        />
      </FormSection>

      {/* Tools Section */}
      <div
        className="flex items-center justify-between p-3 rounded-xl"
        style={{ background: 'var(--background)', border: '1px solid var(--border)' }}
      >
        <div>
          <label className="text-sm font-medium">Tools (Function Calling)</label>
          <p className="text-xs text-muted">AI real ma'lumot olish uchun</p>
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

      <FormSection label="Chiqish o'zgaruvchisi" hint="Natija saqlanadigan o'zgaruvchi">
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

function RouterConfig({ data, onUpdate }: { data: RouterNodeData; onUpdate: (d: Partial<RouterNodeData>) => void }) {
  const addRoute = () => {
    onUpdate({
      routes: [...(data.routes || []), { id: uuid(), name: `Yo'nalish ${(data.routes?.length || 0) + 1}`, description: '' }]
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
      <FormSection label="Yo'nalishlar">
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
                  placeholder="Yo'nalish nomi"
                  className="flex-1"
                  style={{ borderRadius: '8px' }}
                />
              </div>
              <textarea
                rows={2}
                value={route.description}
                onChange={(e) => updateRoute(route.id, 'description', e.target.value)}
                placeholder="Klassifikatsiya uchun tavsif..."
                style={{ borderRadius: '8px' }}
              />
              <button
                onClick={() => removeRoute(route.id)}
                className="text-xs mt-2 px-2 py-1 rounded-md transition-colors hover:bg-[var(--danger-dim)]"
                style={{ color: 'var(--danger)' }}
              >
                O'chirish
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
          Yo'nalish qo'shish
        </button>
      </FormSection>
    </div>
  );
}

function KnowledgeConfig({ data, onUpdate }: { data: KnowledgeNodeData; onUpdate: (d: Partial<KnowledgeNodeData>) => void }) {
  return (
    <div className="space-y-4">
      <FormSection label="Bilimlar bazasi">
        <select
          value={data.knowledgeBaseId || ''}
          onChange={(e) => onUpdate({ knowledgeBaseId: e.target.value })}
          style={{ borderRadius: '10px' }}
        >
          <option value="">Bazani tanlang...</option>
        </select>
      </FormSection>

      <FormSection label={`Top K: ${data.topK}`} hint="Qancha hujjat qaytarilsin">
        <input
          type="range"
          min="1"
          max="10"
          value={data.topK}
          onChange={(e) => onUpdate({ topK: parseInt(e.target.value) })}
          className="w-full"
        />
      </FormSection>

      <FormSection label={`Chegara: ${data.threshold}`} hint="Minimal o'xshashlik darajasi">
        <input
          type="range"
          min="0"
          max="1"
          step="0.05"
          value={data.threshold}
          onChange={(e) => onUpdate({ threshold: parseFloat(e.target.value) })}
          className="w-full"
        />
      </FormSection>

      <FormSection label="Chiqish o'zgaruvchisi">
        <input
          type="text"
          value={data.outputVariable || ''}
          onChange={(e) => onUpdate({ outputVariable: e.target.value })}
          placeholder="context"
          style={{ borderRadius: '10px' }}
        />
      </FormSection>
    </div>
  );
}

function APIConfig({ data, onUpdate }: { data: APINodeData; onUpdate: (d: Partial<APINodeData>) => void }) {
  return (
    <div className="space-y-4">
      <FormSection label="Metod">
        <select
          value={data.method}
          onChange={(e) => onUpdate({ method: e.target.value as APINodeData['method'] })}
          style={{ borderRadius: '10px' }}
        >
          <option value="GET">GET</option>
          <option value="POST">POST</option>
          <option value="PUT">PUT</option>
          <option value="DELETE">DELETE</option>
        </select>
      </FormSection>

      <FormSection label="URL" hint="API endpoint manzili">
        <input
          type="text"
          value={data.url}
          onChange={(e) => onUpdate({ url: e.target.value })}
          placeholder="https://api.example.com/endpoint"
          style={{ borderRadius: '10px' }}
        />
      </FormSection>

      <FormSection label="Body (JSON)" hint="{{o'zgaruvchi}} ishlatish mumkin">
        <textarea
          rows={4}
          value={data.body || ''}
          onChange={(e) => onUpdate({ body: e.target.value })}
          placeholder='{"key": "{{variable}}"}'
          style={{ borderRadius: '10px', fontFamily: 'monospace', fontSize: '12px' }}
        />
      </FormSection>

      <FormSection label="Chiqish o'zgaruvchisi">
        <input
          type="text"
          value={data.outputVariable || ''}
          onChange={(e) => onUpdate({ outputVariable: e.target.value })}
          placeholder="api_response"
          style={{ borderRadius: '10px' }}
        />
      </FormSection>
    </div>
  );
}

function InputConfig({ data, onUpdate }: { data: InputNodeData; onUpdate: (d: Partial<InputNodeData>) => void }) {
  return (
    <div className="space-y-4">
      <FormSection label="Kiritish turi">
        <select
          value={data.inputType}
          onChange={(e) => onUpdate({ inputType: e.target.value as InputNodeData['inputType'] })}
          style={{ borderRadius: '10px' }}
        >
          <option value="text">Matn</option>
          <option value="number">Raqam</option>
          <option value="email">Email</option>
          <option value="phone">Telefon</option>
          <option value="select">Tanlash</option>
        </select>
      </FormSection>

      <FormSection label="Savol" hint="Foydalanuvchiga ko'rsatiladigan savol">
        <textarea
          rows={3}
          value={data.prompt}
          onChange={(e) => onUpdate({ prompt: e.target.value })}
          placeholder="Iltimos, emailingizni kiriting:"
          style={{ borderRadius: '10px' }}
        />
      </FormSection>

      <FormSection label="O'zgaruvchiga saqlash">
        <input
          type="text"
          value={data.saveToVariable}
          onChange={(e) => onUpdate({ saveToVariable: e.target.value })}
          placeholder="user_input"
          style={{ borderRadius: '10px' }}
        />
      </FormSection>

      <FormSection label="Kutish vaqti (soniya)">
        <input
          type="number"
          value={data.timeout || 30}
          onChange={(e) => onUpdate({ timeout: parseInt(e.target.value) })}
          style={{ borderRadius: '10px' }}
        />
      </FormSection>
    </div>
  );
}

function LogicConfig({ data, onUpdate }: { data: LogicNodeData; onUpdate: (d: Partial<LogicNodeData>) => void }) {
  const addCondition = () => {
    onUpdate({
      conditions: [...(data.conditions || []), { id: uuid(), variable: '', operator: 'equals', value: '' }]
    });
  };

  const removeCondition = (id: string) => {
    onUpdate({ conditions: data.conditions.filter(c => c.id !== id) });
  };

  return (
    <div className="space-y-4">
      <FormSection label="Mantiq">
        <select
          value={data.logic}
          onChange={(e) => onUpdate({ logic: e.target.value as LogicNodeData['logic'] })}
          style={{ borderRadius: '10px' }}
        >
          <option value="and">VA (hammasi mos kelishi kerak)</option>
          <option value="or">YOKI (bittasi mos kelsa bas)</option>
        </select>
      </FormSection>

      <FormSection label="Shartlar">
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
                  placeholder="O'zgaruvchi nomi"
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
                <option value="equals">Teng</option>
                <option value="not_equals">Teng emas</option>
                <option value="contains">O'z ichiga oladi</option>
                <option value="greater">Katta</option>
                <option value="less">Kichik</option>
                <option value="regex">Regex</option>
              </select>
              <input
                type="text"
                value={cond.value}
                onChange={(e) => {
                  const newConds = [...data.conditions];
                  newConds[idx].value = e.target.value;
                  onUpdate({ conditions: newConds });
                }}
                placeholder="Qiymat"
                style={{ borderRadius: '8px' }}
              />
              <button
                onClick={() => removeCondition(cond.id)}
                className="text-xs mt-2 px-2 py-1 rounded-md transition-colors hover:bg-[var(--danger-dim)]"
                style={{ color: 'var(--danger)' }}
              >
                O'chirish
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
          Shart qo'shish
        </button>
      </FormSection>
    </div>
  );
}

function ExtractorConfig({ data, onUpdate }: { data: ExtractorNodeData; onUpdate: (d: Partial<ExtractorNodeData>) => void }) {
  return (
    <div className="space-y-4">
      <FormSection label="Kirish o'zgaruvchisi">
        <input
          type="text"
          value={data.inputVariable}
          onChange={(e) => onUpdate({ inputVariable: e.target.value })}
          placeholder="llm_response"
          style={{ borderRadius: '10px' }}
        />
      </FormSection>

      <FormSection label="Schema (JSON)" hint="Chiqarish uchun maydonlar strukturasi">
        <textarea
          rows={6}
          value={JSON.stringify(data.schema, null, 2)}
          onChange={(e) => {
            try {
              onUpdate({ schema: JSON.parse(e.target.value) });
            } catch {}
          }}
          placeholder='{"name": {"type": "string"}}'
          style={{ borderRadius: '10px', fontFamily: 'monospace', fontSize: '12px' }}
        />
      </FormSection>

      <FormSection label="Chiqish o'zgaruvchisi">
        <input
          type="text"
          value={data.outputVariable}
          onChange={(e) => onUpdate({ outputVariable: e.target.value })}
          placeholder="extracted_data"
          style={{ borderRadius: '10px' }}
        />
      </FormSection>
    </div>
  );
}

function HumanConfig({ data, onUpdate }: { data: HumanNodeData; onUpdate: (d: Partial<HumanNodeData>) => void }) {
  return (
    <div className="space-y-4">
      <FormSection label="Sabab" hint="Nima uchun inson yordami kerak">
        <input
          type="text"
          value={data.reason}
          onChange={(e) => onUpdate({ reason: e.target.value })}
          placeholder="Foydalanuvchi yordam so'radi"
          style={{ borderRadius: '10px' }}
        />
      </FormSection>

      <FormSection label="Tizim xabari" hint="Foydalanuvchiga ko'rsatiladigan xabar">
        <textarea
          rows={3}
          value={data.systemMessage}
          onChange={(e) => onUpdate({ systemMessage: e.target.value })}
          placeholder="Sizni operator bilan bog'layapmiz..."
          style={{ borderRadius: '10px' }}
        />
      </FormSection>

      <div
        className="flex items-center justify-between p-3 rounded-xl"
        style={{ background: 'var(--background)', border: '1px solid var(--border)' }}
      >
        <div>
          <label className="text-sm font-medium">Adminni xabardor qilish</label>
          <p className="text-xs text-muted">Yangi so'rov haqida bildirishnoma</p>
        </div>
        <label className="relative inline-flex items-center cursor-pointer">
          <input
            type="checkbox"
            checked={data.notifyAdmin}
            onChange={(e) => onUpdate({ notifyAdmin: e.target.checked })}
            className="sr-only peer"
          />
          <div
            className="w-11 h-6 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:rounded-full after:h-5 after:w-5 after:transition-all"
            style={{
              background: data.notifyAdmin ? 'var(--primary)' : 'var(--border)',
            }}
          >
            <div
              className="absolute top-[2px] rounded-full h-5 w-5 transition-all"
              style={{
                background: 'white',
                left: data.notifyAdmin ? '22px' : '2px'
              }}
            />
          </div>
        </label>
      </div>
    </div>
  );
}

function ResponseConfig({ data, onUpdate }: { data: ResponseNodeData; onUpdate: (d: Partial<ResponseNodeData>) => void }) {
  return (
    <div className="space-y-4">
      <FormSection label="Xabar" hint="{{o'zgaruvchi}} ishlatish mumkin">
        <textarea
          rows={6}
          value={data.message}
          onChange={(e) => onUpdate({ message: e.target.value })}
          placeholder="Javob xabaringizni kiriting..."
          style={{ borderRadius: '10px' }}
        />
      </FormSection>

      <div
        className="flex items-center justify-between p-3 rounded-xl"
        style={{ background: 'var(--background)', border: '1px solid var(--border)' }}
      >
        <div>
          <label className="text-sm font-medium">Markdown</label>
          <p className="text-xs text-muted">Formatlangan matn</p>
        </div>
        <label className="relative inline-flex items-center cursor-pointer">
          <input
            type="checkbox"
            checked={data.markdown}
            onChange={(e) => onUpdate({ markdown: e.target.checked })}
            className="sr-only peer"
          />
          <div
            className="w-11 h-6 rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:rounded-full after:h-5 after:w-5 after:transition-all"
            style={{
              background: data.markdown ? 'var(--primary)' : 'var(--border)',
            }}
          >
            <div
              className="absolute top-[2px] rounded-full h-5 w-5 transition-all"
              style={{
                background: 'white',
                left: data.markdown ? '22px' : '2px'
              }}
            />
          </div>
        </label>
      </div>
    </div>
  );
}

export default memo(NodeConfigPanel);
