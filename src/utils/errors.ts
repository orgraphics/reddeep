import { logger } from './logger';

export class ExtensionError extends Error {
  constructor(
    message: string,
    public code: string,
    public recoverable: boolean = false,
  ) {
    super(message);
    this.name = 'ExtensionError';
  }
}

export class NetworkError extends ExtensionError {
  constructor(message: string) {
    super(message, 'NETWORK_ERROR', true);
    this.name = 'NetworkError';
  }
}

export class AIError extends ExtensionError {
  constructor(message: string, code: string = 'AI_ERROR') {
    super(message, code, true);
    this.name = 'AIError';
  }
}

export class ExtractionError extends ExtensionError {
  constructor(message: string) {
    super(message, 'EXTRACTION_ERROR', true);
    this.name = 'ExtractionError';
  }
}

export class StorageError extends ExtensionError {
  constructor(message: string) {
    super(message, 'STORAGE_ERROR', true);
    this.name = 'StorageError';
  }
}

export function handleError(error: unknown, context: string): void {
  if (error instanceof ExtensionError) {
    logger.error('ErrorHandler', `${context}: ${error.message}`, {
      code: error.code,
      recoverable: error.recoverable,
    });
  } else if (error instanceof Error) {
    logger.error('ErrorHandler', `${context}: ${error.message}`, {
      stack: error.stack,
    });
  } else {
    logger.error('ErrorHandler', `${context}: Unknown error`, { error });
  }
}

export function isRecoverable(error: unknown): boolean {
  return error instanceof ExtensionError && error.recoverable;
}

export function getUserFriendlyMessage(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error);
  if (error instanceof NetworkError) {
    return 'Network connection issue. Please check your internet connection.';
  }
  if (error instanceof AIError) {
    if (msg.includes('status 403') && msg.includes('Ollama')) {
      return 'Ollama blocked the request. Restart Ollama with: set OLLAMA_ORIGINS=* && ollama serve';
    }
    return `AI service error: ${error.message}`;
  }
  if (error instanceof ExtractionError) {
    return `Failed to extract content: ${error.message}`;
  }
  if (error instanceof StorageError) {
    return `Storage error: ${error.message}`;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return 'An unexpected error occurred. Please try again.';
}
