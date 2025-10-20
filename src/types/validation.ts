export interface ValidationOptions {
  strict?: boolean;
  allowAdditionalProperties?: boolean;
  validateResponseTime?: boolean;
  maxResponseTime?: number;
  customRules?: string[];
}

export interface ValidationRule {
  name: string;
  description: string;
  validate: (response: any, expected: any) => ValidationResult;
}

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
  expected?: any;
  actual?: any;
}

export interface ValidationWarning {
  code: string;
  message: string;
  path?: string;
  suggestion?: string;
}

export interface ValidationMetadata {
  responseTime?: number;
  statusCode: number;
  contentType?: string;
  validationDuration: number;
  rulesApplied: string[];
}

export interface EndpointValidationResult extends ValidationResult {
  endpoint: string;
  method: string;
  timestamp: string;
}

export interface BatchValidationResult {
  totalEndpoints: number;
  validEndpoints: number;
  invalidEndpoints: number;
  results: EndpointValidationResult[];
  summary: ValidationSummary;
}

export interface ValidationSummary {
  totalErrors: number;
  totalWarnings: number;
  averageResponseTime?: number;
  slowestEndpoint?: string;
  mostCommonErrors: Array<{ code: string; count: number }>;
}