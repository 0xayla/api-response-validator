import { Response } from '../http/types';
import { ValidationRule, ValidationResult, ValidationError } from '../types/validation';
import { OpenAPISpec } from '../parsers/openapi-parser';

export class ResponseValidator {
  private spec: OpenAPISpec;
  private customRules: ValidationRule[];

  constructor(spec: OpenAPISpec, customRules: ValidationRule[] = []) {
    this.spec = spec;
    this.customRules = customRules;
  }

  async validate(response: Response, endpoint: string, method: string): Promise<ValidationResult> {
    const errors: ValidationError[] = [];
    
    try {
      // Validate against OpenAPI spec
      const specErrors = await this.validateAgainstSpec(response, endpoint, method);
      errors.push(...specErrors);

      // Validate against custom rules
      const customErrors = await this.validateCustomRules(response, endpoint, method);
      errors.push(...customErrors);

      return {
        isValid: errors.length === 0,
        errors,
        endpoint,
        method,
        statusCode: response.status,
        timestamp: new Date().toISOString()
      };
    } catch (error) {
      errors.push({
        type: 'validation_error',
        message: `Validation failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        path: endpoint,
        expected: 'valid response',
        actual: 'validation exception'
      });

      return {
        isValid: false,
        errors,
        endpoint,
        method,
        statusCode: response.status,
        timestamp: new Date().toISOString()
      };
    }
  }

  private async validateAgainstSpec(
    response: Response, 
    endpoint: string, 
    method: string
  ): Promise<ValidationError[]> {
    const errors: ValidationError[] = [];
    const pathItem = this.spec.paths[endpoint];
    
    if (!pathItem) {
      errors.push({
        type: 'path_not_found',
        message: `Path '${endpoint}' not found in OpenAPI specification`,
        path: endpoint,
        expected: 'valid path',
        actual: endpoint
      });
      return errors;
    }

    const operation = pathItem[method.toLowerCase()];
    if (!operation) {
      errors.push({
        type: 'method_not_allowed',
        message: `Method '${method}' not allowed for path '${endpoint}'`,
        path: endpoint,
        expected: Object.keys(pathItem).join(', '),
        actual: method
      });
      return errors;
    }

    const responseSpec = operation.responses[response.status.toString()] || 
                        operation.responses.default;
    
    if (!responseSpec) {
      errors.push({
        type: 'status_code_invalid',
        message: `Status code ${response.status} not defined in specification`,
        path: endpoint,
        expected: Object.keys(operation.responses).join(', '),
        actual: response.status.toString()
      });
      return errors;
    }

    // Validate response headers
    if (responseSpec.headers) {
      const headerErrors = this.validateHeaders(response.headers, responseSpec.headers, endpoint);
      errors.push(...headerErrors);
    }

    // Validate response body
    if (responseSpec.content) {
      const contentType = response.headers['content-type'] || response.headers['Content-Type'] || '';
      const mediaTypeKey = this.findMatchingMediaType(contentType, Object.keys(responseSpec.content));
      
      if (!mediaTypeKey) {
        errors.push({
          type: 'content_type_invalid',
          message: `Content-Type '${contentType}' not supported`,
          path: endpoint,
          expected: Object.keys(responseSpec.content).join(', '),
          actual: contentType
        });
      } else {
        const mediaType = responseSpec.content[mediaTypeKey];
        if (mediaType.schema) {
          const bodyErrors = this.validateResponseBody(response.body, mediaType.schema, endpoint);
          errors.push(...bodyErrors);
        }
      }
    }

    return errors;
  }

  private findMatchingMediaType(contentType: string, supportedTypes: string[]): string | null {
    // Handle cases where content-type might be undefined or empty
    if (!contentType) {
      return supportedTypes.includes('*/*') ? '*/*' : null;
    }

    // Extract base media type (ignore charset, boundary, etc.)
    const baseType = contentType.split(';')[0].trim().toLowerCase();
    
    // Exact match
    if (supportedTypes.includes(baseType)) {
      return baseType;
    }
    
    // Wildcard match
    const wildcardMatch = supportedTypes.find(type => {
      if (type.includes('*')) {
        const pattern = type.replace('*', '.*');
        return new RegExp(`^${pattern}$`).test(baseType);
      }
      return false;
    });
    
    return wildcardMatch || null;
  }

  private validateHeaders(
    actualHeaders: Record<string, string>,
    expectedHeaders: Record<string, any>,
    endpoint: string
  ): ValidationError[] {
    const errors: ValidationError[] = [];
    
    for (const [headerName, headerSpec] of Object.entries(expectedHeaders)) {
      const actualValue = actualHeaders[headerName] || actualHeaders[headerName.toLowerCase()];
      
      if (headerSpec.required && !actualValue) {
        errors.push({
          type: 'header_missing',
          message: `Required header '${headerName}' is missing`,
          path: `${endpoint}#headers.${headerName}`,
          expected: 'header present',
          actual: 'header missing'
        });
      }
      
      if (actualValue && headerSpec.schema) {
        const headerErrors = this.validateValue(actualValue, headerSpec.schema, `${endpoint}#headers.${headerName}`);
        errors.push(...headerErrors);
      }
    }
    
    return errors;
  }

  private validateResponseBody(body: any, schema: any, endpoint: string): ValidationError[] {
    return this.validateValue(body, schema, `${endpoint}#body`);
  }

  private validateValue(value: any, schema: any, path: string): ValidationError[] {
    const errors: ValidationError[] = [];
    
    // Handle null/undefined values
    if (value === null || value === undefined) {
      if (schema.nullable || schema.type === 'null') {
        return errors;
      }
      errors.push({
        type: 'value_null',
        message: `Value at '${path}' is null but schema doesn't allow null`,
        path,
        expected: schema.type || 'non-null value',
        actual: 'null'
      });
      return errors;
    }
    
    // Type validation with better error handling
    if (schema.type) {
      const actualType = Array.isArray(value) ? 'array' : typeof value;
      const expectedTypes = Array.isArray(schema.type) ? schema.type : [schema.type];
      
      if (!expectedTypes.includes(actualType)) {
        errors.push({
          type: 'type_mismatch',
          message: `Type mismatch at '${path}'`,
          path,
          expected: expectedTypes.join(' | '),
          actual: actualType
        });
        return errors; // Don't continue validation if type is wrong
      }
    }
    
    // Object validation
    if (schema.type === 'object' && typeof value === 'object' && !Array.isArray(value)) {
      if (schema.required) {
        for (const requiredProp of schema.required) {
          if (!(requiredProp in value)) {
            errors.push({
              type: 'property_missing',
              message: `Required property '${requiredProp}' is missing`,
              path: `${path}.${requiredProp}`,
              expected: 'property present',
              actual: 'property missing'
            });
          }
        }
      }
      
      if (schema.properties) {
        for (const [propName, propSchema] of Object.entries(schema.properties)) {
          if (propName in value) {
            const propErrors = this.validateValue(value[propName], propSchema, `${path}.${propName}`);
            errors.push(...propErrors);
          }
        }
      }
    }
    
    // Array validation
    if (schema.type === 'array' && Array.isArray(value)) {
      if (schema.items) {
        value.forEach((item, index) => {
          const itemErrors = this.validateValue(item, schema.items, `${path}[${index}]`);
          errors.push(...itemErrors);
        });
      }
      
      if (schema.minItems !== undefined && value.length < schema.minItems) {
        errors.push({
          type: 'array_too_short',
          message: `Array at '${path}' has ${value.length} items, minimum is ${schema.minItems}`,
          path,
          expected: `>= ${schema.minItems} items`,
          actual: `${value.length} items`
        });
      }
      
      if (schema.maxItems !== undefined && value.length > schema.maxItems) {
        errors.push({
          type: 'array_too_long',
          message: `Array at '${path}' has ${value.length} items, maximum is ${schema.maxItems}`,
          path,
          expected: `<= ${schema.maxItems} items`,
          actual: `${value.length} items`
        });
      }
    }
    
    return errors;
  }

  private async validateCustomRules(
    response: Response, 
    endpoint: string, 
    method: string
  ): Promise<ValidationError[]> {
    const errors: ValidationError[] = [];
    
    for (const rule of this.customRules) {
      try {
        const result = await rule.validate(response, endpoint, method);
        if (!result.isValid) {
          errors.push(...result.errors);
        }
      } catch (error) {
        errors.push({
          type: 'custom_rule_error',
          message: `Custom rule '${rule.name}' failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
          path: endpoint,
          expected: 'rule to execute successfully',
          actual: 'rule execution failed'
        });
      }
    }
    
    return errors;
  }
}