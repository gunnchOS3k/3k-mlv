import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createHandoffPlan } from '../../apps/mlv-web/src/world/handoffRoutes.mjs';

describe('campus WAIKE in-world handoff', () => {
  it('learning studio waike://courses opens internal academic surface with campus query', () => {
    const plan = createHandoffPlan('waike', 'waike://courses?campus=gary', {
      returnContext: { world: 'CAMPUS', zone: 'gary-learning', anchor: 'GARY_LEARNING' },
    });
    assert.equal(plan.ok, true);
    assert.equal(plan.method, 'internal_contract_surface');
    assert.match(plan.url, /^#\/mlv\/academic\/courses\?campus=gary$/);
    assert.equal(plan.target, 'courses');
  });

  it('rejects invalid waike targets without opening academic hash', () => {
    const plan = createHandoffPlan('waike', 'waike://../../escape', {
      returnContext: { world: 'CAMPUS', zone: 'gary-learning', anchor: 'GARY_LEARNING' },
    });
    assert.equal(plan.ok, false);
  });
});
