import { create } from 'zustand';
import { Node, Edge, OnNodesChange, OnEdgesChange, applyNodeChanges, applyEdgeChanges, Connection, addEdge } from '@xyflow/react';
import { v4 as uuid } from 'uuid';
import { NodeType, NodeData, Bot } from './types';

interface FlowState {
  // Flow data
  nodes: Node<NodeData>[];
  edges: Edge[];

  // Selected
  selectedNode: Node<NodeData> | null;

  // Bot info
  bot: Bot | null;
  isDirty: boolean;

  // Actions
  setNodes: (nodes: Node<NodeData>[]) => void;
  setEdges: (edges: Edge[]) => void;
  onNodesChange: OnNodesChange<Node<NodeData>>;
  onEdgesChange: OnEdgesChange;
  onConnect: (connection: Connection) => void;

  addNode: (type: NodeType, position: { x: number; y: number }) => void;
  updateNodeData: (nodeId: string, data: Partial<NodeData>) => void;
  deleteNode: (nodeId: string) => void;

  selectNode: (node: Node<NodeData> | null) => void;

  setBot: (bot: Bot | null) => void;
  setDirty: (dirty: boolean) => void;

  // Reset
  reset: () => void;
}

const getDefaultNodeData = (type: NodeType): NodeData => {
  switch (type) {
    case 'start':
      return { label: 'Start', trigger: 'message' };
    case 'llm':
      return {
        label: 'LLM Generation',
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        temperature: 0.7,
        maxTokens: 2048,
        systemPrompt: '',
        outputVariable: 'llm_response',
        enableTools: false,
        tools: []
      };
    case 'router':
      return {
        label: 'Semantic Router',
        routes: [
          { id: uuid(), name: 'Route 1', description: 'First route' }
        ],
        fallbackRoute: undefined
      };
    case 'knowledge':
      return {
        label: 'Knowledge Base',
        knowledgeBaseId: undefined,
        topK: 3,
        threshold: 0.75,
        outputVariable: 'context'
      };
    case 'api':
      return {
        label: 'API Action',
        method: 'POST',
        url: '',
        headers: {},
        body: '',
        outputVariable: 'api_response'
      };
    case 'userInput':
      return {
        label: 'User Input',
        inputType: 'text',
        prompt: 'Please provide input:',
        saveToVariable: 'user_input',
        timeout: 30
      };
    case 'logic':
      return {
        label: 'Logic / Condition',
        conditions: [
          { id: uuid(), variable: '', operator: 'equals', value: '' }
        ],
        logic: 'and'
      };
    case 'extractor':
      return {
        label: 'Structured Extractor',
        schema: {},
        inputVariable: 'llm_response',
        outputVariable: 'extracted_data'
      };
    case 'human':
      return {
        label: 'Human Takeover',
        reason: 'User requested human assistance',
        systemMessage: 'Connecting you to a human agent...',
        notifyAdmin: true
      };
    case 'response':
      return {
        label: 'Response',
        message: '{{synthesized_response}}',
        markdown: true
      };
    case 'memoryStore':
      return {
        label: 'Memory Store',
        action: 'load',
        fields: [
          { key: 'client_name', variable: 'client_name', defaultValue: '' },
          { key: 'client_phone', variable: 'client_phone', defaultValue: '' },
          { key: 'lead_temperature', variable: 'lead_temperature', defaultValue: 'cold' }
        ],
        sessionKey: '{{chat_id}}'
      };
    case 'leadScoring':
      return {
        label: 'Lead Scoring',
        rules: {
          hot: [
            { id: 'h1', condition: 'has_phone', weight: 30 },
            { id: 'h2', condition: 'has_name', weight: 20 },
            { id: 'h3', condition: 'said_want', weight: 30 },
            { id: 'h4', condition: 'response_time', value: '5', weight: 20 }
          ],
          warm: [
            { id: 'w1', condition: 'said_want', weight: 50 },
            { id: 'w2', condition: 'response_time', value: '15', weight: 30 }
          ]
        },
        hotThreshold: 70,
        warmThreshold: 40,
        outputVariable: 'lead_score',
        scoreVariable: 'lead_temperature'
      };
    case 'orderCollector':
      return {
        label: 'Order Collector',
        customerNameVar: '{{client_name}}',
        customerPhoneVar: '{{client_phone}}',
        deliveryAddressVar: '{{delivery_address}}',
        productNameVar: '{{selected_product}}',
        productQuantityVar: '{{product_quantity}}',
        productPriceVar: '{{product_price}}',
        telegramChannelId: '',
        deliveryPrices: {
          pickup: 0,
          city: 15000,
          region: 25000
        },
        requirePaymentForRegion: true,
        alwaysRequirePayment: false,
        orderIdVar: 'order_id',
        deliveryTypeVar: 'delivery_type',
        deliveryPriceVar: 'delivery_price',
        totalPriceVar: 'total_price',
        paymentRequiredVar: 'payment_required'
      };
    case 'agentRouter':
      return {
        label: 'Agent Router',
        selectedAgents: [],
        classificationMode: 'auto',
        defaultAgentId: undefined,
        outputVariable: 'agent_response'
      };
    case 'responseSynthesizer':
      return {
        label: 'Response Synthesizer',
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        temperature: 0.3,
        inputVariable: 'parallel_responses',
        outputVariable: 'synthesized_response',
        skipIfSingle: true,
        maxTokens: 1024
      };
    default:
      return { label: 'Unknown' } as NodeData;
  }
};

export const useFlowStore = create<FlowState>((set, get) => ({
  nodes: [],
  edges: [],
  selectedNode: null,
  bot: null,
  isDirty: false,

  setNodes: (nodes) => set({ nodes, isDirty: true }),
  setEdges: (edges) => set({ edges, isDirty: true }),

  onNodesChange: (changes) => {
    set({
      nodes: applyNodeChanges(changes, get().nodes),
      isDirty: true
    });
  },

  onEdgesChange: (changes) => {
    set({
      edges: applyEdgeChanges(changes, get().edges),
      isDirty: true
    });
  },

  onConnect: (connection) => {
    set({
      edges: addEdge(connection, get().edges),
      isDirty: true
    });
  },

  addNode: (type, position) => {
    const newNode: Node<NodeData> = {
      id: `${type}_${uuid().slice(0, 8)}`,
      type,
      position,
      data: getDefaultNodeData(type)
    };
    set({
      nodes: [...get().nodes, newNode],
      isDirty: true
    });
  },

  updateNodeData: (nodeId, data) => {
    const updatedNodes = get().nodes.map((node) =>
      node.id === nodeId
        ? { ...node, data: { ...node.data, ...data } }
        : node
    );

    // Also update selectedNode if it's the one being updated
    const currentSelected = get().selectedNode;
    const updatedSelectedNode = currentSelected?.id === nodeId
      ? { ...currentSelected, data: { ...currentSelected.data, ...data } }
      : currentSelected;

    set({
      nodes: updatedNodes,
      selectedNode: updatedSelectedNode,
      isDirty: true
    });
  },

  deleteNode: (nodeId) => {
    set({
      nodes: get().nodes.filter((node) => node.id !== nodeId),
      edges: get().edges.filter(
        (edge) => edge.source !== nodeId && edge.target !== nodeId
      ),
      selectedNode: get().selectedNode?.id === nodeId ? null : get().selectedNode,
      isDirty: true
    });
  },

  selectNode: (node) => set({ selectedNode: node }),

  setBot: (bot) => set({ bot }),
  setDirty: (isDirty) => set({ isDirty }),

  reset: () => set({
    nodes: [],
    edges: [],
    selectedNode: null,
    bot: null,
    isDirty: false
  })
}));
