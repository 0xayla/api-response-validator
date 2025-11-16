import { Command } from 'commander';
import { BatchRunner } from '../batch/batch-runner';
import { BatchConfig } from '../batch/types';
import fs from 'fs/promises';
import path from 'path';

export function createBatchCommand(): Command {
  const command = new Command('batch');
  
  command
    .description('Run batch validation against multiple endpoints')
    .requiredOption('-c, --config <path>', 'Path to batch configuration file')
    .option('-o, --output <path>', 'Output file for results (JSON format)')
    .option('-f, --fail-fast', 'Stop on first validation failure')
    .option('-v, --verbose', 'Show detailed progress and results')
    .option('--parallel <number>', 'Number of parallel requests', '5')
    .action(async (options) => {
      try {
        await runBatchValidation(options);
      } catch (error) {
        console.error('\x1b[31mBatch validation failed:\x1b[0m', error instanceof Error ? error.message : 'Unknown error');
        process.exit(1);
      }
    });

  return command;
}

async function runBatchValidation(options: any): Promise<void> {
  const { config: configPath, output, failFast, verbose, parallel } = options;

  // Load and validate configuration
  let batchConfig: BatchConfig;
  try {
    const configContent = await fs.readFile(configPath, 'utf-8');
    batchConfig = JSON.parse(configContent);
    
    if (!batchConfig.endpoints || !Array.isArray(batchConfig.endpoints)) {
      throw new Error('Configuration must contain an "endpoints" array');
    }
    
    if (batchConfig.endpoints.length === 0) {
      throw new Error('No endpoints defined in configuration');
    }
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(`Invalid JSON in configuration file: ${error.message}`);
    }
    throw new Error(`Failed to load configuration: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }

  console.log(`\x1b[36mStarting batch validation:\x1b[0m ${batchConfig.endpoints.length} endpoint(s)`);
  
  if (verbose) {
    console.log(`Configuration: ${configPath}`);
    console.log(`Parallel requests: ${parallel}`);
    console.log(`Fail fast: ${failFast ? 'enabled' : 'disabled'}`);
    if (output) {
      console.log(`Output file: ${output}`);
    }
    console.log('');
  }

  // Initialize batch runner
  const runner = new BatchRunner({
    concurrency: parseInt(parallel),
    failFast: failFast || false,
    verbose: verbose || false
  });

  // Setup progress reporting
  let completedCount = 0;
  const totalCount = batchConfig.endpoints.length;
  
  runner.on('progress', (result) => {
    completedCount++;
    const percentage = Math.round((completedCount / totalCount) * 100);
    
    if (verbose) {
      const status = result.valid ? '\x1b[32m✓\x1b[0m' : '\x1b[31m✗\x1b[0m';
      console.log(`[${percentage}%] ${status} ${result.endpoint.method} ${result.endpoint.url}`);
      
      if (!result.valid && result.errors.length > 0) {
        result.errors.forEach(error => {
          console.log(`    - ${error.message}`);
        });
      }
    } else {
      // Show progress bar for non-verbose mode
      const progressBar = '█'.repeat(Math.floor(percentage / 5)) + '░'.repeat(20 - Math.floor(percentage / 5));
      process.stdout.write(`\r[${progressBar}] ${percentage}% (${completedCount}/${totalCount})`);
    }
  });

  // Run batch validation
  let results;
  try {
    results = await runner.run(batchConfig);
  } catch (error) {
    throw new Error(`Batch execution failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }

  if (!verbose) {
    console.log(''); // New line after progress bar
  }

  // Save results to file if specified
  if (output) {
    try {
      const outputDir = path.dirname(output);
      await fs.mkdir(outputDir, { recursive: true });
      await fs.writeFile(output, JSON.stringify(results, null, 2));
      console.log(`\x1b[36mResults saved to:\x1b[0m ${output}`);
    } catch (error) {
      console.warn(`\x1b[33mWarning: Failed to save results to ${output}:\x1b[0m ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  // Display summary
  displayBatchSummary(results);

  // Exit with error code if any validations failed
  const hasFailures = results.some(result => !result.valid);
  if (hasFailures) {
    process.exit(1);
  }
}

function displayBatchSummary(results: any[]): void {
  console.log('\n\x1b[1mBatch Validation Summary:\x1b[0m');
  
  const totalEndpoints = results.length;
  const validEndpoints = results.filter(result => result.valid).length;
  const totalErrors = results.reduce((sum, result) => sum + (result.errors?.length || 0), 0);
  
  console.log(`Total endpoints: ${totalEndpoints}`);
  console.log(`Valid endpoints: \x1b[32m${validEndpoints}\x1b[0m`);
  console.log(`Invalid endpoints: \x1b[31m${totalEndpoints - validEndpoints}\x1b[0m`);
  console.log(`Total errors: ${totalErrors}`);
  
  if (validEndpoints === totalEndpoints) {
    console.log('\n\x1b[32m✓ All endpoints passed validation\x1b[0m');
  } else {
    console.log('\n\x1b[31m✗ Some endpoints failed validation\x1b[0m');
    
    // Show failed endpoints
    const failedEndpoints = results.filter(result => !result.valid);
    if (failedEndpoints.length > 0) {
      console.log('\nFailed endpoints:');
      failedEndpoints.forEach(result => {
        console.log(`  - ${result.endpoint.method} ${result.endpoint.url}`);
      });
    }
  }
}