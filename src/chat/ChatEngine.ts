import type { IChatEngine } from '../interfaces';
import type { ChatMessage, ChunkInfo } from '../types';
import { generateId, generateMessageId } from '../utils/ids';
import { logger } from '../utils/logger';

export class ChatEngine implements IChatEngine {
  private messages: ChatMessage[] = [];
  private chunks: ChunkInfo[] = [];
  private fullMarkdown = '';
  private sessionId: string;

  constructor() {
    this.sessionId = generateId();
  }

  addMessage(message: ChatMessage): void {
    this.messages.push({
      ...message,
      id: message.id || generateMessageId(),
      timestamp: message.timestamp || Date.now(),
    });
  }

  getMessages(): ChatMessage[] {
    return [...this.messages];
  }

  clear(): void {
    this.messages = [];
    this.chunks = [];
    this.fullMarkdown = '';
    this.sessionId = generateId();
    logger.info('ChatEngine', 'Cleared all chat data');
  }

  async indexContent(markdown: string): Promise<void> {
    this.fullMarkdown = markdown;
    this.chunks = this.chunkText(markdown);
    logger.info('ChatEngine', `Indexed ${this.chunks.length} chunks`);
  }

  async retrieveRelevant(query: string, topK = 5): Promise<ChunkInfo[]> {
    if (this.chunks.length === 0) return [];

    const scored = this.chunks.map(chunk => ({
      chunk,
      score: this.similarityScore(query, chunk.content),
    }));

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, topK).map(s => s.chunk);
  }

  getContext(): string {
    return this.fullMarkdown;
  }

  getSessionId(): string {
    return this.sessionId;
  }

  async getRelevantContext(query: string, maxChars = 4000): Promise<string> {
    const relevant = this.chunks.filter(chunk =>
      chunk.content.toLowerCase().includes(query.toLowerCase()),
    );

    if (relevant.length > 0) {
      let context = '';
      for (const chunk of relevant) {
        if (context.length + chunk.content.length > maxChars) break;
        context += chunk.content + '\n\n';
      }
      return context.trim() || this.getContext().slice(0, maxChars);
    }

    const chunks = await this.retrieveRelevant(query, 3);
    let context = '';
    for (const chunk of chunks) {
      if (context.length + chunk.content.length > maxChars) break;
      context += chunk.content + '\n\n';
    }
    return context.trim() || this.getContext().slice(0, maxChars);
  }

  private chunkText(text: string, maxTokens = 500): ChunkInfo[] {
    const chunks: ChunkInfo[] = [];
    const paragraphs = text.split(/\n\n+/);
    let currentChunk = '';
    let currentTokens = 0;
    let chunkIndex = 0;
    let startOffset = 0;

    for (const para of paragraphs) {
      const paraTokens = this.estimateTokens(para);

      if (currentTokens + paraTokens > maxTokens && currentChunk.length > 0) {
        chunks.push({
          index: chunkIndex,
          content: currentChunk.trim(),
          tokens: currentTokens,
          startOffset,
          endOffset: startOffset + currentChunk.length,
        });
        chunkIndex++;
        startOffset += currentChunk.length;
        currentChunk = '';
        currentTokens = 0;
      }

      currentChunk += para + '\n\n';
      currentTokens += paraTokens;
    }

    if (currentChunk.trim()) {
      chunks.push({
        index: chunkIndex,
        content: currentChunk.trim(),
        tokens: currentTokens,
        startOffset,
        endOffset: startOffset + currentChunk.length,
      });
    }

    return chunks;
  }

  private estimateTokens(text: string): number {
    return Math.ceil(text.length / 4);
  }

  private similarityScore(query: string, content: string): number {
    const queryWords = query.toLowerCase().split(/\s+/).filter(w => w.length > 2);
    const contentLower = content.toLowerCase();
    let matches = 0;
    for (const word of queryWords) {
      if (contentLower.includes(word)) matches++;
    }
    return queryWords.length > 0 ? matches / queryWords.length : 0;
  }
}
