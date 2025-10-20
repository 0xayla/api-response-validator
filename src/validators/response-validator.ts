import { OpenAPIV3 } from 'openapi-types';
import { ValidationOptions, ValidationResult, ValidationError, ValidationWarning, ValidationMetadata } from '../types/validation.js';

export class ResponseValidator {
  private options: ValidationOptions;

  constructor(options: ValidationOptions = {}) {
    this.options = {
      strict: true,
      allowAdditionalProperties: false,
      validateResponseTime: true,
      maxResponseTime: 5000,
      ...options
    };
  }

  async validateResponse(
    response: any,
    schema: OpenAPIV3.ResponseObject,
    metadata: Partial<ValidationMetadata> = {}
  ): Promise<ValidationResult> {
    const startTime = Date.now();
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];
    const rulesApplied: string[] = [];

    try {
      // Validate status code
      if (metadata.statusCode) {
        this.validateStatusCode(metadata.statusCode, errors);
        rulesApplied.push('status-code');
      }

      // Validate response time
      if (this.options.validateResponseTime && metadata.responseTime) {
        this.validateResponseTime(metadata.responseTime, warnings);
        rulesApplied.push('response-time');
      }

      // Validate content type
      if (metadata.contentType && schema.content) {
        this.validateContentType(metadata.contentType, schema.content, errors);
        rulesApplied.push('content-type');
      }

      // Validate response body against schema
      if (schema.content && response) {
        await this.validateResponseBody(response, schema.content, errors, warnings);
        rulesApplied.push('response-body');
      }

      const validationDuration = Date.now() - startTime;

      return {
        valid: errors.length === 0,
        errors,
        warnings,
        metadata: {
          ...metadata,
          validationDuration,
          rulesApplied,
          statusCode: metadata.statusCode || 0
        } as ValidationMetadata
      };
    } catch (error) {
      errors.push({
        code: 'VALIDATION_ERROR',
        message: `Validation failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        severity: 'critical'
      });

      return {
        valid: false,
        errors,
        warnings,
        metadata: {
          ...metadata,
          validationDuration: Date.now() - startTime,
          rulesApplied,
          statusCode: metadata.statusCode || 0
        } as ValidationMetadata
      };
    }
  }

  private validateStatusCode(statusCode: number, errors: ValidationError[]): void {
    if (statusCode < 100 || statusCode > 599) {
      errors.push({
        code: 'INVALID_STATUS_CODE',
        message: `Invalid HTTP status code: ${statusCode}`,
        severity: 'error',
        actual: statusCode
      });
    }
  }

  private validateResponseTime(responseTime: number, warnings: ValidationWarning[]): void {
    if (this.options.maxResponseTime && responseTime > this.options.maxResponseTime) {
      warnings.push({
        code: 'SLOW_RESPONSE',
        message: `Response time ${responseTime}ms exceeds threshold ${this.options.maxResponseTime}ms`,
        suggestion: 'Consider optimizing the endpoint performance'
      });
    }
  }

  private validateContentType(
    contentType: string,
    contentSchema: { [media: string]: OpenAPIV3.MediaTypeObject },
    errors: ValidationError[]
  ): void {
    const supportedTypes = Object.keys(contentSchema);
    const actualType = contentType.split(';')[0].trim();
    
    if (!supportedTypes.includes(actualType) && !supportedTypes.includes('*/*')) {
      errors.push({
        code: 'UNSUPPORTED_CONTENT_TYPE',
        message: `Unsupported content type: ${actualType}`,
        severity: 'error',
        expected: supportedTypes,
        actual: actualType
      });
    }
  }

  private async validateResponseBody(
    responseBody: any,
    contentSchema: { [media: string]: OpenAPIV3.MediaTypeObject },
    errors: ValidationError[],
    warnings: ValidationWarning[]
  ): Promise<void> {
    // Get the first available schema (simplified for now)
    const mediaType = Object.values(contentSchema)[0];
    if (!mediaType?.schema) {
      warnings.push({
        code: 'NO_SCHEMA',
        message: 'No schema defined for response validation',
        suggestion: 'Add a schema to the OpenAPI specification for better validation'
      });
      return;
    }

    // Basic schema validation (would integrate with a proper JSON schema validator)
    await this.validateAgainstSchema(responseBody, mediaType.schema, errors, warnings);
  }

  private async validateAgainstSchema(
    data: any,
    schema: OpenAPIV3.SchemaObject | OpenAPIV3.ReferenceObject,
    errors: ValidationError[],
    warnings: ValidationWarning[],
    path: string = ''
  ): Promise<void> {
    // Simplified schema validation - in a real implementation,
    // this would use a proper JSON schema validator like Ajv
    if ('$ref' in schema) {
      // Handle reference objects
      warnings.push({
        code: 'REFERENCE_NOT_RESOLVED',
        message: `Schema reference not resolved: ${schema.$ref}`,
        path,
        suggestion: 'Ensure all schema references are properly resolved'
      });
      return;
    }

    if (schema.type === 'object' && typeof data === 'object' && data !== null) {
      if (schema.required) {
        for (const required of schema.required) {
          if (!(required in data)) {
            errors.push({
              code: 'MISSING_REQUIRED_PROPERTY',
              message: `Missing required property: ${required}`,
              severity: 'error',
              path: path ? `${path}.${required}` : required
            });
          }
        }
      }

      if (!this.options.allowAdditionalProperties && schema.additionalProperties === false) {
        const allowedProps = Object.keys(schema.properties || {});
        const actualProps = Object.keys(data);
        const additionalProps = actualProps.filter(prop => !allowedProps.includes(prop));
        
        if (additionalProps.length > 0) {
          errors.push({
            code: 'ADDITIONAL_PROPERTIES',
            message: `Additional properties not allowed: ${additionalProps.join(', ')}`,
            severity: 'error',
            path,
            actual: additionalProps
          });
        }
      }
    }
  }

  updateOptions(options: Partial<ValidationOptions>): void {
    this.options = { ...this.options, ...options };
  }
}