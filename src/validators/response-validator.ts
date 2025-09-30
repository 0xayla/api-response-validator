import { ValidationResult, ValidationRule, ApiResponse } from '../types/validation';
import { OpenAPISpec, SchemaObject } from '../types/index';

export class ResponseValidator {
  private spec: OpenAPISpec;
  private customRules: ValidationRule[];

  constructor(spec: OpenAPISpec, customRules: ValidationRule[] = []) {
    this.spec = spec;
    this.customRules = customRules;
  }

  async validate(response: ApiResponse, endpoint: string, method: string): Promise<ValidationResult> {
    const errors: string[] = [];
    const warnings: string[] = [];

    try {
      // Validate status code
      const statusValidation = this.validateStatusCode(response, endpoint, method);
      if (!statusValidation.isValid) {
        errors.push(...statusValidation.errors);
      }

      // Validate response schema
      const schemaValidation = await this.validateResponseSchema(response, endpoint, method);
      if (!schemaValidation.isValid) {
        errors.push(...schemaValidation.errors);
      }
      warnings.push(...schemaValidation.warnings);

      // Apply custom rules
      const customValidation = await this.applyCustomRules(response, endpoint, method);
      if (!customValidation.isValid) {
        errors.push(...customValidation.errors);
      }
      warnings.push(...customValidation.warnings);

      return {
        isValid: errors.length === 0,
        errors,
        warnings,
        endpoint,
        method,
        statusCode: response.status
      };
    } catch (error) {
      return {
        isValid: false,
        errors: [`Validation failed with error: ${error instanceof Error ? error.message : 'Unknown error'}`],
        warnings,
        endpoint,
        method,
        statusCode: response.status
      };
    }
  }

  private validateStatusCode(response: ApiResponse, endpoint: string, method: string): ValidationResult {
    const path = this.spec.paths?.[endpoint];
    const operation = path?.[method.toLowerCase() as keyof typeof path];
    
    if (!operation) {
      return {
        isValid: false,
        errors: [`No operation defined for ${method.toUpperCase()} ${endpoint} in OpenAPI spec`],
        warnings: [],
        endpoint,
        method,
        statusCode: response.status
      };
    }

    const responses = operation.responses;
    const statusStr = response.status.toString();
    
    if (!responses[statusStr] && !responses['default']) {
      return {
        isValid: false,
        errors: [`Status code ${response.status} not defined in OpenAPI spec for ${method.toUpperCase()} ${endpoint}`],
        warnings: [],
        endpoint,
        method,
        statusCode: response.status
      };
    }

    return {
      isValid: true,
      errors: [],
      warnings: [],
      endpoint,
      method,
      statusCode: response.status
    };
  }

  private async validateResponseSchema(response: ApiResponse, endpoint: string, method: string): Promise<ValidationResult> {
    const errors: string[] = [];
    const warnings: string[] = [];
    
    try {
      const path = this.spec.paths?.[endpoint];
      const operation = path?.[method.toLowerCase() as keyof typeof path];
      const statusStr = response.status.toString();
      const responseSpec = operation?.responses?.[statusStr] || operation?.responses?.['default'];

      if (!responseSpec) {
        return {
          isValid: true,
          errors: [],
          warnings: ['No response schema defined for validation'],
          endpoint,
          method,
          statusCode: response.status
        };
      }

      const content = responseSpec.content;
      if (!content) {
        // If no content is expected but we received data, warn about it
        if (response.data && Object.keys(response.data).length > 0) {
          warnings.push('Response contains data but no content schema is defined in spec');
        }
        return {
          isValid: true,
          errors: [],
          warnings,
          endpoint,
          method,
          statusCode: response.status
        };
      }

      const contentType = response.headers?.['content-type'] || 'application/json';
      const mediaType = this.findMediaType(content, contentType);
      
      if (!mediaType) {
        errors.push(`Content type '${contentType}' not supported by API spec`);
        return {
          isValid: false,
          errors,
          warnings,
          endpoint,
          method,
          statusCode: response.status
        };
      }

      const schema = mediaType.schema;
      if (schema) {
        const schemaErrors = this.validateAgainstSchema(response.data, schema);
        errors.push(...schemaErrors);
      }

      return {
        isValid: errors.length === 0,
        errors,
        warnings,
        endpoint,
        method,
        statusCode: response.status
      };
    } catch (error) {
      return {
        isValid: false,
        errors: [`Schema validation error: ${error instanceof Error ? error.message : 'Unknown error'}`],
        warnings,
        endpoint,
        method,
        statusCode: response.status
      };
    }
  }

  private findMediaType(content: any, contentType: string) {
    // Try exact match first
    if (content[contentType]) {
      return content[contentType];
    }
    
    // Try without charset
    const baseContentType = contentType.split(';')[0].trim();
    if (content[baseContentType]) {
      return content[baseContentType];
    }
    
    // Fallback to application/json if available
    if (content['application/json']) {
      return content['application/json'];
    }
    
    return null;
  }

  private validateAgainstSchema(data: any, schema: SchemaObject): string[] {
    const errors: string[] = [];
    
    if (!data && schema.required) {
      errors.push('Response body is required but not provided');
      return errors;
    }
    
    if (!data) {
      return errors;
    }

    // Basic type validation
    if (schema.type) {
      const actualType = this.getDataType(data);
      if (actualType !== schema.type) {
        errors.push(`Expected type '${schema.type}' but got '${actualType}'`);
      }
    }

    // Validate object properties
    if (schema.type === 'object' && schema.properties) {
      Object.entries(schema.properties).forEach(([prop, propSchema]) => {
        if (schema.required?.includes(prop) && !(prop in data)) {
          errors.push(`Required property '${prop}' is missing`);
        }
        
        if (prop in data) {
          const propErrors = this.validateAgainstSchema(data[prop], propSchema as SchemaObject);
          errors.push(...propErrors.map(err => `Property '${prop}': ${err}`));
        }
      });
    }

    // Validate array items
    if (schema.type === 'array' && Array.isArray(data) && schema.items) {
      data.forEach((item, index) => {
        const itemErrors = this.validateAgainstSchema(item, schema.items as SchemaObject);
        errors.push(...itemErrors.map(err => `Item [${index}]: ${err}`));
      });
    }

    return errors;
  }

  private getDataType(data: any): string {
    if (data === null) return 'null';
    if (Array.isArray(data)) return 'array';
    if (typeof data === 'object') return 'object';
    return typeof data;
  }

  private async applyCustomRules(response: ApiResponse, endpoint: string, method: string): Promise<ValidationResult> {
    const errors: string[] = [];
    const warnings: string[] = [];
    
    for (const rule of this.customRules) {
      try {
        const result = await rule.validate(response, { endpoint, method });
        if (!result.isValid) {
          if (rule.severity === 'error') {
            errors.push(`Custom rule '${rule.name}': ${result.message}`);
          } else {
            warnings.push(`Custom rule '${rule.name}': ${result.message}`);
          }
        }
      } catch (error) {
        errors.push(`Custom rule '${rule.name}' failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
      endpoint,
      method,
      statusCode: response.status
    };
  }
}