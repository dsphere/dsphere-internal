import { describe, it, expect } from '@jest/globals';
import { getUsageFromPath } from '../usageRouteMapping';

describe('getUsageFromPath — sales projects vs sales', () => {
  it('maps /salesprojects list to PROJECTS list_view', () => {
    expect(getUsageFromPath('/salesprojects')).toEqual({ module: 'PROJECTS', function: 'list_view' });
  });

  it('maps /salesprojects/:id to PROJECTS detail_open', () => {
    expect(getUsageFromPath('/salesprojects/proj-1')).toEqual({ module: 'PROJECTS', function: 'detail_open' });
  });

  it('maps nested /salesprojects/:id/... to PROJECTS detail_open (not SALES)', () => {
    expect(getUsageFromPath('/salesprojects/proj-1/tasks')).toEqual({ module: 'PROJECTS', function: 'detail_open' });
    expect(getUsageFromPath('/salesprojects/a/b/c')).toEqual({ module: 'PROJECTS', function: 'detail_open' });
  });

  it('maps /sales and /sales/* to SALES (never conflates with /salesprojects)', () => {
    expect(getUsageFromPath('/sales')).toEqual({ module: 'SALES', function: 'list_view' });
    expect(getUsageFromPath('/sales/quotes')).toEqual({ module: 'SALES', function: 'list_view' });
    expect(getUsageFromPath('/sales/orders')).toEqual({ module: 'SALES', function: 'list_view' });
  });

  it('maps quote/order/dun detail paths to SALES detail_open', () => {
    expect(getUsageFromPath('/sales/quotes/q1')).toEqual({ module: 'SALES', function: 'detail_open' });
    expect(getUsageFromPath('/sales/orders/o1')).toEqual({ module: 'SALES', function: 'detail_open' });
    expect(getUsageFromPath('/sales/dun/d1')).toEqual({ module: 'SALES', function: 'detail_open' });
  });

  it('normalizes trailing slash on pathname', () => {
    expect(getUsageFromPath('/salesprojects/')).toEqual({ module: 'PROJECTS', function: 'list_view' });
    expect(getUsageFromPath('/sales/quotes/')).toEqual({ module: 'SALES', function: 'list_view' });
  });
});
