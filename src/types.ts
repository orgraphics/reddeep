export interface Author {
  name: string;
  avatar?: string;
  flair?: string;
}

export interface Comment {
  id: string;
  author: Author;
  content: string;
  depth: number;
  timestamp?: string;
  score?: number;
  parentId?: string;
  children: Comment[];
  isDeleted?: boolean;
  isCollapsed?: boolean;
}

export interface Discussion {
  title: string;
  url: string;
  website: string;
  author: Author;
  subreddit?: string;
  content: string;
  comments: Comment[];
  extractionTime: string;
  totalComments: number;
  uniqueAuthors: number;
  averageDepth: number;
}

export interface DiscussionMetadata {
  title: string;
  website: string;
  author: string;
  subreddit?: string;
  commentsCount: number;
  extractionTime: string;
}

export interface ExtractionProgress {
  current: number;
  total: number;
  phase: string;
}

export interface AIReport {
  executiveSummary: string;
  mainTopic: string;
  keyInsights: string[];
  consensus: string[];
  disagreements: string[];
  technicalDetails: string[];
  actionableAdvice: string[];
  frequentlyMentionedTopics: string[];
  bestComments: string[];
  importantQuotes: string[];
  risks: string[];
  opportunities: string[];
  sentimentAnalysis: {
    positive: number;
    neutral: number;
    negative: number;
  };
  followUpQuestions: string[];
  finalConclusion: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: number;
}

export interface ChatSession {
  id: string;
  discussionTitle: string;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
}

export interface ChunkInfo {
  index: number;
  content: string;
  tokens: number;
  startOffset: number;
  endOffset: number;
}

export type AIProviderType = 'ollama' | 'gemini';

export type ThemeMode = 'light' | 'dark' | 'system';

export type ExtractionStatus = 'idle' | 'extracting' | 'completed' | 'error';

export type AnalysisStatus = 'idle' | 'analyzing' | 'completed' | 'error';

export type ExportFormat = 'markdown' | 'json' | 'text';
