export interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
  warnings: ValidationWarning[];
  metadata: ValidationMetadata;
}

export interface ValidationError {
  code: string;
  message: string;
  path?: string;
  severity: 'error' | 'critical';
  context?: Record<string, unknown>;
  suggestion?: string;
}

export interface ValidationWarning {
  code: string;
  message: string;
  path?: string;
  context?: Record<string, unknown>;
  suggestion?: string;
}

export interface ValidationMetadata {
  endpoint: string;
  method: string;
  statusCode: number;
  responseTime: number;
  timestamp: string;
  validatedAt: Date;
  specVersion?: string;
  rulesApplied: string[];
}

export interface ValidationRule {
  id: string;
  name: string;
  description: string;
  severity: 'error' | 'warning' | 'info';
  enabled: boolean;
  condition: (response: unknown, context: ValidationContext) => boolean;
  message: (context: ValidationContext) => string;
}

export interface ValidationContext {
  endpoint: string;
  method: string;
  statusCode: number;
  response: unknown;
  headers: Record<string, string>;
  spec?: unknown;
  customRules?: ValidationRule[];
}

export interface ValidationOptions {
  strictMode: boolean;
  allowAdditionalProperties: boolean;
  validateExamples: boolean;
  ignoreWarnings: boolean;
  customRules: ValidationRule[];
  timeout: number;
}

export type ValidationSeverity = 'error' | 'warning' | 'info' | 'critical';

export interface ValidationStats {
  totalValidations: number;
  passed: number;
  failed: number;
  warnings: number;
  duration: number;
  averageResponseTime: number;
}