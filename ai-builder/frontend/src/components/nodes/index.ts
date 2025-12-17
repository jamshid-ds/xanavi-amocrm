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
};
