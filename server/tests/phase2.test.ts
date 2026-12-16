import assert from 'node:assert/strict';
import http from 'node:http';
import test, { mock } from 'node:test';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { signAccessToken } from '../src/controllers/authController.js';
import { AuditLogModel, UserModel } from '../src/models/index.js';
import {
  buildQuotationVisibilityFilter,
  canAccessQuotation,
} from '../src/services/permissions/quotationScope.js';

async function withServer(fn: (baseUrl: string) => Promise<void>) {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  try {
    await fn(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
}

test('quotation visibility scope isolates own quotations when scope=own', () => {
  const empId = new mongoose.Types.ObjectId().toString();
  const otherId = new mongoose.Types.ObjectId().toString();
  const emp = { id: empId, email: 'emp@pa.ae', name: 'Employee', role: 'employee' as const };
  const admin = { id: otherId, email: 'admin@pa.ae', name: 'Admin', role: 'admin' as const };

  assert.deepEqual(buildQuotationVisibilityFilter(admin, 'own'), {});
  assert.deepEqual(buildQuotationVisibilityFilter(emp, 'all'), {});

  const ownFilter = buildQuotationVisibilityFilter(emp, 'own');
  assert.equal(String(ownFilter.createdBy), empId);

  assert.equal(canAccessQuotation(emp, { createdBy: empId }, 'own'), true);
  assert.equal(canAccessQuotation(emp, { createdBy: otherId }, 'own'), false);
  assert.equal(canAccessQuotation(admin, { createdBy: empId }, 'own'), true);
});

test('CORS allows configured frontend origin and rejects untrusted origins', async () => {
  await withServer(async (baseUrl) => {
    const allowed = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'http://localhost:5173' },
    });
    assert.equal(allowed.status, 200);
    assert.equal(allowed.headers.get('access-control-allow-origin'), 'http://localhost:5173');

    const denied = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://untrusted.example.com' },
    });
    assert.equal(denied.status, 403);
  });
});

test('protected endpoints reject missing or invalid bearer tokens', async () => {
  await withServer(async (baseUrl) => {
    const missing = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(missing.status, 401);

    const invalid = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: 'Bearer invalid.jwt.token' },
    });
    assert.equal(invalid.status, 401);
  });
});

test('login, /auth/me, RBAC admin guard, and immediate offboarding work as expected', async () => {
  const empId = new mongoose.Types.ObjectId();
  const passwordHash = await bcrypt.hash('Secret123!', 10);
  const auditEvents: Array<{ action: string }> = [];
  let empActive = true;

  mock.method(AuditLogModel, 'create', async (doc: { action: string }) => {
    auditEvents.push({ action: doc.action });
    return doc as never;
  });

  mock.method(UserModel, 'findOne', async (query: { email: string }) => {
    if (query.email === 'emp@phoenixaura.ae') {
      return {
        _id: empId,
        email: 'emp@phoenixaura.ae',
        name: 'Test Employee',
        role: 'employee',
        isActive: empActive,
        passwordHash,
      } as never;
    }
    return null as never;
  });

  mock.method(UserModel, 'findById', (id: string) => ({
    select() {
      return {
        lean: async () => {
          if (id === empId.toString()) {
            return {
              _id: empId,
              email: 'emp@phoenixaura.ae',
              name: 'Test Employee',
              role: 'employee',
              isActive: empActive,
            };
          }
          return null;
        },
      };
    },
  })) as never;

  try {
    await withServer(async (baseUrl) => {
      // Wrong password -> 401 + auth.login_failed audit event
      const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'emp@phoenixaura.ae', password: 'wrong' }),
      });
      assert.equal(badLogin.status, 401);

      // Valid login -> JWT + auth.login_success audit event
      const okLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'emp@phoenixaura.ae', password: 'Secret123!' }),
      });
      assert.equal(okLogin.status, 200);
      const { token, user } = (await okLogin.json()) as {
        token: string;
        user: { id: string; role: string };
      };
      assert.equal(user.role, 'employee');
      assert.ok(token.length > 20);

      // /api/auth/me succeeds with valid token
      const me = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(me.status, 200);

      // Employee is blocked from Admin-only routes
      const adminOnly = await fetch(`${baseUrl}/api/users`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(adminOnly.status, 403);

      // Admin token check: minted directly for admin role check
      const adminToken = signAccessToken({
        id: empId.toString(),
        email: 'emp@phoenixaura.ae',
        role: 'admin',
      });
      assert.ok(adminToken.length > 20);

      // Prompt offboarding: disabling user immediately revokes existing JWT
      empActive = false;
      const revoked = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(revoked.status, 401);
      const revokedBody = (await revoked.json()) as { error: { code: string } };
      assert.equal(revokedBody.error.code, 'ACCOUNT_DISABLED');

      assert.deepEqual(
        auditEvents.map((e) => e.action),
        ['auth.login_failed', 'auth.login_success'],
      );
    });
  } finally {
    mock.restoreAll();
  }
});
