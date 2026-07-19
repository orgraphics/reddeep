import { BaseAIProvider } from '../BaseAIProvider';
import type { ChatMessage, AIReport } from '../../../types';
import { logger } from '../../../utils/logger';
import { AIError, NetworkError } from '../../../utils/errors';
import { AuthManager } from '../../../auth/AuthManager';

const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

interface GeminiPart {
  text: string;
}

interface GeminiContent {
  parts: GeminiPart[];
  role?: string;
}

interface GeminiCandidate {
  content: GeminiContent;
  finishReason?: string;
}

interface GeminiResponse {
  candidates?: GeminiCandidate[];
  error?: { message: string };
}

export class GeminiProvider extends BaseAIProvider {
  private auth: AuthManager;
  private model = 'gemini-2.0-flash';
  private temperature = 0.7;
  private topP = 0.95;
  private topK = 40;
  private maxOutputTokens = 8192;
  private streaming = true;
  private abortController: AbortController | null = null;

  constructor(settings?: Partial<{
    apiKey: string;
    model: string;
    temperature: number;
    topP: number;
    topK: number;
    maxOutputTokens: number;
    streaming: boolean;
  }>) {
    super();
    if (settings?.apiKey) {
      const model = settings?.model || 'gemini-2.0-flash';
      this.model = model;
      this.auth = new AuthManager({
        method: 'api-key',
        apiKey: settings.apiKey,
        endpoint: `${GEMINI_ENDPOINT}/${model}`,
      });
    }
    if (settings?.model) this.model = settings.model;
    if (settings?.temperature !== undefined) this.temperature = settings.temperature;
    if (settings?.topP !== undefined) this.topP = settings.topP;
    if (settings?.topK !== undefined) this.topK = settings.topK;
    if (settings?.maxOutputTokens !== undefined) this.maxOutputTokens = settings.maxOutputTokens;
    if (settings?.streaming !== undefined) this.streaming = settings.streaming;
  }

  async initialize(): Promise<void> {
    if (!this.auth) {
      logger.warn('GeminiProvider', 'AuthManager not initialized — no API key provided');
    }
  }

  private validateReady(): void {
    if (!this.auth) {
      throw new AIError(
        'Gemini API key has not been configured.\n\nOpen Settings > Gemini and enter your API key.\n\nGet a free key at: https://aistudio.google.com/apikey',
        'AUTH_MISSING',
      );
    }

    const validationError = this.auth.validate();
    if (validationError) {
      throw new AIError(validationError, 'AUTH_INVALID');
    }
  }

  private handleAuthError(responseStatus: number, errorMessage: string): never {
    if (responseStatus === 401 || responseStatus === 403) {
      if (errorMessage.includes('API key')) {
        throw new AIError(
          'Gemini rejected the API key.\n\nPossible causes:\n• The key is invalid or expired\n• The key was not copied completely\n• The key has API restrictions that block this request\n\nGo to Settings > Gemini and verify your API key.\nGet a new key at: https://aistudio.google.com/apikey',
          'AUTH_REJECTED',
        );
      }
      throw new AIError(
        'Authentication failed.\n\nPossible causes:\n• Missing API key\n• Invalid OAuth token\n• Expired login\n• Incorrect Gemini endpoint\n• Wrong authentication method\n\nPlease reconfigure your AI provider in Settings.',
        'AUTH_FAILED',
      );
    }
    throw new AIError(
      errorMessage || `Gemini returned status ${responseStatus}`,
      'API_ERROR',
    );
  }

  async healthCheck(): Promise<boolean> {
    if (!this.auth) return false;
    try {
      const url = this.auth.buildUrl('generateContent');
      const headers = this.auth.buildHeaders();
      this.auth.debugLog('healthCheck', { url });
      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({ contents: [{ parts: [{ text: 'Hello' }] }] }),
        signal: AbortSignal.timeout(10000),
      });
      this.auth.debugLog('healthCheck.response', { status: response.status, ok: response.ok });
      return response.ok;
    } catch {
      return false;
    }
  }

  async summarize(markdown: string): Promise<AIReport> {
    const prompt = `${this.getAnalysisPrompt()}\n\nHere is the discussion to analyze:\n\n${markdown}`;
    const response = await this.sendRequest(prompt);
    return this.parseAIReport(response);
  }

  async chat(messages: ChatMessage[], context: string): Promise<string> {
    const systemInstruction = `You are analyzing a discussion. Use the following context to answer questions:\n\n${context}`;
    const contents = messages.map(m => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));
    return await this.sendChatRequest(contents, systemInstruction);
  }

  async chatStream(
    messages: ChatMessage[],
    context: string,
    onToken: (token: string) => void,
  ): Promise<string> {
    const systemInstruction = `You are analyzing a discussion. Use the following context to answer questions:\n\n${context}`;
    const contents = messages.map(m => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));
    return await this.sendStreamingChatRequest(contents, systemInstruction, onToken);
  }

  cancel(): void {
    this.abortController?.abort();
    this.abortController = null;
  }

  private async sendRequest(prompt: string): Promise<string> {
    this.validateReady();

    this.abortController = new AbortController();
    const url = this.auth!.buildUrl('generateContent');
    const headers = this.auth!.buildHeaders();

    this.auth!.debugLog('sendRequest', {
      url,
      endpoint: 'generateContent',
      model: this.model,
    });

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: this.temperature,
            topP: this.topP,
            topK: this.topK,
            maxOutputTokens: this.maxOutputTokens,
          },
        }),
        signal: this.abortController.signal,
      });

      this.auth!.debugLog('sendRequest.response', {
        status: response.status,
        ok: response.ok,
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        this.handleAuthError(
          response.status,
          errData.error?.message || `Gemini returned status ${response.status}`,
        );
      }

      const data: GeminiResponse = await response.json();
      return data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw new AIError('Request cancelled', 'CANCELLED');
      }
      if (error instanceof AIError) throw error;
      throw new NetworkError(`Failed to connect to Gemini: ${error}`);
    }
  }

  private async sendChatRequest(
    contents: { role: string; parts: { text: string }[] }[],
    systemInstruction: string,
  ): Promise<string> {
    this.validateReady();

    this.abortController = new AbortController();
    const url = this.auth!.buildUrl('generateContent');
    const headers = this.auth!.buildHeaders();

    this.auth!.debugLog('sendChatRequest', {
      url,
      endpoint: 'generateContent',
      model: this.model,
      messageCount: contents.length,
    });

    try {
      const body: Record<string, unknown> = {
        contents,
        systemInstruction: { parts: [{ text: systemInstruction }] },
        generationConfig: {
          temperature: this.temperature,
          topP: this.topP,
          topK: this.topK,
          maxOutputTokens: this.maxOutputTokens,
        },
      };

      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: this.abortController.signal,
      });

      this.auth!.debugLog('sendChatRequest.response', {
        status: response.status,
        ok: response.ok,
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        this.handleAuthError(
          response.status,
          errData.error?.message || `Gemini returned status ${response.status}`,
        );
      }

      const data: GeminiResponse = await response.json();
      return data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw new AIError('Request cancelled', 'CANCELLED');
      }
      if (error instanceof AIError) throw error;
      throw new NetworkError(`Failed to connect to Gemini: ${error}`);
    }
  }

  private async sendStreamingChatRequest(
    contents: { role: string; parts: { text: string }[] }[],
    systemInstruction: string,
    onToken: (token: string) => void,
  ): Promise<string> {
    this.validateReady();

    this.abortController = new AbortController();
    const url = this.auth!.buildUrl('streamGenerateContent');
    const headers: Record<string, string> = {
      ...this.auth!.buildHeaders(),
      'Accept': 'text/event-stream',
    };
    let fullResponse = '';

    this.auth!.debugLog('sendStreamingChatRequest', {
      url,
      endpoint: 'streamGenerateContent',
      model: this.model,
      messageCount: contents.length,
    });

    try {
      const body: Record<string, unknown> = {
        contents,
        systemInstruction: { parts: [{ text: systemInstruction }] },
        generationConfig: {
          temperature: this.temperature,
          topP: this.topP,
          topK: this.topK,
          maxOutputTokens: this.maxOutputTokens,
        },
      };

      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: this.abortController.signal,
      });

      this.auth!.debugLog('sendStreamingChatRequest.response', {
        status: response.status,
        ok: response.ok,
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        this.handleAuthError(
          response.status,
          errData.error?.message || `Gemini streaming returned status ${response.status}`,
        );
      }

      const reader = response.body?.getReader();
      if (!reader) throw new AIError('No response body');

      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.replace(/\r$/, '');
          if (trimmed.startsWith('data: ')) {
            try {
              const raw = JSON.parse(trimmed.slice(6));
              const candidates = Array.isArray(raw) ? raw[0]?.candidates : raw.candidates;
              const text = candidates?.[0]?.content?.parts?.[0]?.text || '';
              if (text) {
                fullResponse += text;
                onToken(text);
              }
            } catch {
              // skip malformed lines
            }
          }
        }
      }

      if (buffer.trim()) {
        const trimmed = buffer.replace(/\r$/, '');
        if (trimmed.startsWith('data: ')) {
          try {
            const raw = JSON.parse(trimmed.slice(6));
            const candidates = Array.isArray(raw) ? raw[0]?.candidates : raw.candidates;
            const text = candidates?.[0]?.content?.parts?.[0]?.text || '';
            if (text) {
              fullResponse += text;
              onToken(text);
            }
          } catch {}
        }
      }

      return fullResponse;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw new AIError('Request cancelled', 'CANCELLED');
      }
      if (error instanceof AIError) throw error;
      throw new NetworkError(`Failed to stream from Gemini: ${error}`);
    }
  }
}
