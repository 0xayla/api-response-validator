import * as fs from 'fs/promises';
import * as yaml from 'js-yaml';
import * as path from 'path';

export interface OpenAPISpec {
  openapi: string;
  info: {
    title: string;
    version: string;
    description?: string;
  };
  servers?: Array<{
    url: string;
    description?: string;
  }>;
  paths: Record<string, PathItem>;
  components?: {
    schemas?: Record<string, SchemaObject>;
    responses?: Record<string, ResponseObject>;
  };
}

export interface PathItem {
  get?: OperationObject;
  post?: OperationObject;
  put?: OperationObject;
  delete?: OperationObject;
  patch?: OperationObject;
  head?: OperationObject;
  options?: OperationObject;
  trace?: OperationObject;
}

export interface OperationObject {
  summary?: string;
  description?: string;
  parameters?: ParameterObject[];
  requestBody?: RequestBodyObject;
  responses: Record<string, ResponseObject>;
}

export interface ResponseObject {
  description: string;
  headers?: Record<string, HeaderObject>;
  content?: Record<string, MediaTypeObject>;
}

export interface MediaTypeObject {
  schema?: SchemaObject;
  example?: any;
  examples?: Record<string, any>;
}

export interface SchemaObject {
  type?: string | string[];
  properties?: Record<string, SchemaObject>;
  required?: string[];
  items?: SchemaObject;
  nullable?: boolean;
  minItems?: number;
  maxItems?: number;
  minimum?: number;
  maximum?: number;
  pattern?: string;
  enum?: any[];
  allOf?: SchemaObject[];
  oneOf?: SchemaObject[];
  anyOf?: SchemaObject[];
  $ref?: string;
}

export interface ParameterObject {
  name: string;
  in: 'query' | 'header' | 'path' | 'cookie';
  required?: boolean;
  schema?: SchemaObject;
}

export interface HeaderObject {
  required?: boolean;
  schema?: SchemaObject;
}

export interface RequestBodyObject {
  required?: boolean;
  content: Record<string, MediaTypeObject>;
}

export class OpenAPIParser {
  async parseFile(filePath: string): Promise<OpenAPISpec> {
    try {
      const content = await fs.readFile(filePath, 'utf8');
      const ext = path.extname(filePath).toLowerCase();
      
      let spec: any;
      
      if (ext === '.json') {
        try {
          spec = JSON.parse(content);
        } catch (error) {
          throw new Error(`Invalid JSON in OpenAPI file: ${error instanceof Error ? error.message : 'Parse error'}`);
        }
      } else if (ext === '.yaml' || ext === '.yml') {
        try {
          spec = yaml.load(content);
        } catch (error) {
          throw new Error(`Invalid YAML in OpenAPI file: ${error instanceof Error ? error.message : 'Parse error'}`);
        }
      } else {
        throw new Error(`Unsupported file format: ${ext}. Only .json, .yaml, and .yml are supported.`);
      }
      
      // Validate basic OpenAPI structure
      this.validateBasicStructure(spec);
      
      // Resolve $ref references
      const resolvedSpec = await this.resolveReferences(spec);
      
      return resolvedSpec as OpenAPISpec;
    } catch (error) {
      if (error instanceof Error) {
        throw error;
      }
      throw new Error(`Failed to parse OpenAPI specification: ${String(error)}`);
    }
  }

  private validateBasicStructure(spec: any): void {
    if (!spec || typeof spec !== 'object') {
      throw new Error('OpenAPI specification must be an object');
    }
    
    if (!spec.openapi && !spec.swagger) {
      throw new Error('Missing required field: openapi or swagger version');
    }
    
    if (spec.openapi && !spec.openapi.startsWith('3.')) {
      throw new Error(`Unsupported OpenAPI version: ${spec.openapi}. Only OpenAPI 3.x is supported.`);
    }
    
    if (!spec.info || typeof spec.info !== 'object') {
      throw new Error('Missing or invalid info object');
    }
    
    if (!spec.info.title || !spec.info.version) {
      throw new Error('Missing required info fields: title and version');
    }
    
    if (!spec.paths || typeof spec.paths !== 'object') {
      throw new Error('Missing or invalid paths object');
    }
  }

  private async resolveReferences(spec: any): Promise<any> {
    const resolved = JSON.parse(JSON.stringify(spec)); // Deep clone
    const visited = new Set<string>();
    
    const resolveRef = (obj: any, currentPath: string[] = []): any => {
      if (obj === null || typeof obj !== 'object') {
        return obj;
      }
      
      if (Array.isArray(obj)) {
        return obj.map((item, index) => resolveRef(item, [...currentPath, index.toString()]));
      }
      
      const result: any = {};
      
      for (const [key, value] of Object.entries(obj)) {
        const newPath = [...currentPath, key];
        
        if (key === '$ref' && typeof value === 'string') {
          const refPath = value as string;
          
          if (visited.has(refPath)) {
            throw new Error(`Circular reference detected: ${refPath}`);
          }
          
          visited.add(refPath);
          
          try {
            const resolvedValue = this.resolveJsonPointer(resolved, refPath);
            if (resolvedValue === undefined) {
              throw new Error(`Reference not found: ${refPath}`);
            }
            
            const resolvedObj = resolveRef(resolvedValue, newPath);
            visited.delete(refPath);
            return resolvedObj;
          } catch (error) {
            visited.delete(refPath);
            throw new Error(`Failed to resolve reference ${refPath}: ${error instanceof Error ? error.message : 'Unknown error'}`);
          }
        } else {
          result[key] = resolveRef(value, newPath);
        }
      }
      
      return result;
    };
    
    return resolveRef(resolved);
  }

  private resolveJsonPointer(obj: any, pointer: string): any {
    if (!pointer.startsWith('#/')) {
      throw new Error(`Unsupported reference format: ${pointer}. Only JSON pointers starting with '#/' are supported.`);
    }
    
    const parts = pointer.substring(2).split('/');
    let current = obj;
    
    for (const part of parts) {
      if (current === null || current === undefined) {
        return undefined;
      }
      
      // Decode JSON pointer special characters
      const decodedPart = part.replace(/~1/g, '/').replace(/~0/g, '~');
      
      if (Array.isArray(current)) {
        const index = parseInt(decodedPart, 10);
        if (isNaN(index) || index < 0 || index >= current.length) {
          return undefined;
        }
        current = current[index];
      } else if (typeof current === 'object') {
        current = current[decodedPart];
      } else {
        return undefined;
      }
    }
    
    return current;
  }

  async parseString(content: string, format: 'json' | 'yaml' = 'json'): Promise<OpenAPISpec> {
    try {
      let spec: any;
      
      if (format === 'json') {
        try {
          spec = JSON.parse(content);
        } catch (error) {
          throw new Error(`Invalid JSON: ${error instanceof Error ? error.message : 'Parse error'}`);
        }
      } else {
        try {
          spec = yaml.load(content);
        } catch (error) {
          throw new Error(`Invalid YAML: ${error instanceof Error ? error.message : 'Parse error'}`);
        }
      }
      
      this.validateBasicStructure(spec);
      const resolvedSpec = await this.resolveReferences(spec);
      
      return resolvedSpec as OpenAPISpec;
    } catch (error) {
      if (error instanceof Error) {
        throw error;
      }
      throw new Error(`Failed to parse OpenAPI specification: ${String(error)}`);
    }
  }
}