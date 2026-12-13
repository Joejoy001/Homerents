import { test } from 'node:test';
import assert from 'node:assert/strict';
import { personLink, propertyLink, recordPath, tenantCreateLink, tenantStayLink } from '../lib/workspace-links.ts';

test('tenant-facing links use Tenants and carry the chosen unit through stay setup', () => {
  assert.equal(recordPath('occupants'), '/workspace/tenants');
  assert.equal(personLink('occupants','tenant-id'), '/workspace/tenants?id=tenant-id');
  assert.equal(tenantCreateLink('unit-id'), '/workspace/tenants/edit?unit=unit-id');
  assert.equal(tenantStayLink('unit-id','tenant-id'), '/workspace/stays/edit?unit=unit-id&tenant=tenant-id');
  assert.equal(propertyLink('property-id'), '/workspace/properties?property=property-id#unit-register');
});
