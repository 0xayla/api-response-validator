import { HttpClient } from '../http/client';
import { ResponseValidator } from '../validators/response-validator';
import { BatchConfig, BatchEndpoint, BatchResult, BatchSummary } from './types';
import { ValidationConfig } from '../types/validation';

export class BatchRunner {
  private httpClient: HttpClient;
  private validator: ResponseValidator;

  constructor(validationConfig: ValidationConfig) {
    this.httpClient = new HttpClient();
    this.validator = new ResponseValidator(validationConfig);
  }

  async runBatch(config: BatchConfig): Promise<BatchSummary> {
    const startTime = Date.now();
    const concurrency = config.concurrency || 5;
    const results: BatchResult[] = [];

    // Process endpoints in chunks to control concurrency
    for (let i = 0; i < config.endpoints.length; i += concurrency) {
      const chunk = config.endpoints.slice(i, i + concurrency);
      const chunkResults = await Promise.all(
        chunk.map(endpoint => this.validateEndpoint(endpoint, config))
      );
      results.push(...chunkResults);
    }

    const totalDuration = Date.now() - startTime;
    const passed = results.filter(r => r.result.isValid && !r.error).length;
    const failed = results.filter(r => !r.result.isValid && !r.error).length;
    const errors = results.filter(r => r.error).length;

    return {
      total: results.length,
      passed,
      failed,
      errors,
      totalDuration,
      results
    };
  }

  private async validateEndpoint(endpoint: BatchEndpoint, config: BatchConfig): Promise<BatchResult> {
    const startTime = Date.now();
    
    try {
      const url = this.buildUrl(endpoint.url, config.baseUrl);
      const headers = {
        ...config.commonHeaders,
        ...endpoint.headers
      };

      const requestConfig = {
        method: endpoint.method.toUpperCase(),
        headers,
        body: endpoint.body,
        timeout: config.timeout
      };

      const response = await this.httpClient.request(url, requestConfig);
      
      // Validate expected status if specified
      if (endpoint.expectedStatus && response.status !== endpoint.expectedStatus) {
        throw new Error(`Expected status ${endpoint.expectedStatus}, got ${response.status}`);
      }

      const result = await this.validator.validate(response, {
        operationId: endpoint.name,
        path: this.extractPath(url),
        method: endpoint.method.toLowerCase()
      });

      return {
        endpoint,
        result,
        duration: Date.now() - startTime
      };
    } catch (error) {
      return {
        endpoint,
        result: {
          isValid: false,
          errors: [],
          warnings: []
        },
        duration: Date.now() - startTime,
        error: error as Error
      };
    }
  }

  private buildUrl(url: string, baseUrl?: string): string {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      return url;
    }
    
    if (!baseUrl) {
      throw new Error('Base URL is required for relative URLs');
    }

    return `${baseUrl.replace(/\/$/, '')}/${url.replace(/^\//, '')}`;
  }

  private extractPath(url: string): string {
    try {
      const urlObj = new URL(url);
      return urlObj.pathname;
    } catch {
      return url;
    }
  }
}