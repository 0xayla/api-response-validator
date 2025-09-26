import { readFileSync } from 'fs';
import { parse } from 'yaml';
import { CustomValidationConfig, ValidationRule } from '../types/validation.js';

export class RuleParser {
  private config: CustomValidationConfig | null = null;

  async loadRules(filePath: string): Promise<void> {
    try {
      const content = readFileSync(filePath, 'utf-8');
      
      if (filePath.endsWith('.json')) {
        this.config = JSON.parse(content);
      } else if (filePath.endsWith('.yaml') || filePath.endsWith('.yml')) {
        this.config = parse(content);
      } else {
        throw new Error('Unsupported file format. Use JSON or YAML.');
      }

      this.validateConfig();
    } catch (error) {
      throw new Error(`Failed to load rules from ${filePath}: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  getRules(): ValidationRule[] {
    if (!this.config) {
      throw new Error('No rules loaded. Call loadRules() first.');
    }
    return this.config.rules;
  }

  getGlobalConfig() {
    return this.config?.global || {};
  }

  getRulesByEndpoint(endpoint: string, method: string): ValidationRule[] {
    const allRules = this.getRules();
    // For now, return all rules. Later we can implement endpoint-specific filtering
    return allRules;
  }

  private validateConfig(): void {
    if (!this.config) {
      throw new Error('Configuration is null');
    }

    if (!Array.isArray(this.config.rules)) {
      throw new Error('Rules must be an array');
    }

    this.config.rules.forEach((rule, index) => {
      this.validateRule(rule, index);
    });
  }

  private validateRule(rule: ValidationRule, index: number): void {
    if (!rule.name || typeof rule.name !== 'string') {
      throw new Error(`Rule at index ${index} must have a valid name`);
    }

    if (!['response', 'header', 'body', 'status'].includes(rule.type)) {
      throw new Error(`Rule '${rule.name}' has invalid type. Must be one of: response, header, body, status`);
    }

    if (!['error', 'warning'].includes(rule.severity)) {
      throw new Error(`Rule '${rule.name}' has invalid severity. Must be 'error' or 'warning'`);
    }

    if (!rule.condition) {
      throw new Error(`Rule '${rule.name}' must have a condition`);
    }

    const validOperators = ['equals', 'not_equals', 'contains', 'not_contains', 'matches', 'range', 'exists', 'not_exists'];
    if (!validOperators.includes(rule.condition.operator)) {
      throw new Error(`Rule '${rule.name}' has invalid operator. Must be one of: ${validOperators.join(', ')}`);
    }
  }
}