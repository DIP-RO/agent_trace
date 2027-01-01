export interface DecisionInput {
  agent: string;
  choice: string;
  reason: string;
  parents?: readonly string[];
  evidence?: readonly string[];
  alternatives?: readonly string[];
  confidence?: number;
}
export interface Decision extends DecisionInput {
  id: string;
  timestamp: string;
  parents: string[];
  evidence: string[];
  alternatives: string[];
}
export interface TraceSnapshot {
  version: 1;
  traceId: string;
  decisions: Decision[];
}
export interface AgentStats {
  agent: string;
  decisions: number;
  scored: number;
  averageConfidence: number | null;
}
export type DecisionPatch = Partial<Pick<DecisionInput,
  'choice' | 'reason' | 'confidence' | 'evidence' | 'alternatives'>>;
export type ReplayHandler = (event: Decision, parents: Decision[], context: ReplayContext) =>
  DecisionPatch | void | PromiseLike<DecisionPatch | void>;
export interface ReplayContext {
  mode: 'dry-run' | 'recorded' | 'live';
  sideEffect<T>(name: string, action?: () => T): T;
}
export interface ReplayResult {
  snapshot: TraceSnapshot;
  visited: string[];
  changes: Array<{ before: Decision; after: Decision }>;
}
export interface SourceDocument {
  id?: string;
  metadata?: { source?: string; [key: string]: unknown };
  pageContent?: string;
}
export interface DecisionEdge { from: string; to: string }
export interface ImpactReport { count: number; agents: string[]; leafIds: string[] }
export interface TraceDiff {
  added: Decision[];
  removed: Decision[];
  changed: Array<{ before: Decision; after: Decision }>;
}
export interface IntegrationOptions {
  input: Record<string, unknown> | ((value: unknown, args: unknown[]) => Record<string, unknown>);
  method?: string;
  kind?: 'model' | 'tool' | 'workflow' | 'generic';
  onResult?: (result: { id: string; result: unknown; durationMs: number }) => void;
}
export type WrappedCall = (...args: any[]) => any;
export function wrap(target: AgentTrace, callable: unknown, options: IntegrationOptions): WrappedCall;
export function wrapModel(target: AgentTrace, model: unknown, options: IntegrationOptions): WrappedCall;
export function wrapTool(target: AgentTrace, tool: unknown, options: IntegrationOptions): WrappedCall;
export function wrapWorkflow(target: AgentTrace, workflow: unknown, options: IntegrationOptions): WrappedCall;
export class AgentTrace {
  sourceImpact(source: string): { direct: Decision[]; indirect: Decision[] };
  withoutEvidence(options?: { inherited?: boolean }): Decision[];
  handoffStats(): Array<{ sender: string; receiver: string; count: number }>;
  snapshotMany(ids: readonly string[]): TraceSnapshot;
  diff(snapshot: TraceSnapshot): TraceDiff;
  edges(): DecisionEdge[];
  handoffs(): DecisionEdge[];
  longestPath(id: string): Decision[];
  impact(id: string): ImpactReport;
  reviewQueue(options?: { threshold?: number; includeUnscored?: boolean }): Decision[];
  bySource(source: string): Decision[];
  toMermaid(id?: string): string;
  replay(start: string, handler: ReplayHandler, options?: { to?: string; mode?: ReplayContext['mode']; effects?: Record<string, unknown> }): Promise<ReplayResult>;
  counterfactual(start: string, patch: DecisionPatch, recompute?: ReplayHandler,
    options?: { to?: string; mode?: ReplayContext['mode']; effects?: Record<string, unknown> }): Promise<ReplayResult>;
  provenance(id: string): Array<{ decisionId: string; agent: string; source: string }>;
  recordRetrieval(input: Omit<DecisionInput, 'evidence'>, documents: readonly SourceDocument[]): string;
  assertDecision(id: string, expected: Partial<Decision>): Decision;
  invoke<I, O, C = unknown>(input: DecisionInput,
    runnable: { invoke(value: I, config?: C): O }, value: I, config?: C):
    Promise<{ id: string; result: Awaited<O>; durationMs: number }>;
  parents(id: string): Decision[];
  siblings(id: string): Decision[];
  commonAncestors(left: string, right: string): Decision[];
  depth(id: string): number;
  levels(): Decision[][];
  search(text: string): Decision[];
  agentStats(): AgentStats[];
  static fromJSON(snapshot: unknown, options?: { redact?: (text: string) => string }): AgentTrace;
  find(filter?: { agent?: string; maxConfidence?: number }): Decision[];
  summary(): { decisions: number; agents: number; roots: number; merges: number; leaves: number };
  constructor(options?: { traceId?: string; redact?: (text: string) => string });
  readonly traceId: string;
  readonly size: number;
  record(input: DecisionInput): string;
  agent(name: string): (input: Omit<DecisionInput, 'agent'>) => string;
  follow(parent: string, input: Omit<DecisionInput, 'parents'>): string;
  recordMany(inputs: readonly DecisionInput[]): string[];
  run<T>(input: DecisionInput, task: (id: string) => T): Promise<{ id: string; result: Awaited<T> }>;
  roots(): Decision[];
  leaves(): Decision[];
  children(id: string): Decision[];
  latest(agent?: string): Decision | undefined;
  path(from: string, to: string): Decision[];
  snapshot(id: string): TraceSnapshot;
  get(id: string): Decision | undefined;
  descendants(id: string): Decision[];
  lineage(id: string): Decision[];
  explain(id: string): string;
  toJSON(): TraceSnapshot;
}
