#!/usr/bin/env node

import { Command } from 'commander';
import { validateCommand } from './commands/validate';
import { batchCommand } from './commands/batch';

const program = new Command();

program
  .name('api-validator')
  .description('CLI tool for validating API responses against OpenAPI specifications')
  .version('1.0.0');

program
  .command('validate')
  .description('Validate a single API endpoint')
  .requiredOption('-u, --url <url>', 'API endpoint URL to validate')
  .requiredOption('-s, --spec <spec>', 'OpenAPI specification file path')
  .option('-r, --rules <rules>', 'Custom validation rules file path')
  .option('-m, --method <method>', 'HTTP method to use', 'GET')
  .option('-h, --headers <headers>', 'JSON string of headers to include')
  .option('-d, --data <data>', 'Request body data (JSON string)')
  .option('--timeout <timeout>', 'Request timeout in milliseconds', '5000')
  .option('--verbose', 'Enable verbose output')
  .action(validateCommand);

program
  .command('batch')
  .description('Run batch validation from a test suite file')
  .requiredOption('-f, --file <file>', 'Test suite file path')
  .option('-c, --concurrency <concurrency>', 'Number of concurrent requests', '3')
  .option('--timeout <timeout>', 'Request timeout in milliseconds', '5000')
  .option('--verbose', 'Enable verbose output')
  .option('--fail-fast', 'Stop on first validation failure')
  .action(batchCommand);

program.parse();

export { program };