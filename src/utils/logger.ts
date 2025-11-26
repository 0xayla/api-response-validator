export enum LogLevel {
  ERROR = 0,
  WARN = 1,
  INFO = 2,
  DEBUG = 3
}

export class Logger {
  constructor(private level: LogLevel = LogLevel.INFO) {}

  error(message: string, ...args: any[]): void {
    if (this.level >= LogLevel.ERROR) {
      console.error(`❌ ${message}`, ...args);
    }
  }

  warn(message: string, ...args: any[]): void {
    if (this.level >= LogLevel.WARN) {
      console.warn(`⚠️  ${message}`, ...args);
    }
  }

  info(message: string, ...args: any[]): void {
    if (this.level >= LogLevel.INFO) {
      console.log(`ℹ️  ${message}`, ...args);
    }
  }

  debug(message: string, ...args: any[]): void {
    if (this.level >= LogLevel.DEBUG) {
      console.log(`🔍 ${message}`, ...args);
    }
  }

  success(message: string, ...args: any[]): void {
    console.log(`✅ ${message}`, ...args);
  }

  setLevel(level: LogLevel): void {
    this.level = level;
  }
}

export const logger = new Logger();