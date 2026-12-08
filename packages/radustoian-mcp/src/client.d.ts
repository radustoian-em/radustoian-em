export type SectionName =
  | "about"
  | "case-studies"
  | "expertise"
  | "testimonials"
  | "colleague-testimonials"
  | "publications"
  | "speaking"
  | "skills"
  | "contact"
  | "agentic-architecture";

export interface McpClientOptions {
  url?: string;
  timeoutMs?: number;
  clientInfo?: {
    name: string;
    version: string;
  };
  protocolVersion?: string;
  fetch?: typeof fetch;
}

export interface McpToolContentItem {
  type: string;
  text?: string;
  [key: string]: unknown;
}

export interface McpToolCallResult {
  text: string;
  content: McpToolContentItem[];
  raw: Record<string, unknown>;
}

export interface McpResourceReadResult {
  text: string;
  contents: Array<{
    uri?: string;
    mimeType?: string;
    text?: string;
    [key: string]: unknown;
  }>;
  raw: Record<string, unknown>;
}

export interface McpToolDefinition {
  name: string;
  title?: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
  annotations?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface McpResourceDefinition {
  uri: string;
  name?: string;
  description?: string;
  mimeType?: string;
  [key: string]: unknown;
}

export declare class McpClientError extends Error {
  code?: number;
  data?: unknown;
  constructor(message: string, code?: number, data?: unknown);
}

export declare class RaduStoianMcpClient {
  url: string;
  timeoutMs: number;
  clientInfo: { name: string; version: string };
  protocolVersion: string;
  sessionId: string | null;
  serverInfo: Record<string, unknown> | null;
  capabilities: Record<string, unknown> | null;

  constructor(options?: McpClientOptions);
  initialize(): Promise<Record<string, unknown>>;
  listTools(): Promise<McpToolDefinition[]>;
  callTool(name: string, args?: Record<string, unknown>): Promise<McpToolCallResult>;
  ask(query: string): Promise<McpToolCallResult>;
  getSection(section: SectionName): Promise<McpToolCallResult>;
  getInvestigationLinks(): Promise<McpToolCallResult>;
  listResources(): Promise<McpResourceDefinition[]>;
  readResource(uri: string): Promise<McpResourceReadResult>;
  close(): Promise<void>;
}

export default RaduStoianMcpClient;
