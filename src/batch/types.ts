import { ValidationResult } from '../types/validation';
import { HttpRequestConfig } from '../http/types';

export interface BatchEndpoint {
  name: string;
  url: string;
  method: string;
  headers?: Record<string, string>;
  body?: any;
  expectedStatus?: number;
}

export interface BatchConfig {
  endpoints: BatchEndpoint[];
  baseUrl?: string;
  commonHeaders?: Record<string, string>;
  timeout?: number;
  concurrency?: number;
}

export interface BatchResult {
  endpoint: BatchEndpoint;
  result: ValidationResult;
  duration: number;
  error?: Error;
}

export interface BatchSummary {
  total: number;
  passed: number;
  failed: number;
  errors: number;
  totalDuration: number;
  results: BatchResult[];
}