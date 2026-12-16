// Tool registration aggregator. Imports each surface's registerXxx
// function and calls them in order. The order is meaningful only for
// tools/list ordering — agent introspection lists tools in the order
// they were registered.

import type { McpServer } from '@modelcontextprotocol/server';
import type { Catalog } from '../catalog';
import { registerPrincipleTools } from './principles';
import { registerRegistryTools } from './registry';
import { registerScorecardAuditTool, type ScorecardAuditEnv } from './scorecard-audit';
import { registerScorecardReadTool, type ScorecardReadEnv } from './scorecard-read';
import { registerSpecTools } from './spec';
import { registerWebAuditTools, type WebAuditToolsEnv } from './web-audit';
import { registerWebRemediationTool, type WebRemediationEnv } from './web-remediation';

export interface RegisterToolsEnv extends ScorecardReadEnv, ScorecardAuditEnv, WebAuditToolsEnv, WebRemediationEnv {}

export interface RegisterToolsOptions {
  /** The request comes from a listed browser origin, so the tools that start a fresh audit start none. */
  browser?: boolean;
}

export function registerTools(
  server: McpServer,
  catalog: Catalog,
  env: RegisterToolsEnv,
  { browser = false }: RegisterToolsOptions = {},
): void {
  registerWebAuditTools(server, env, browser);
  registerWebRemediationTool(server, env);
  registerScorecardReadTool(server, catalog, env);
  registerScorecardAuditTool(server, catalog, env, browser);
  registerRegistryTools(server, catalog);
  registerPrincipleTools(server, catalog);
  registerSpecTools(server, catalog);
}
