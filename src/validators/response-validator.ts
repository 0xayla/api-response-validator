import { OpenAPIV3 } from 'openapi-types';
import { ValidationResult, ValidationRule, ResponseData } from '../types/validation';
import { ValidationError } from '../utils/errors';
import { Logger } from '../utils/logger';

export class ResponseValidator {
  private logger: Logger;

  constructor(logger: Logger) {
    this.logger = logger;
  }

  async validateResponse(
    response: ResponseData,
    spec: OpenAPIV3.Document,
    endpoint: string,
    method: string,
    customRules?: ValidationRule[]
  ): Promise<ValidationResult> {
    const result: ValidationResult = {
      valid: true,
      errors: [],
      warnings: []
    };

    try {
      // Validate against OpenAPI spec
      await this.validateAgainstSpec(response, spec, endpoint, method, result);
      
      // Apply custom validation rules
      if (customRules) {
        await this.applyCustomRules(response, customRules, result);
      }

      result.valid = result.errors.length === 0;
      
    } catch (error) {
      this.logger.error('Validation failed', error);
      result.valid = false;
      result.errors.push({
        message: `Validation error: ${error instanceof Error ? error.message : 'Unknown error'}`,
        path: '',
        code: 'VALIDATION_ERROR'
      });
    }

    return result;
  }

  private async validateAgainstSpec(
    response: ResponseData,
    spec: OpenAPIV3.Document,
    endpoint: string,
    method: string,
    result: ValidationResult
  ): Promise<void> {
    const normalizedPath = this.normalizePath(endpoint, spec);
    const pathItem = spec.paths?.[normalizedPath];
    
    if (!pathItem) {
      result.errors.push({
        message: `Path not found in OpenAPI spec: ${endpoint}`,
        path: endpoint,
        code: 'PATH_NOT_FOUND'
      });
      return;
    }

    const operation = pathItem[method.toLowerCase() as keyof OpenAPIV3.PathItemObject] as OpenAPIV3.OperationObject;
    if (!operation) {
      result.errors.push({
        message: `Method ${method} not allowed for path ${endpoint}`,
        path: endpoint,
        code: 'METHOD_NOT_ALLOWED'
      });
      return;
    }

    const responseSpec = operation.responses?.[response.status.toString()] || 
                        operation.responses?.['default'];
    
    if (!responseSpec) {
      result.warnings.push({
        message: `Response status ${response.status} not defined in spec`,
        path: endpoint,
        code: 'UNDEFINED_STATUS'
      });
      return;
    }

    // Validate response schema if present
    if ('content' in responseSpec && responseSpec.content) {
      const contentType = this.getResponseContentType(response.headers);
      const mediaType = responseSpec.content[contentType];
      
      if (mediaType?.schema) {
        this.validateSchema(response.data, mediaType.schema, result, 'response');
      }
    }
  }

  private normalizePath(endpoint: string, spec: OpenAPIV3.Document): string {
    // Handle path parameters by finding the best match
    const paths = Object.keys(spec.paths || {});
    
    // First try exact match
    if (paths.includes(endpoint)) {
      return endpoint;
    }

    // Try to match parameterized paths
    const endpointSegments = endpoint.split('/').filter(Boolean);
    
    for (const specPath of paths) {
      const specSegments = specPath.split('/').filter(Boolean);
      
      if (specSegments.length !== endpointSegments.length) {
        continue;
      }

      let matches = true;
      for (let i = 0; i < specSegments.length; i++) {
        const specSegment = specSegments[i];
        const endpointSegment = endpointSegments[i];
        
        // Skip parameter segments (enclosed in braces)
        if (specSegment.startsWith('{') && specSegment.endsWith('}')) {
          continue;
        }
        
        if (specSegment !== endpointSegment) {
          matches = false;
          break;
        }
      }
      
      if (matches) {
        return specPath;
      }
    }

    return endpoint; // Return original if no match found
  }

  private getResponseContentType(headers: Record<string, string>): string {
    const contentType = headers['content-type'] || headers['Content-Type'] || 'application/json';
    return contentType.split(';')[0].trim(); // Remove charset if present
  }

  private validateSchema(
    data: any,
    schema: OpenAPIV3.SchemaObject | OpenAPIV3.ReferenceObject,
    result: ValidationResult,
    path: string
  ): void {
    if ('$ref' in schema) {
      // Handle reference objects - simplified for now
      result.warnings.push({
        message: `Reference schema validation not fully implemented: ${schema.$ref}`,
        path,
        code: 'REF_VALIDATION_LIMITED'
      });
      return;
    }

    const schemaObj = schema as OpenAPIV3.SchemaObject;
    
    // Basic type validation
    if (schemaObj.type) {
      const actualType = this.getJsonType(data);
      if (schemaObj.type !== actualType && !(schemaObj.type === 'integer' && actualType === 'number')) {
        result.errors.push({
          message: `Type mismatch: expected ${schemaObj.type}, got ${actualType}`,
          path,
          code: 'TYPE_MISMATCH'
        });
      }
    }

    // Validate required properties for objects
    if (schemaObj.type === 'object' && schemaObj.required && typeof data === 'object' && data !== null) {
      for (const requiredProp of schemaObj.required) {
        if (!(requiredProp in data)) {
          result.errors.push({
            message: `Missing required property: ${requiredProp}`,
            path: `${path}.${requiredProp}`,
            code: 'MISSING_REQUIRED_PROPERTY'
          });
        }
      }
    }

    // Validate array items
    if (schemaObj.type === 'array' && Array.isArray(data) && schemaObj.items) {
      data.forEach((item, index) => {
        this.validateSchema(item, schemaObj.items!, result, `${path}[${index}]`);
      });
    }
  }

  private getJsonType(value: any): string {
    if (value === null) return 'null';
    if (Array.isArray(value)) return 'array';
    if (typeof value === 'object') return 'object';
    if (typeof value === 'number') {
      return Number.isInteger(value) ? 'integer' : 'number';
    }
    return typeof value;
  }

  private async applyCustomRules(
    response: ResponseData,
    rules: ValidationRule[],
    result: ValidationResult
  ): Promise<void> {
    for (const rule of rules) {
      try {
        if (typeof rule.validate === 'function') {
          const ruleResult = await rule.validate(response);
          if (!ruleResult.valid) {
            result.errors.push({
              message: ruleResult.message || `Custom rule failed: ${rule.name}`,
              path: rule.path || '',
              code: 'CUSTOM_RULE_FAILED'
            });
          }
        }
      } catch (error) {
        result.errors.push({
          message: `Custom rule error: ${error instanceof Error ? error.message : 'Unknown error'}`,
          path: rule.path || '',
          code: 'CUSTOM_RULE_ERROR'
        });
      }
    }
  }
}