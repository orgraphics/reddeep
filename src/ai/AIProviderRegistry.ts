import type { IAIProvider } from '../interfaces';
import type { AIProviderType } from '../types';
import { OllamaProvider } from './providers/ollama/OllamaProvider';
import { GeminiProvider } from './providers/gemini/GeminiProvider';
import { logger } from '../utils/logger';

class AIProviderRegistry {
  private providers: Map<AIProviderType, IAIProvider> = new Map();
  private currentProvider: AIProviderType = 'ollama';

  constructor() {
    this.registerDefault();
  }

  private registerDefault(): void {
    this.providers.set('ollama', new OllamaProvider());
    this.providers.set('gemini', new GeminiProvider());
  }

  register(type: AIProviderType, provider: IAIProvider): void {
    this.providers.set(type, provider);
    logger.info('AIProviderRegistry', `Registered provider: ${type}`);
  }

  getProvider(type?: AIProviderType): IAIProvider {
    const key = type || this.currentProvider;
    const provider = this.providers.get(key);
    if (!provider) {
      throw new Error(`AI provider '${key}' not registered`);
    }
    return provider;
  }

  setCurrent(type: AIProviderType): void {
    if (this.providers.has(type)) {
      this.currentProvider = type;
      logger.info('AIProviderRegistry', `Current provider set to: ${type}`);
    }
  }

  getCurrent(): IAIProvider {
    return this.getProvider(this.currentProvider);
  }

  getCurrentType(): AIProviderType {
    return this.currentProvider;
  }

  async healthCheck(type: AIProviderType): Promise<boolean> {
    try {
      const provider = this.getProvider(type);
      return await provider.healthCheck();
    } catch {
      return false;
    }
  }

  configureProvider(type: AIProviderType, settings: Record<string, unknown>): void {
    if (type === 'ollama') {
      this.providers.set(type, new OllamaProvider(settings));
    } else if (type === 'gemini') {
      this.providers.set(type, new GeminiProvider(settings));
    }
    logger.info('AIProviderRegistry', `Configured provider: ${type}`);
  }
}

export const aiProviderRegistry = new AIProviderRegistry();
