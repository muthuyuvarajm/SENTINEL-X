import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server.ts';

async function startTestServer(options?: { skipInitialScenario?: boolean }) {
  const app = createApp({ ephemeral: true, skipInitialScenario: options?.skipInitialScenario });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;
  return {
    baseUrl,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

async function getToken(baseUrl: string): Promise<string> {
  const res = await fetch(`${baseUrl}/api/v1/auth/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role: 'admin' }),
  });
  assert.equal(res.status, 201);
  const body = (await res.json()) as { token: string };
  assert.ok(body.token.length > 10);
  return body.token;
}

test('health, identities, metrics, and empty database mode behave safely', async () => {
  const srv = await startTestServer({ skipInitialScenario: true });
  try {
    const health = await fetch(`${srv.baseUrl}/api/v1/health`);
    assert.equal(health.status, 200);
    const hBody = (await health.json()) as { database: { counts: { incidents: number; identities: number } } };
    assert.equal(hBody.database.counts.identities, 8);
    assert.equal(hBody.database.counts.incidents, 0);

    const metrics = await fetch(`${srv.baseUrl}/api/v1/metrics`);
    assert.equal(metrics.status, 200);
    const mBody = (await metrics.json()) as { activeIncidents: number; totalIdentities: number };
    assert.equal(mBody.activeIncidents, 0);
    assert.equal(mBody.totalIdentities, 8);

    const evalRes = await fetch(`${srv.baseUrl}/api/v1/evaluation`);
    assert.equal(evalRes.status, 200);
    const eBody = (await evalRes.json()) as { metrics: { datasetSize: number; precision: number; recall: number; f1Score: number } };
    assert.equal(eBody.metrics.datasetSize, 18);
    assert.ok(Number.isFinite(eBody.metrics.precision));
    assert.ok(Number.isFinite(eBody.metrics.recall));
    assert.ok(Number.isFinite(eBody.metrics.f1Score));
  } finally {
    await srv.close();
  }
});

test('protected routes reject unauthorized access and invalid payloads', async () => {
  const srv = await startTestServer({ skipInitialScenario: true });
  try {
    const unauth = await fetch(`${srv.baseUrl}/api/v1/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(unauth.status, 401);

    const unauthHoney = await fetch(`${srv.baseUrl}/api/v1/honey-identities`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'test-decoy' }),
    });
    assert.equal(unauthHoney.status, 401);

    const token = await getToken(srv.baseUrl);

    const badPayload = await fetch(`${srv.baseUrl}/api/v1/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ identityId: 'id-payment-service', resources: [] }),
    });
    assert.equal(badPayload.status, 400);

    const unknownId = await fetch(`${srv.baseUrl}/api/v1/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        identityId: 'does-not-exist',
        eventSource: 's3.amazonaws.com',
        eventName: 'GetObject',
        awsRegion: 'ap-south-1',
        sourceIp: '10.0.0.1',
        resources: ['arn:aws:s3:::test/a'],
      }),
    });
    assert.equal(unknownId.status, 404);
  } finally {
    await srv.close();
  }
});

test('full simulation, duplicate ingestion, attack graph, honey identity, and response approval/rejection work end-to-end', async () => {
  const srv = await startTestServer({ skipInitialScenario: true });
  try {
    const token = await getToken(srv.baseUrl);

    // Run flagship scenario
    const simRes = await fetch(`${srv.baseUrl}/api/v1/simulation/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ scenarioId: 'scn-payment-escalation', mode: 'full' }),
    });
    assert.equal(simRes.status, 200);

    // Verify incident created & graph reconstructed
    const incRes = await fetch(`${srv.baseUrl}/api/v1/incidents`);
    const incBody = (await incRes.json()) as { items: Array<{ id: string; riskScore: number; severity: string }> };
    assert.ok(incBody.items.length >= 1);
    const topInc = incBody.items[0];
    assert.ok(topInc.riskScore >= 75);
    assert.equal(topInc.severity, 'critical');

    const graphRes = await fetch(`${srv.baseUrl}/api/v1/incidents/${topInc.id}/graph`);
    assert.equal(graphRes.status, 200);
    const graphBody = (await graphRes.json()) as {
      nodes: Array<unknown>;
      edges: Array<{ confidence: string }>;
    };
    assert.ok(graphBody.nodes.length >= 5);
    assert.ok(graphBody.edges.some((e) => e.confidence === 'observed'));
    assert.ok(graphBody.edges.some((e) => e.confidence === 'inferred'));

    // Duplicate event idempotency via REST API
    const eventPayload = {
      eventId: 'api-idemp-check-001',
      eventTime: '2026-12-29T10:30:00.000Z',
      identityId: 'id-payment-service',
      eventSource: 's3.amazonaws.com',
      eventName: 'GetObject',
      awsRegion: 'ap-south-1',
      sourceIp: '10.12.4.18',
      resources: ['arn:aws:s3:::payments-settlement-ledger/check.json'],
      outcome: 'success',
    };
    const first = await fetch(`${srv.baseUrl}/api/v1/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(eventPayload),
    });
    assert.equal(first.status, 201);
    const second = await fetch(`${srv.baseUrl}/api/v1/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(eventPayload),
    });
    assert.equal(second.status, 200);
    const dupBody = (await second.json()) as { duplicate: boolean };
    assert.equal(dupBody.duplicate, true);

    // Response approve + double-approve conflict + reject
    const rspRes = await fetch(`${srv.baseUrl}/api/v1/responses`);
    const rspBody = (await rspRes.json()) as { items: Array<{ id: string; status: string }> };
    assert.ok(rspBody.items.length >= 2);

    const firstId = rspBody.items[0].id;
    const approve = await fetch(`${srv.baseUrl}/api/v1/responses/${firstId}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ note: 'Verified attack path in ShadowTrace.' }),
    });
    assert.equal(approve.status, 200);

    const doubleApprove = await fetch(`${srv.baseUrl}/api/v1/responses/${firstId}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({}),
    });
    assert.equal(doubleApprove.status, 409);

    const secondId = rspBody.items[1].id;
    const reject = await fetch(`${srv.baseUrl}/api/v1/responses/${secondId}/reject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ note: 'Deferred pending team review.' }),
    });
    assert.equal(reject.status, 200);
    const rejBody = (await reject.json()) as { response: { status: string } };
    assert.equal(rejBody.response.status, 'rejected');

    // Create honey identity enforces zero real permissions
    const honeyRes = await fetch(`${srv.baseUrl}/api/v1/honey-identities`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        name: 'qa-canary-role',
        decoyType: 'iam_role_canary',
        placement: 'IAM Role Listing',
        description: 'Synthetic canary used in automated regression test.',
      }),
    });
    assert.equal(honeyRes.status, 201);
    const honeyBody = (await honeyRes.json()) as { honeyIdentity: { realPermissionsGranted: boolean; name: string } };
    assert.equal(honeyBody.honeyIdentity.realPermissionsGranted, false);
    assert.equal(honeyBody.honeyIdentity.name, 'honey-qa-canary-role');

    // Evidence object retrieval works
    const evRes = await fetch(`${srv.baseUrl}/api/v1/evidence/api-idemp-check-001`);
    assert.equal(evRes.status, 200);
    const evBody = (await evRes.json()) as { evidence: { sha256: string } };
    assert.equal(evBody.evidence.sha256.length, 64);

    // Unknown route returns clean 404 JSON
    const missing = await fetch(`${srv.baseUrl}/api/v1/nonexistent`);
    assert.equal(missing.status, 404);
  } finally {
    await srv.close();
  }
});

test('audit regressions: RBAC, malformed JSON, NaN pagination, duplicate honey 409, inverted thresholds, and baseline anti-poisoning', async () => {
  const srv = await startTestServer({ skipInitialScenario: true });
  try {
    // Issue analyst (non-admin) session
    const analystRes = await fetch(`${srv.baseUrl}/api/v1/auth/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'analyst' }),
    });
    assert.equal(analystRes.status, 201);
    const { token: analystToken } = (await analystRes.json()) as { token: string };

    // Analyst must receive 403 on admin-only routes
    const settingsDenied = await fetch(`${srv.baseUrl}/api/v1/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${analystToken}` },
      body: JSON.stringify({ zScoreThreshold: 3 }),
    });
    assert.equal(settingsDenied.status, 403);

    const resetDenied = await fetch(`${srv.baseUrl}/api/v1/simulation/reset`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${analystToken}` },
    });
    assert.equal(resetDenied.status, 403);

    const recalcDenied = await fetch(
      `${srv.baseUrl}/api/v1/identities/id-payment-service/baseline/recalculate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${analystToken}` },
        body: JSON.stringify({}),
      }
    );
    assert.equal(recalcDenied.status, 403);

    // Malformed JSON returns 400 invalid_json instead of 500
    const badJson = await fetch(`${srv.baseUrl}/api/v1/auth/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid-json',
    });
    assert.equal(badJson.status, 400);
    const badJsonBody = (await badJson.json()) as { error: string };
    assert.equal(badJsonBody.error, 'invalid_json');

    // NaN pagination params safely fall back to page 1
    const eventsPage = await fetch(`${srv.baseUrl}/api/v1/events?page=abc&pageSize=xyz`);
    assert.equal(eventsPage.status, 200);
    const evBody = (await eventsPage.json()) as { page: number; pageSize: number; items: unknown[] };
    assert.equal(evBody.page, 1);
    assert.equal(evBody.pageSize, 40);
    assert.ok(evBody.items.length > 0);

    const findingsPage = await fetch(`${srv.baseUrl}/api/v1/findings?page=notanumber&pageSize=-5`);
    assert.equal(findingsPage.status, 200);
    const fBody = (await findingsPage.json()) as { page: number; pageSize: number };
    assert.equal(fBody.page, 1);
    assert.equal(fBody.pageSize, 50);

    // Admin actions
    const adminToken = await getToken(srv.baseUrl);

    // Inverted severity thresholds rejected with 400
    const inverted = await fetch(`${srv.baseUrl}/api/v1/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ highSeverityThreshold: 70, criticalSeverityThreshold: 60 }),
    });
    assert.equal(inverted.status, 400);

    // Duplicate honey identity returns 409
    const h1 = await fetch(`${srv.baseUrl}/api/v1/honey-identities`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: 'dup-check-canary',
        decoyType: 'iam_role_canary',
        placement: 'IAM Role Listing',
        description: 'First canary registration for duplicate test.',
      }),
    });
    assert.equal(h1.status, 201);

    const h2 = await fetch(`${srv.baseUrl}/api/v1/honey-identities`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        name: 'dup-check-canary',
        decoyType: 'iam_role_canary',
        placement: 'IAM Role Listing',
        description: 'Duplicate canary registration should be rejected.',
      }),
    });
    assert.equal(h2.status, 409);

    // Run scenario to introduce permission drift on payment-service-role
    await fetch(`${srv.baseUrl}/api/v1/simulation/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ scenarioId: 'scn-payment-escalation', mode: 'full' }),
    });

    // Baseline recalculation without approveCurrentPermissions must NOT bless drifted iam:* permission
    const recalc = await fetch(
      `${srv.baseUrl}/api/v1/identities/id-payment-service/baseline/recalculate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ note: 'Anti-poisoning audit check' }),
      }
    );
    assert.equal(recalc.status, 200);
    const recalcBody = (await recalc.json()) as {
      identity: {
        currentBaselineVersion: number;
        baselineHistory: unknown[];
        baseline: { baselinePermissions: string[] };
        currentPermissions: string[];
      };
    };
    assert.equal(recalcBody.identity.currentBaselineVersion, 2);
    assert.equal(recalcBody.identity.baselineHistory.length, 2);
    assert.ok(recalcBody.identity.currentPermissions.includes('iam:*'));
    assert.equal(recalcBody.identity.baseline.baselinePermissions.includes('iam:*'), false);

    // OpenAPI spec documents all key endpoints
    const openapiRes = await fetch(`${srv.baseUrl}/api/v1/openapi.json`);
    assert.equal(openapiRes.status, 200);
    const spec = (await openapiRes.json()) as { paths: Record<string, unknown> };
    for (const path of [
      '/api/v1/health',
      '/api/v1/auth/session',
      '/api/v1/identities/{id}/baseline/recalculate',
      '/api/v1/settings',
      '/api/v1/simulation/reset',
      '/api/v1/evidence/{eventId}',
    ]) {
      assert.ok(path in spec.paths, `Expected ${path} in OpenAPI spec`);
    }
  } finally {
    await srv.close();
  }
});
