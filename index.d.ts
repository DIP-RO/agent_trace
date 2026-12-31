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
export class AgentTrace {
  static fromJSON(snapshot: unknown, options?: { redact?: (text: string) => string }): AgentTrace;
  find(filter?: { agent?: string; maxConfidence?: number }): Decision[];
  summary(): { decisions: number; agents: number; roots: number; merges: number; leaves: number };
  constructor(options?: { traceId?: string; redact?: (text: string) => string });
  readonly traceId: string;
  readonly size: number;
  record(input: DecisionInput): string;
  get(id: string): Decision | undefined;
  descendants(id: string): Decision[];
  lineage(id: string): Decision[];
  explain(id: string): string;
  toJSON(): TraceSnapshot;
}
