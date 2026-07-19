import type { Discussion, ExtractionProgress, AIReport, ChatMessage, ChunkInfo, ChatSession } from './types';

export interface IExtractor {
  canHandle(url: string): boolean;
  extract(): Promise<Discussion>;
  loadMore(): Promise<void>;
  cleanup(): void;
}

export interface IAIProvider {
  initialize(): Promise<void>;
  summarize(markdown: string): Promise<AIReport>;
  chat(messages: ChatMessage[], context: string): Promise<string>;
  chatStream(messages: ChatMessage[], context: string, onToken: (token: string) => void): Promise<string>;
  cancel(): void;
  healthCheck(): Promise<boolean>;
}

export interface IMarkdownGenerator {
  generate(discussion: Discussion): string;
  generateReport(report: AIReport): string;
}

export interface IChatEngine {
  addMessage(message: ChatMessage): void;
  getMessages(): ChatMessage[];
  clear(): void;
  indexContent(markdown: string): Promise<void>;
  retrieveRelevant(query: string, topK?: number): Promise<ChunkInfo[]>;
  getContext(): string;
}

export interface IStorageProvider {
  saveDiscussion(discussion: Discussion): Promise<void>;
  getDiscussion(id: string): Promise<Discussion | null>;
  getAllDiscussions(): Promise<Discussion[]>;
  deleteDiscussion(id: string): Promise<void>;
  saveSettings(settings: AppSettings): Promise<void>;
  getSettings(): Promise<AppSettings>;
  saveChatSession(session: ChatSession): Promise<void>;
  getChatSession(id: string): Promise<ChatSession | null>;
  deleteChatSession(id: string): Promise<void>;
  clearAll(): Promise<void>;
}

export interface AppSettings {
  general: GeneralSettings;
  ai: AISettings;
  ollama: OllamaSettings;
  gemini: GeminiiSettings;
  extraction: ExtractionSettings;
  markdown: MarkdownSettings;
  storage: StorageSettings;
  appearance: AppearanceSettings;
  advanced: AdvancedSettings;
}

export interface GeneralSettings {
  language: string;
  theme: 'light' | 'dark' | 'system';
  animations: boolean;
  autoAnalyze: boolean;
  autoSave: boolean;
  notifications: boolean;
}

export interface AISettings {
  provider: 'ollama' | 'gemini';
  temperature: number;
  streaming: boolean;
  contextSize: number;
  promptTemplate: string;
}

export interface OllamaSettings {
  serverUrl: string;
  model: string;
  temperature: number;
  contextSize: number;
  streaming: boolean;
}

export interface GeminiiSettings {
  apiKey: string;
  model: string;
  temperature: number;
  topP: number;
  topK: number;
  maxOutputTokens: number;
  streaming: boolean;
}

export interface ExtractionSettings {
  loadReplies: boolean;
  autoScroll: boolean;
  includeImages: boolean;
  includeLinks: boolean;
  includeMetadata: boolean;
  includeVotes: boolean;
  includeDeleted: boolean;
  maxComments: number;
}

export interface MarkdownSettings {
  headingStyle: 'atx' | 'setext';
  codeTheme: string;
  metadata: boolean;
  statistics: boolean;
  collapseReplies: boolean;
}

export interface StorageSettings {
  defaultFolder: string;
  rememberFolder: boolean;
  history: boolean;
  autoSave: boolean;
}

export interface AppearanceSettings {
  theme: 'light' | 'dark' | 'system';
  font: string;
  accentColor: string;
  roundedCorners: boolean;
  animations: boolean;
  transparency: boolean;
  compactMode: boolean;
}

export interface AdvancedSettings {
  developerMode: boolean;
  verboseLogs: boolean;
  performanceMonitor: boolean;
}
