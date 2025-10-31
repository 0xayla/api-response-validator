import { Command } from 'commander';
import { BatchRunner } from '../batch/batch-runner';
import { BatchConfig, BatchResult } from '../batch/types';
import { OpenApiParser } from '../parsers/openapi-parser';
import { RuleParser } from '../parsers/rule-parser';
import { ResponseValidator } from '../validators/response-validator';
import { HttpClient } from '../http/client';
import fs from 'fs/promises';
import path from 'path';
import chalk from 'chalk';

interface BatchCommandOptions {
  config: string;
  spec?: string;
  rules?: string;
  output?: string;
  parallel?: number;
  timeout?: number;
  verbose?: boolean;
}

export function createBatchCommand(): Command {
  const command = new Command('batch');
  
  command
    .description('Run batch validation tests against multiple endpoints')
    .requiredOption('-c, --config <path>', 'Path to batch configuration file')
    .option('-s, --spec <path>', 'Path to OpenAPI specification file')
    .option('-r, --rules <path>', 'Path to custom validation rules file')
    .option('-o, --output <path>', 'Output file for test results (JSON format)')
    .option('-p, --parallel <number>', 'Number of parallel requests', '5')
    .option('-t, --timeout <number>', 'Request timeout in milliseconds', '10000')
    .option('-v, --verbose', 'Enable verbose output')
    .action(async (options: BatchCommandOptions) => {
      try {
        await runBatchValidation(options);
      } catch (error) {
        console.error(chalk.red('Batch validation failed:'), error.message);
        process.exit(1);
      }
    });
    
  return command;
}

async function runBatchValidation(options: BatchCommandOptions): Promise<void> {
  // Load batch configuration
  const configPath = path.resolve(options.config);
  const configContent = await fs.readFile(configPath, 'utf-8');
  const batchConfig: BatchConfig = JSON.parse(configContent);
  
  if (options.verbose) {
    console.log(chalk.blue(`Loading batch configuration from: ${configPath}`));
    console.log(chalk.blue(`Found ${batchConfig.endpoints.length} endpoints to test`));
  }
  
  // Initialize components
  const httpClient = new HttpClient({
    timeout: parseInt(options.timeout, 10),
    retries: 3
  });
  
  let openApiParser: OpenApiParser | undefined;
  if (options.spec || batchConfig.openApiSpec) {
    const specPath = options.spec || batchConfig.openApiSpec;
    openApiParser = new OpenApiParser();
    await openApiParser.loadSpec(specPath!);
    
    if (options.verbose) {
      console.log(chalk.blue(`Loaded OpenAPI spec from: ${specPath}`));
    }
  }
  
  let ruleParser: RuleParser | undefined;
  if (options.rules || batchConfig.customRules) {
    const rulesPath = options.rules || batchConfig.customRules;
    ruleParser = new RuleParser();
    await ruleParser.loadRules(rulesPath!);
    
    if (options.verbose) {
      console.log(chalk.blue(`Loaded custom rules from: ${rulesPath}`));
    }
  }
  
  const validator = new ResponseValidator({
    openApiParser,
    customRules: ruleParser?.getRules()
  });
  
  // Run batch validation
  const batchRunner = new BatchRunner({
    httpClient,
    validator,
    maxParallel: parseInt(options.parallel, 10)
  });
  
  console.log(chalk.yellow('Starting batch validation...'));
  
  const results = await batchRunner.runBatch(batchConfig);
  
  // Display results summary
  displayResults(results, options.verbose);
  
  // Save results to file if specified
  if (options.output) {
    const outputPath = path.resolve(options.output);
    await fs.writeFile(outputPath, JSON.stringify(results, null, 2));
    console.log(chalk.green(`Results saved to: ${outputPath}`));
  }
  
  // Exit with error code if any tests failed
  const hasFailures = results.results.some(result => !result.success);
  if (hasFailures) {
    process.exit(1);
  }
}

function displayResults(results: BatchResult, verbose: boolean): void {
  const { summary, results: testResults } = results;
  
  console.log('\n' + chalk.bold('=== Batch Validation Results ==='));
  console.log(chalk.green(`✓ Passed: ${summary.passed}`));
  console.log(chalk.red(`✗ Failed: ${summary.failed}`));
  console.log(chalk.gray(`Total: ${summary.total}`));
  console.log(chalk.gray(`Duration: ${summary.duration}ms`));
  
  if (verbose || summary.failed > 0) {
    console.log('\n' + chalk.bold('Test Details:'));
    
    testResults.forEach((result, index) => {
      const status = result.success ? chalk.green('✓') : chalk.red('✗');
      const method = result.request.method.toUpperCase();
      const url = result.request.url;
      
      console.log(`${status} ${method} ${url}`);
      
      if (!result.success && result.validationResult) {
        result.validationResult.errors.forEach(error => {
          console.log(`   ${chalk.red('ERROR:')} ${error.message}`);
          if (error.path) {
            console.log(`   ${chalk.gray('Path:')} ${error.path}`);
          }
        });
      }
      
      if (verbose && result.validationResult) {
        console.log(`   ${chalk.gray('Response time:')} ${result.responseTime}ms`);
        console.log(`   ${chalk.gray('Status code:')} ${result.response?.status}`);
      }
      
      console.log('');
    });
  }
}