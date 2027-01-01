'use strict';

const { execFileSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

const cwd = mkdtempSync(join(tmpdir(), 'agenttrace-'));
const npm = (...args) => execFileSync(process.execPath, [process.env.npm_execpath, ...args],
  // The outer publish may be a dry run. This temporary offline fixture still
  // needs an actual tarball and installation; never change the parent process.
  { encoding: 'utf8', cwd, env: { ...process.env, npm_config_dry_run: 'false' } });

try {
  const archive = npm('pack', join(__dirname, '..'), '--silent').trim();
  npm('install', './' + archive, '--offline', '--ignore-scripts', '--no-audit', '--no-fund');
  execFileSync(process.execPath, ['--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import { createRequire } from 'node:module';
    import { AgentTrace } from '@dipropaul/agenttrace';
    const require = createRequire(import.meta.url);
    assert.equal(require('@dipropaul/agenttrace').AgentTrace, AgentTrace);
    const trace = new AgentTrace();
    const id = trace.record({ agent: 'test', choice: 'ship', reason: 'verified' });
    assert.equal(trace.depth(id), 0);
    const scenario = await trace.counterfactual(id, { choice: 'hold' });
    AgentTrace.fromJSON(scenario.snapshot).assertDecision(id, { choice: 'hold' });
    trace.assertDecision(id, { choice: 'ship' });
    assert.match(trace.explain(id), /verified/);
  `], { cwd, stdio: 'inherit' });
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
