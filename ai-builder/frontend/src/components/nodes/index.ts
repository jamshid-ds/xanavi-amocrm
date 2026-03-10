import StartNode from './StartNode';
import LLMNode from './LLMNode';
import RouterNode from './RouterNode';
import KnowledgeNode from './KnowledgeNode';
import APINode from './APINode';
import InputNode from './InputNode';
import LogicNode from './LogicNode';
import ExtractorNode from './ExtractorNode';
import HumanNode from './HumanNode';
import ResponseNode from './ResponseNode';
import MemoryStoreNode from './MemoryStoreNode';
import LeadScoringNode from './LeadScoringNode';
import OrderCollectorNode from './OrderCollectorNode';
import AgentRouterNode from './AgentRouterNode';
import ClassifierNode from './ClassifierNode';
import ConditionNode from './ConditionNode';
import ResponseSynthesizerNode from './ResponseSynthesizerNode';

export const nodeTypes = {
  start: StartNode,
  llm: LLMNode,
  router: RouterNode,
  knowledge: KnowledgeNode,
  api: APINode,
  userInput: InputNode,
  logic: LogicNode,
  extractor: ExtractorNode,
  human: HumanNode,
  response: ResponseNode,
  memoryStore: MemoryStoreNode,
  leadScoring: LeadScoringNode,
  orderCollector: OrderCollectorNode,
  agentRouter: AgentRouterNode,
  classifier: ClassifierNode,
  condition: ConditionNode,
  responseSynthesizer: ResponseSynthesizerNode,
};

export {
  StartNode,
  LLMNode,
  RouterNode,
  KnowledgeNode,
  APINode,
  InputNode,
  LogicNode,
  ExtractorNode,
  HumanNode,
  ResponseNode,
  MemoryStoreNode,
  LeadScoringNode,
  OrderCollectorNode,
  AgentRouterNode,
  ClassifierNode,
  ConditionNode,
  ResponseSynthesizerNode,
};
