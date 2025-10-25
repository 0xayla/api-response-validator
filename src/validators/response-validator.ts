import { ValidationResult, ValidationError, ValidationWarning, ValidationContext, ValidationOptions, ValidationMetadata } from '../types/validation.ts';
import { OpenAPISpec } from '../types/index.ts';

export class ResponseValidator {
  private spec?: OpenAPISpec;
  private options: ValidationOptions;

  constructor(spec?: OpenAPISpec, options: Partial<ValidationOptions> = {}) {
    this.spec = spec;
    this.options = {
      strictMode: false,
      allowAdditionalProperties: true,
      validateExamples: false,
      ignoreWarnings: false,
      customRules: [],
      timeout: 30000,
      ...options
    };
  }

  async validate(context: ValidationContext): Promise<ValidationResult> {
    const startTime = Date.now();
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];
    const rulesApplied: string[] = [];

    try {
      // Validate against OpenAPI spec if available
      if (this.spec) {
        const specErrors = await this.validateAgainstSpec(context);
        errors.push(...specErrors.errors);
        warnings.push(...specErrors.warnings);
        rulesApplied.push('openapi-spec');
      }

      // Apply custom validation rules
      if (this.options.customRules.length > 0) {
        const customErrors = this.validateWithCustomRules(context);
        errors.push(...customErrors.errors);
        warnings.push(...customErrors.warnings);
        rulesApplied.push(...this.options.customRules.map(rule => rule.id));
      }

      // Basic response structure validation
      const structureErrors = this.validateResponseStructure(context);
      errors.push(...structureErrors.errors);
      warnings.push(...structureErrors.warnings);
      rulesApplied.push('response-structure');

      const metadata: ValidationMetadata = {
        endpoint: context.endpoint,
        method: context.method,
        statusCode: context.statusCode,
        responseTime: Date.now() - startTime,
        timestamp: new Date().toISOString(),
        validatedAt: new Date(),
        specVersion: this.spec?.openapi,
        rulesApplied
      };

      return {
        valid: errors.length === 0,
        errors,
        warnings: this.options.ignoreWarnings ? [] : warnings,
        metadata
      };
    } catch (error) {
      const validationError: ValidationError = {
        code: 'VALIDATION_ERROR',
        message: `Validation failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        severity: 'critical',
        context: { error: String(error) }
      };

      return {
        valid: false,
        errors: [validationError],
        warnings: [],
        metadata: {
          endpoint: context.endpoint,
          method: context.method,
          statusCode: context.statusCode,
          responseTime: Date.now() - startTime,
          timestamp: new Date().toISOString(),
          validatedAt: new Date(),
          rulesApplied: ['error-handler']
        }
      };
    }
  }

  private async validateAgainstSpec(context: ValidationContext): Promise<{ errors: ValidationError[], warnings: ValidationWarning[] }> {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];

    // Placeholder for OpenAPI validation logic
    // This would integrate with a library like ajv-openapi or similar
    
    return { errors, warnings };
  }

  private validateWithCustomRules(context: ValidationContext): { errors: ValidationError[], warnings: ValidationWarning[] } {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];

    for (const rule of this.options.customRules) {
      if (!rule.enabled) continue;

      try {
        const ruleResult = rule.condition(context.response, context);
        
        if (!ruleResult) {
          const issue = {
            code: rule.id,
            message: rule.message(context),
            path: context.endpoint,
            context: { rule: rule.name }
          };

          if (rule.severity === 'error' || rule.severity === 'critical') {
            errors.push({ ...issue, severity: rule.severity as 'error' | 'critical' });
          } else {
            warnings.push(issue);
          }
        }
      } catch (error) {
        errors.push({
          code: 'RULE_EXECUTION_ERROR',
          message: `Failed to execute rule '${rule.name}': ${error instanceof Error ? error.message : 'Unknown error'}`,
          severity: 'error',
          context: { rule: rule.name, error: String(error) }
        });
      }
    }

    return { errors, warnings };
  }

  private validateResponseStructure(context: ValidationContext): { errors: ValidationError[], warnings: ValidationWarning[] } {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];

    // Basic response validation
    if (context.response === null || context.response === undefined) {
      errors.push({
        code: 'EMPTY_RESPONSE',
        message: 'Response body is empty or undefined',
        severity: 'error',
        suggestion: 'Ensure the API returns a valid response body'
      });
    }

    // Status code validation
    if (context.statusCode < 100 || context.statusCode >= 600) {
      errors.push({
        code: 'INVALID_STATUS_CODE',
        message: `Invalid HTTP status code: ${context.statusCode}`,
        severity: 'error'
      });
    }

    return { errors, warnings };
  }

  setOptions(options: Partial<ValidationOptions>): void {
    this.options = { ...this.options, ...options };
  }

  setSpec(spec: OpenAPISpec): void {
    this.spec = spec;
  }
}