import { Command } from 'commander';
import { HttpClient } from '../http/client';
import { OpenApiParser } from '../parsers/openapi-parser';
import { RuleParser } from '../parsers/rule-parser';
import { ResponseValidator } from '../validators/response-validator';
import { ValidationResult } from '../types/validation';

export interface ValidateOptions {
  url: string;
  spec: string;
  rules?: string;
  method: string;
  headers?: string;
  data?: string;
  timeout: string;
  verbose?: boolean;
}

export async function validateCommand(options: ValidateOptions): Promise<void> {
  try {
    const { url, spec, rules, method, headers, data, timeout, verbose } = options;

    if (verbose) {
      console.log(`Validating endpoint: ${method.toUpperCase()} ${url}`);
      console.log(`Using OpenAPI spec: ${spec}`);
      if (rules) console.log(`Using custom rules: ${rules}`);
    }

    // Parse OpenAPI specification
    const openApiParser = new OpenApiParser();
    const apiSpec = await openApiParser.parse(spec);

    // Parse custom rules if provided
    let customRules = undefined;
    if (rules) {
      const ruleParser = new RuleParser();
      customRules = await ruleParser.parse(rules);
    }

    // Prepare request headers
    let requestHeaders = {};
    if (headers) {
      try {
        requestHeaders = JSON.parse(headers);
      } catch (error) {
        console.error('Error parsing headers JSON:', error);
        process.exit(1);
      }
    }

    // Prepare request data
    let requestData = undefined;
    if (data) {
      try {
        requestData = JSON.parse(data);
      } catch (error) {
        console.error('Error parsing request data JSON:', error);
        process.exit(1);
      }
    }

    // Make HTTP request
    const httpClient = new HttpClient({ timeout: parseInt(timeout) });
    const response = await httpClient.request({
      url,
      method: method as any,
      headers: requestHeaders,
      data: requestData
    });

    if (verbose) {
      console.log(`Response status: ${response.status}`);
      console.log(`Response headers:`, response.headers);
    }

    // Validate response
    const validator = new ResponseValidator(apiSpec, customRules);
    const result: ValidationResult = await validator.validate(url, method, response);

    // Output results
    console.log('\n=== Validation Results ===');
    console.log(`Status: ${result.valid ? '✓ VALID' : '✗ INVALID'}`);
    
    if (result.errors.length > 0) {
      console.log('\nErrors:');
      result.errors.forEach((error, index) => {
        console.log(`  ${index + 1}. ${error.message}`);
        if (verbose && error.path) {
          console.log(`     Path: ${error.path}`);
        }
      });
    }

    if (result.warnings.length > 0) {
      console.log('\nWarnings:');
      result.warnings.forEach((warning, index) => {
        console.log(`  ${index + 1}. ${warning.message}`);
        if (verbose && warning.path) {
          console.log(`     Path: ${warning.path}`);
        }
      });
    }

    // Exit with appropriate code
    process.exit(result.valid ? 0 : 1);

  } catch (error) {
    console.error('Validation failed:', error);
    process.exit(1);
  }
}