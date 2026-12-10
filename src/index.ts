// Public library barrel for Customer Discovery CRM.

export * from './types/domain.ts';
export * from './db/schema.ts';
export * from './db/client.ts';
export * from './db/repositories.ts';
export * from './compliance/policy-engine.ts';
export * from './compliance/suppression.ts';
export * from './sequences/template-engine.ts';
export * from './transports/transport.ts';
export * from './transports/gmail-oauth2.ts';
export * from './transports/custom-smtp.ts';
export * from './transports/mcp-relay.ts';
export * from './ai/gemini-adapter.ts';
export * from './domain/ocean-funnel.ts';
export * from './domain/scorecard.ts';
export * from './importers/discovery-importer.ts';
export * from './mcp/server.ts';
export * from './web/server.ts';
export * from './web/ui.ts';
export { runCli, runDryRunVerify } from './cli.ts';
export type { CliIo, DryRunVerifyReport } from './cli.ts';
