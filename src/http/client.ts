import { HttpOptions, HttpResponse, HttpError, RetryConfig } from './types';

export class HttpClient {
  private defaultOptions: HttpOptions = {
    timeout: 5000,
    retries: 3,
    retryDelay: 1000,
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': 'api-response-validator/1.0.0'
    }
  };

  constructor(private options: HttpOptions = {}) {
    this.options = { ...this.defaultOptions, ...options };
  }

  async get<T = any>(url: string, options?: HttpOptions): Promise<HttpResponse<T>> {
    return this.request<T>('GET', url, undefined, options);
  }

  async post<T = any>(url: string, data?: any, options?: HttpOptions): Promise<HttpResponse<T>> {
    return this.request<T>('POST', url, data, options);
  }

  async put<T = any>(url: string, data?: any, options?: HttpOptions): Promise<HttpResponse<T>> {
    return this.request<T>('PUT', url, data, options);
  }

  async delete<T = any>(url: string, options?: HttpOptions): Promise<HttpResponse<T>> {
    return this.request<T>('DELETE', url, undefined, options);
  }

  private async request<T>(
    method: string,
    url: string,
    data?: any,
    options?: HttpOptions
  ): Promise<HttpResponse<T>> {
    const requestOptions = { ...this.options, ...options };
    const retryConfig: RetryConfig = {
      attempts: requestOptions.retries || 0,
      delay: requestOptions.retryDelay || 1000,
      backoff: true
    };

    return this.executeWithRetry(method, url, data, requestOptions, retryConfig);
  }

  private async executeWithRetry<T>(
    method: string,
    url: string,
    data: any,
    options: HttpOptions,
    retryConfig: RetryConfig
  ): Promise<HttpResponse<T>> {
    let lastError: Error;
    
    for (let attempt = 0; attempt <= retryConfig.attempts; attempt++) {
      try {
        return await this.executeRequest<T>(method, url, data, options);
      } catch (error) {
        lastError = error as Error;
        
        if (attempt === retryConfig.attempts) {
          throw lastError;
        }

        if (error instanceof HttpError && error.status < 500) {
          throw error;
        }

        const delay = retryConfig.backoff 
          ? retryConfig.delay * Math.pow(2, attempt)
          : retryConfig.delay;
        
        await this.delay(delay);
      }
    }

    throw lastError!;
  }

  private async executeRequest<T>(
    method: string,
    url: string,
    data: any,
    options: HttpOptions
  ): Promise<HttpResponse<T>> {
    const startTime = Date.now();
    const controller = new AbortController();
    
    const timeoutId = setTimeout(() => {
      controller.abort();
    }, options.timeout);

    try {
      const requestInit: RequestInit = {
        method,
        headers: options.headers,
        signal: controller.signal,
        body: data ? JSON.stringify(data) : undefined
      };

      const response = await fetch(url, requestInit);
      const duration = Date.now() - startTime;
      
      clearTimeout(timeoutId);

      const responseData = await this.parseResponse<T>(response);
      const headers = this.extractHeaders(response);

      if (!response.ok) {
        throw new HttpError(
          `HTTP ${response.status}: ${response.statusText}`,
          response.status,
          response.statusText,
          url
        );
      }

      return {
        status: response.status,
        statusText: response.statusText,
        headers,
        data: responseData,
        url,
        duration
      };
    } catch (error) {
      clearTimeout(timeoutId);
      
      if (error instanceof HttpError) {
        throw error;
      }

      if (error instanceof Error && error.name === 'AbortError') {
        throw new HttpError(
          `Request timeout after ${options.timeout}ms`,
          408,
          'Request Timeout',
          url
        );
      }

      throw new HttpError(
        `Network error: ${error instanceof Error ? error.message : 'Unknown error'}`,
        0,
        'Network Error',
        url
      );
    }
  }

  private async parseResponse<T>(response: Response): Promise<T> {
    const contentType = response.headers.get('content-type') || '';
    
    if (contentType.includes('application/json')) {
      return response.json();
    }
    
    if (contentType.includes('text/')) {
      return response.text() as unknown as T;
    }
    
    return response.arrayBuffer() as unknown as T;
  }

  private extractHeaders(response: Response): Record<string, string> {
    const headers: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      headers[key] = value;
    });
    return headers;
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}