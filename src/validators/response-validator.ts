import { ValidationResult, ValidationConfig, ValidationContext } from '../types';
import { OpenAPIValidator } from './openapi-validator';
import { CustomRuleValidator } from './custom-rule-validator';

export class ResponseValidator {
  private openApiValidator: OpenAPIValidator;
  private customRuleValidator: CustomRuleValidator;
  private config: ValidationConfig;

  constructor(config: ValidationConfig = {}) {
    this.config = config;
    this.openApiValidator = new OpenAPIValidator();
    this.customRuleValidator = new CustomRuleValidator(config.customRules || []);
  }

  async validate(response: any, context: ValidationContext): Promise<ValidationResult> {
    const results: ValidationResult[] = [];

    // OpenAPI validation
    if (this.config.specPath && context.spec) {
      const openApiResult = await this.openApiValidator.validate(response, context);
      results.push(openApiResult);
    }

    // Custom rules validation
    const customResult = await this.customRuleValidator.validate(response, context);
    results.push(customResult);

    // Merge results
    return this.mergeResults(results, context);
  }

  private mergeResults(results: ValidationResult[], context: ValidationContext): ValidationResult {
    const allErrors = results.flatMap(r => r.errors);
    const allWarnings = results.flatMap(r => r.warnings);
    
    return {
      isValid: allErrors.length === 0,
      errors: allErrors,
      warnings: this.config.ignoreWarnings ? [] : allWarnings,
      endpoint: context.endpoint,
      statusCode: context.statusCode
    };
  }
}