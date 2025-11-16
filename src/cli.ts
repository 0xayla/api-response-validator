#!/usr/bin/env node

import { Command } from 'commander';
import { createValidateCommand } from './commands/validate';
import { createBatchCommand } from './commands/batch';
import packageJson from '../package.json';

function main(): void {
  const program = new Command();

  program
    .name('api-response-validator')
    .description('CLI tool for validating API responses against OpenAPI specifications and custom rules')
    .version(packageJson.version)
    .configureOutput({
      writeErr: (str) => process.stderr.write(`\x1b[31m${str}\x1b[0m`),
    });

  // Add commands
  program.addCommand(createValidateCommand());
  program.addCommand(createBatchCommand());

  // Global error handler
  program.exitOverride();
  
  // Handle uncaught exceptions
  process.on('uncaughtException', (error) => {
    console.error('\x1b[31mUnexpected error:\x1b[0m', error.message);
    process.exit(1);
  });

  process.on('unhandledRejection', (reason, promise) => {
    console.error('\x1b[31mUnhandled promise rejection:\x1b[0m', reason);
    process.exit(1);
  });

  // Handle SIGINT (Ctrl+C) gracefully
  process.on('SIGINT', () => {
    console.log('\n\x1b[33mOperation cancelled by user\x1b[0m');
    process.exit(130);
  });

  // Parse command line arguments
  try {
    program.parse();
  } catch (error) {
    // Commander handles most errors, but catch any unexpected ones
    if (error instanceof Error && error.message !== 'commander.helpDisplayed') {
      console.error('\x1b[31mCLI Error:\x1b[0m', error.message);
      process.exit(1);
    }
  }
}

// Run main function
if (require.main === module) {
  main();
}