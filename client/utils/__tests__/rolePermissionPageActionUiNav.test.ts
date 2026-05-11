import { describe, expect, it } from '@jest/globals';
import { getPrimaryUiNavKeyForPageActionModule } from '../rolePermissionPageActionUiNav';

describe('rolePermissionPageActionUiNav', () => {
  it('maps page-action modules to primary UI nav keys for role editor', () => {
    expect(getPrimaryUiNavKeyForPageActionModule('PROFILE')).toBe('UI_NAV_PROFILE');
    expect(getPrimaryUiNavKeyForPageActionModule('CUSTOMERS')).toBe('UI_NAV_CUSTOMERS');
    expect(getPrimaryUiNavKeyForPageActionModule('SALES_FINANCE')).toBe('UI_NAV_SALES');
    expect(getPrimaryUiNavKeyForPageActionModule('SALES_PROJECTS')).toBe('UI_NAV_SALES_PROJECTS');
    expect(getPrimaryUiNavKeyForPageActionModule('UNKNOWN')).toBeUndefined();
  });
});
