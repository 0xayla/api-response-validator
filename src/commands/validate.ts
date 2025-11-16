import { Command } from 'commander';
import { ResponseValidator } from '../validators/response-validator';
import { OpenAPIParser } from '../parsers/openapi-parser';
import { RuleParser } from '../parsers/rule-parser';
import { HttpClient } from '../http/client';
import { ValidationResult } from '../types/validation';

export function createValidateCommand(): Command {
  const command = new Command('validate');
  
  command
    .description('Validate API response against OpenAPI spec and custom rules')
    .requiredOption('-u, --url <url>', 'API endpoint URL to validate')
    .option('-s, --spec <path>', 'Path to OpenAPI specification file')
    .option('-r, --rules <path>', 'Path to custom validation rules file')
    .option('-m, --method <method>', 'HTTP method', 'GET')
    .option('-h, --headers <headers>', 'Request headers as JSON string')
    .option('-d, --data <data>', 'Request body data as JSON string')
    .option('-v, --verbose', 'Show detailed validation results')
    .option('--timeout <ms>', 'Request timeout in milliseconds', '5000')
    .action(async (options) => {
      try {
        await validateEndpoint(options);
      } catch (error) {
        console.error('\x1b[31mValidation failed:\x1b[0m', error instanceof Error ? error.message : 'Unknown error');
        process.exit(1);
      }
    });

  return command;
}

async function validateEndpoint(options: any): Promise<void> {
  const { url, spec, rules, method, headers, data, verbose, timeout } = options;

  if (!spec && !rules) {
    throw new Error('At least one of --spec or --rules must be provided');
  }

  console.log(`\x1b[36mValidating:\x1b[0m ${method} ${url}`);

  // Parse headers and data
  let parsedHeaders: Record<string, string> = {};
  let parsedData: any = null;

  if (headers) {
    try {
      parsedHeaders = JSON.parse(headers);
    } catch (error) {
      throw new Error('Invalid headers JSON format');
    }
  }

  if (data) {
    try {
      parsedData = JSON.parse(data);
    } catch (error) {
      throw new Error('Invalid data JSON format');
    }
  }

  // Make HTTP request
  const client = new HttpClient({ timeout: parseInt(timeout) });
  const response = await client.request({
    url,
    method: method.toUpperCase(),
    headers: parsedHeaders,
    data: parsedData
  });

  console.log(`\x1b[32mResponse received:\x1b[0m ${response.status} ${response.statusText}`);

  // Initialize validator
  const validator = new ResponseValidator();
  let validationResults: ValidationResult[] = [];

  // Validate against OpenAPI spec
  if (spec) {
    try {
      const parser = new OpenAPIParser();
      const specData = await parser.parse(spec);
      const specResult = await validator.validateAgainstSpec(response, specData, {
        method: method.toUpperCase(),
        path: new URL(url).pathname
      });
      validationResults.push(specResult);
      
      if (verbose) {
        console.log('\n\x1b[34mOpenAPI Validation:\x1b[0m');
        displayValidationResult(specResult);
      }
    } catch (error) {
      throw new Error(`Failed to validate against OpenAPI spec: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  // Validate against custom rules
  if (rules) {
    try {
      const ruleParser = new RuleParser();
      const customRules = await ruleParser.parse(rules);
      const rulesResult = await validator.validateAgainstRules(response, customRules);
      validationResults.push(rulesResult);
      
      if (verbose) {
        console.log('\n\x1b[34mCustom Rules Validation:\x1b[0m');
        displayValidationResult(rulesResult);
      }
    } catch (error) {
      throw new Error(`Failed to validate against custom rules: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  // Display summary
  displaySummary(validationResults);

  // Exit with error code if validation failed
  const hasErrors = validationResults.some(result => !result.valid);
  if (hasErrors) {
    process.exit(1);
  }
}

function displayValidationResult(result: ValidationResult): void {
  if (result.valid) {
    console.log('  \x1b[32m✓ Valid\x1b[0m');
  } else {
    console.log('  \x1b[31m✗ Invalid\x1b[0m');
    result.errors.forEach(error => {
      console.log(`    - ${error.message}`);
      if (error.path) {
        console.log(`      Path: ${error.path}`);
      }
    });
  }
}

function displaySummary(results: ValidationResult[]): void {
  console.log('\n\x1b[1mValidation Summary:\x1b[0m');
  
  const totalErrors = results.reduce((sum, result) => sum + result.errors.length, 0);
  const validResults = results.filter(result => result.valid).length;
  const totalResults = results.length;

  if (totalErrors === 0) {
    console.log(`\x1b[32m✓ All validations passed (${validResults}/${totalResults})\x1b[0m`);
  } else {
    console.log(`\x1b[31m✗ Validation failed with ${totalErrors} error(s)\x1b[0m`);
    console.log(`  Valid: ${validResults}/${totalResults}`);
  }
}