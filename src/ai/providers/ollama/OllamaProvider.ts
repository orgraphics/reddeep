import { BaseAIProvider } from '../BaseAIProvider';
import type { ChatMessage, AIReport } from '../../../types';
import { logger } from '../../../utils/logger';
import { AIError, NetworkError } from '../../../utils/errors';

interface OllamaModel {
  name: string;
  modified_at: string;
  size: number;
}

interface OllamaResponse {
  model: string;
  created_at: string;
  response: string;
  done: boolean;
}

export class OllamaProvider extends BaseAIProvider {
  private baseUrl = 'http://localhost:11434/v1';
  private model = 'llama3.2';
  private temperature = 0.7;
  private contextSize = 4096;
  private streaming = true;
  private abortController: AbortController | null = null;

  constructor(settings?: Partial<{
    serverUrl: string;
    model: string;
    temperature: number;
    contextSize: number;
    streaming: boolean;
  }>) {
    super();
    if (settings?.serverUrl) this.baseUrl = settings.serverUrl;
    if (settings?.model) this.model = settings.model;
    if (settings?.temperature !== undefined) this.temperature = settings.temperature;
    if (settings?.contextSize) this.contextSize = settings.contextSize;
    if (settings?.streaming !== undefined) this.streaming = settings.streaming;
  }

  async initialize(): Promise<void> {
    logger.info('OllamaProvider', 'Initialized');
  }

  async healthCheck(): Promise<boolean> {
    try {
      const response = await fetch(`${this.baseUrl}/api/tags`, {
        signal: AbortSignal.timeout(5000),
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  async listModels(): Promise<OllamaModel[]> {
    try {
      const response = await fetch(`${this.baseUrl}/api/tags`, {
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new NetworkError(`Failed to fetch models: ${response.status}`);
      const data = await response.json();
      return data.models || [];
    } catch (error) {
      logger.error('OllamaProvider', 'Failed to list models', error);
      return [];
    }
  }

  async summarize(markdown: string): Promise<AIReport> {
    const prompt = `${this.getAnalysisPrompt()}\n\nHere is the discussion to analyze:\n\n${markdown}`;
    const response = await this.sendRequest(prompt);
    return this.parseAIReport(response);
  }

  async chat(messages: ChatMessage[], context: string): Promise<string> {
    const systemPrompt = `You are analyzing a discussion. Use the following context to answer questions:\n\n${context}`;
    const ollamaMessages = [
      { role: 'system', content: systemPrompt },
      ...messages.map(m => ({ role: m.role, content: m.content })),
    ];
    return await this.sendChatRequest(ollamaMessages);
  }

  async chatStream(
    messages: ChatMessage[],
    context: string,
    onToken: (token: string) => void,
  ): Promise<string> {
    const systemPrompt = `You are analyzing a discussion. Use the following context to answer questions:\n\n${context}`;
    const ollamaMessages = [
      { role: 'system', content: systemPrompt },
      ...messages.map(m => ({ role: m.role, content: m.content })),
    ];
    return await this.sendStreamingChatRequest(ollamaMessages, onToken);
  }

  cancel(): void {
    this.abortController?.abort();
    this.abortController = null;
  }

  private async sendRequest(prompt: string): Promise<string> {
    this.abortController = new AbortController();

    try {
      const response = await fetch(`${this.baseUrl}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.model,
          prompt,
          stream: false,
          options: {
            temperature: this.temperature,
            num_ctx: this.contextSize,
          },
        }),
        signal: this.abortController.signal,
      });

      if (!response.ok) {
        const body = await response.text().catch(() => '');
        throw new AIError(`Ollama returned status ${response.status}: ${body}`);
      }

      const data: OllamaResponse = await response.json();
      return data.response;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw new AIError('Request cancelled', 'CANCELLED');
      }
      if (error instanceof AIError) throw error;
      throw new NetworkError(`Failed to connect to Ollama: ${error}`);
    }
  }

  private async sendChatRequest(messages: { role: string; content: string }[]): Promise<string> {
    this.abortController = new AbortController();

    try {
      const response = await fetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.model,
          messages,
          stream: false,
          options: {
            temperature: this.temperature,
            num_ctx: this.contextSize,
          },
        }),
        signal: this.abortController.signal,
      });

      if (!response.ok) {
        const body = await response.text().catch(() => '');
        throw new AIError(`Ollama chat returned status ${response.status}: ${body}`);
      }

      const data = await response.json();
      return data.message?.content || '';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw new AIError('Request cancelled', 'CANCELLED');
      }
      if (error instanceof AIError) throw error;
      throw new NetworkError(`Failed to connect to Ollama: ${error}`);
    }
  }

  private async sendStreamingChatRequest(
    messages: { role: string; content: string }[],
    onToken: (token: string) => void,
  ): Promise<string> {
    this.abortController = new AbortController();
    let fullResponse = '';

    try {
      const response = await fetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.model,
          messages,
          stream: true,
          options: {
            temperature: this.temperature,
            num_ctx: this.contextSize,
          },
        }),
        signal: this.abortController.signal,
      });

      if (!response.ok) {
        const body = await response.text().catch(() => '');
        throw new AIError(`Ollama streaming returned status ${response.status}: ${body}`);
      }

      const reader = response.body?.getReader();
      if (!reader) throw new AIError('No response body');

      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split('\n').filter(l => l.trim());

        for (const line of lines) {
          try {
            const data = JSON.parse(line);
            if (data.message?.content) {
              fullResponse += data.message.content;
              onToken(data.message.content);
            }
            if (data.done) break;
          } catch {
            // skip malformed JSON lines
          }
        }
      }

      return fullResponse;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw new AIError('Request cancelled', 'CANCELLED');
      }
      if (error instanceof AIError) throw error;
      throw new NetworkError(`Failed to stream from Ollama: ${error}`);
    }
  }
}
