import { readFileSync } from 'fs';
import { parse as yamlParse } from 'yaml';
import { OpenAPISpec, ParsedEndpoint } from '../types/index.js';

export class OpenAPIParser {
  private spec: OpenAPISpec | null = null;

  async loadSpec(filePath: string): Promise<void> {
    try {
      const content = readFileSync(filePath, 'utf8');
      
      if (filePath.endsWith('.json')) {
        this.spec = JSON.parse(content);
      } else if (filePath.endsWith('.yaml') || filePath.endsWith('.yml')) {
        this.spec = yamlParse(content);
      } else {
        throw new Error('Unsupported file format. Use .json, .yaml, or .yml');
      }

      this.validateSpec();
    } catch (error) {
      throw new Error(`Failed to load OpenAPI spec: ${error.message}`);
    }
  }

  getEndpoints(): ParsedEndpoint[] {
    if (!this.spec || !this.spec.paths) {
      return [];
    }

    const endpoints: ParsedEndpoint[] = [];
    const baseUrl = this.getBaseUrl();

    Object.entries(this.spec.paths).forEach(([path, pathItem]) => {
      if (!pathItem) return;

      Object.entries(pathItem).forEach(([method, operation]) => {
        if (this.isHttpMethod(method) && operation) {
          endpoints.push({
            path,
            method: method.toUpperCase() as any,
            operation,
            baseUrl,
            fullUrl: `${baseUrl}${path}`
          });
        }
      });
    });

    return endpoints;
  }

  getResponseSchema(endpoint: ParsedEndpoint, statusCode: string): any {
    const responses = endpoint.operation.responses;
    if (!responses) return null;

    const response = responses[statusCode] || responses['default'];
    if (!response) return null;

    return response.content?.['application/json']?.schema || null;
  }

  private validateSpec(): void {
    if (!this.spec) {
      throw new Error('No spec loaded');
    }

    if (!this.spec.openapi && !this.spec.swagger) {
      throw new Error('Invalid OpenAPI specification: missing version field');
    }

    if (!this.spec.info) {
      throw new Error('Invalid OpenAPI specification: missing info section');
    }
  }

  private getBaseUrl(): string {
    if (!this.spec) return '';

    if (this.spec.servers && this.spec.servers.length > 0) {
      return this.spec.servers[0].url;
    }

    // Fallback for Swagger 2.0
    if (this.spec.host) {
      const scheme = this.spec.schemes?.[0] || 'https';
      const basePath = this.spec.basePath || '';
      return `${scheme}://${this.spec.host}${basePath}`;
    }

    return '';
  }

  private isHttpMethod(method: string): boolean {
    return ['get', 'post', 'put', 'patch', 'delete', 'options', 'head', 'trace'].includes(method.toLowerCase());
  }
}
