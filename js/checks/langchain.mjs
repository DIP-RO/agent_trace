// Optional: npm install --no-save --package-lock=false @langchain/core@1 @langchain/langgraph@1
import assert from 'node:assert/strict';
import { RunnableLambda } from '@langchain/core/runnables';
import { Document } from '@langchain/core/documents';
import { entrypoint } from '@langchain/langgraph';
import { AgentTrace } from '../index.js';

const trace = new AgentTrace();
const input = { agent: 'demo', choice: 'calculate', reason: 'integration test' };
const root = trace.recordRetrieval(input, [
  new Document({ pageContent: 'private', metadata: { source: 'ref' } })
]);
const add = RunnableLambda.from(value => value + 1);
const first = await trace.invoke({ ...input, parents: [root] }, add, 1);
const double = entrypoint('double', async value => value * 2);
const last = await trace.invoke({ ...input, parents: [first.id] }, double, first.result);
assert.equal(last.result, 4);
assert.equal(trace.provenance(last.id)[0].source, 'ref');
assert.doesNotMatch(JSON.stringify(trace), /private/);
