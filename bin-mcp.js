#!/usr/bin/env node
// Entry point for the MCP server alone, used by the Claude Code plugin. It needs
// nothing but Node's own modules, so it runs from a plain git checkout with no
// npm install. Same server as `evidently mcp`.
require('./lib/mcp').serve()
