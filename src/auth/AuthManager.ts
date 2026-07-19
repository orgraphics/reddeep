import { logger } from '../utils/logger';
import { AIError } from '../utils/errors';

export type AuthMethod = 'api-key' | 'oauth';

export interface AuthConfig {
  method: AuthMethod;
  apiKey?: string;
  oauthToken?: string;
  endpoint: string;
}

export class AuthManager {
  private config: AuthConfig;

  constructor(config: AuthConfig) {
    this.config = config;
  }

  validate(): string | null {
    if (this.config.method === 'api-key') {
      if (!this.config.apiKey) {
        return 'Gemini API key has not been configured.\n\nOpen Settings > Gemini and enter your API key.\n\nGet a key at: https://aistudio.google.com/apikey';
      }
      if (this.config.apiKey.length < 10) {
        return 'Gemini API key appears to be invalid (too short).\n\nPlease check your API key in Settings > Gemini.';
      }
    }

    if (this.config.method === 'oauth') {
      if (!this.config.oauthToken) {
        return 'OAuth token has not been obtained.\n\nPlease sign in with your Google account.';
      }
    }

    return null;
  }

  buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    if (this.config.method === 'api-key' && this.config.apiKey) {
      headers['x-goog-api-key'] = this.config.apiKey;
    }

    if (this.config.method === 'oauth' && this.config.oauthToken) {
      headers['Authorization'] = `Bearer ${this.config.oauthToken}`;
    }

    return headers;
  }

  buildUrl(action: string): string {
    let url = this.config.endpoint.replace(/\/+$/, '') + ':' + action;

    if (this.config.method === 'api-key' && this.config.apiKey) {
      url += `?key=${encodeURIComponent(this.config.apiKey)}`;
    }

    return url;
  }

  debugLog(phase: string, info: Record<string, unknown>): void {
    if (this.config.method === 'api-key') {
      logger.debug('AuthManager', phase, {
        ...info,
        method: 'API Key',
        apiKeyPresent: !!this.config.apiKey,
        apiKeyLength: this.config.apiKey?.length || 0,
      });
    } else {
      logger.debug('AuthManager', phase, {
        ...info,
        method: 'OAuth',
        tokenPresent: !!this.config.oauthToken,
      });
    }
  }
}
