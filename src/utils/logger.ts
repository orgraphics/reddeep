type LogLevel = 'debug' | 'info' | 'warn' | 'error';

interface LogEntry {
  timestamp: string;
  level: LogLevel;
  module: string;
  message: string;
  data?: unknown;
}

class Logger {
  private entries: LogEntry[] = [];
  private maxEntries = 1000;
  private enabled = false;

  enable(): void {
    this.enabled = true;
  }

  disable(): void {
    this.enabled = false;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  private log(level: LogLevel, module: string, message: string, data?: unknown): void {
    if (!this.enabled && level !== 'error') return;

    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      module,
      message,
      data,
    };

    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries.shift();
    }

    const prefix = `[${entry.timestamp}] [${level.toUpperCase()}] [${module}]`;
    switch (level) {
      case 'debug': console.debug(prefix, message, data ?? ''); break;
      case 'info': console.info(prefix, message, data ?? ''); break;
      case 'warn': console.warn(prefix, message, data ?? ''); break;
      case 'error': console.error(prefix, message, data ?? ''); break;
    }
  }

  debug(module: string, message: string, data?: unknown): void {
    this.log('debug', module, message, data);
  }

  info(module: string, message: string, data?: unknown): void {
    this.log('info', module, message, data);
  }

  warn(module: string, message: string, data?: unknown): void {
    this.log('warn', module, message, data);
  }

  error(module: string, message: string, data?: unknown): void {
    this.log('error', module, message, data);
  }

  getEntries(): LogEntry[] {
    return [...this.entries];
  }

  export(): string {
    return this.entries
      .map(e => `[${e.timestamp}] [${e.level.toUpperCase()}] [${e.module}] ${e.message}`)
      .join('\n');
  }

  clear(): void {
    this.entries = [];
  }
}

export const logger = new Logger();
