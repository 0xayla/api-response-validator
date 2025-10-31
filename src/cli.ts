#!/usr/bin/env node

import { Command } from 'commander';
import { createValidateCommand } from './commands/validate';
import { createBatchCommand } from './commands/batch';
import packageJson from '../package.json';

const program = new Command();

program
  .name('api-response-validator')
  .description('CLI tool for validating API responses against OpenAPI specifications and custom rules')
  .version(packageJson.version);

// Add subcommands
program.addCommand(createValidateCommand());
program.addCommand(createBatchCommand());

// Show help if no command provided
if (!process.argv.slice(2).length) {
  program.outputHelp();
  process.exit(1);
}

program.parse();