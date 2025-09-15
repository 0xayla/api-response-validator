export interface ValidationResult {
  isValid: boolean;
  errors: ValidationError[];
  warnings: ValidationWarning[];
  endpoint: string;
  statusCode: number;
}

export interface ValidationError {
  path: string;
  message: string;
  expectedType?: string;
  actualType?: string;
  code: string;
}

export interface ValidationWarning {
  path: string;
  message: string;
  code: string;
}

export interface OpenAPISpec {
  openapi: string;
  info: {
    title: string;
    version: string;
  };
  paths: Record<string, any>;
  components?: {
    schemas?: Record<string, any>;
  };
}

export interface CustomValidationRule {
  name: string;
  description: string;
  validate: (response: any, context: ValidationContext) => ValidationResult;
}

export interface ValidationContext {
  endpoint: string;
  method: string;
  statusCode: number;
  headers: Record<string, string>;
  spec?: OpenAPISpec;
}

export interface ValidationConfig {
  specPath?: string;
  customRules?: CustomValidationRule[];
  strictMode?: boolean;
  ignoreWarnings?: boolean;
}