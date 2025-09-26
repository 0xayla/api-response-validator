export interface ValidationRule {
  name: string;
  description?: string;
  type: 'response' | 'header' | 'body' | 'status';
  condition: ValidationCondition;
  severity: 'error' | 'warning';
}

export interface ValidationCondition {
  operator: 'equals' | 'not_equals' | 'contains' | 'not_contains' | 'matches' | 'range' | 'exists' | 'not_exists';
  field?: string;
  value?: any;
  min?: number;
  max?: number;
  pattern?: string;
}

export interface ValidationResult {
  rule: string;
  passed: boolean;
  severity: 'error' | 'warning';
  message: string;
  field?: string;
  actualValue?: any;
  expectedValue?: any;
}

export interface CustomValidationConfig {
  rules: ValidationRule[];
  global?: {
    timeout?: number;
    retries?: number;
    headers?: Record<string, string>;
  };
}

export interface EndpointValidation {
  endpoint: string;
  method: string;
  rules: string[];
}