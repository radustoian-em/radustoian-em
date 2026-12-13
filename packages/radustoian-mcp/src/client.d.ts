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

export type ArticlePlatform = "all" | "linkedin" | "substack" | "linkedin_post";

export interface SearchArticlesOptions {
  platform?: ArticlePlatform;
  limit?: number;
}

export type McpAskSourcePlatform =
  | "linkedin"
  | "substack"
  | "linkedin_post"
  | "case_study"
  | "profile";

export interface McpAskRecommendation {
  title: string;
  summary: string;
  source_ids: number[];
}

export interface McpAskSource {
  id: number;
  title: string;
  url: string;
  platform: McpAskSourcePlatform;
  published: string | null;
}

export interface McpAskCaseStudy {
  client: string;
  result: string;
  url: string;
}

export interface McpAskStructuredContent {
  answer: string;
  recommendations: McpAskRecommendation[];
  sources: McpAskSource[];
  related_case_studies: McpAskCaseStudy[];
  followups: string[];
}

export interface McpToolCallResult<TStructured = Record<string, unknown>> {
  text: string;
  content: McpToolContentItem[];
  structuredContent: TStructured | null;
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
  outputSchema?: Record<string, unknown>;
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
  instructions: string | null;

  constructor(options?: McpClientOptions);
  initialize(): Promise<Record<string, unknown>>;
  listTools(): Promise<McpToolDefinition[]>;
  callTool<TStructured = Record<string, unknown>>(
    name: string,
    args?: Record<string, unknown>
  ): Promise<McpToolCallResult<TStructured>>;
  ask(query: string): Promise<McpToolCallResult<McpAskStructuredContent>>;
  searchArticles(query: string, options?: SearchArticlesOptions): Promise<McpToolCallResult>;
  getSection(section: SectionName): Promise<McpToolCallResult>;
  getInvestigationLinks(): Promise<McpToolCallResult>;
  listResources(): Promise<McpResourceDefinition[]>;
  readResource(uri: string): Promise<McpResourceReadResult>;
  close(): Promise<void>;
}

export default RaduStoianMcpClient;
