import { describe, it, expect } from '@jest/globals';
import type { User } from '../../types';
import {
  PAGE_CUSTOMERS,
  PAGE_CUSTOMERS_TAB_KEY,
  PAGE_SALES_PROJECTS,
  UI_NAV,
} from '../../constants/permissions';
import {
  hasPageActionPermission,
  canDeleteCustomerRecord,
  canDeleteCustomerContact,
  canDeleteMarketingDoc,
  canViewCustomerTab,
  canUnmaskCustomerContacts,
  canViewAllCustomers,
  canEditCustomerFollowingSalesField,
  hasSalesProjectsListFullScope,
  canAccessLlmSecurityPage,
} from '../accessControl';

const baseUser = (): User => ({
  id: '1',
  name: 'Tester',
  email: 't@example.com',
  role: 'Staff',
  pageAccess: [],
});

describe('accessControl customer page permissions', () => {
  it('hasPageActionPermission reads merged pageAccess', () => {
    const u = baseUser();
    u.pageAccess = [PAGE_CUSTOMERS.VIEW_ALL];
    expect(hasPageActionPermission(u, PAGE_CUSTOMERS.VIEW_ALL)).toBe(true);
    expect(hasPageActionPermission(u, PAGE_CUSTOMERS.RECORD_DELETE)).toBe(false);
  });

  it('canDeleteCustomerRecord requires API delete and page record delete', () => {
    const u = baseUser();
    u.pageAccess = ['API_CUSTOMERS_DELETE', PAGE_CUSTOMERS.RECORD_DELETE];
    expect(canDeleteCustomerRecord(u)).toBe(true);
    u.pageAccess = ['API_CUSTOMERS_DELETE'];
    expect(canDeleteCustomerRecord(u)).toBe(false);
    u.pageAccess = [PAGE_CUSTOMERS.RECORD_DELETE, 'API_CUSTOMERS_EDIT'];
    expect(canDeleteCustomerRecord(u)).toBe(false);
  });

  it('canDeleteCustomerContact requires page key and customers edit or delete API', () => {
    const u = baseUser();
    u.pageAccess = [PAGE_CUSTOMERS.CONTACT_DELETE, 'API_CUSTOMERS_EDIT'];
    expect(canDeleteCustomerContact(u)).toBe(true);
    u.pageAccess = [PAGE_CUSTOMERS.CONTACT_DELETE, 'API_CUSTOMERS_DELETE'];
    expect(canDeleteCustomerContact(u)).toBe(true);
    u.pageAccess = [PAGE_CUSTOMERS.CONTACT_DELETE];
    expect(canDeleteCustomerContact(u)).toBe(false);
    u.pageAccess = ['API_CUSTOMERS_EDIT'];
    expect(canDeleteCustomerContact(u)).toBe(false);
  });

  it('canDeleteMarketingDoc requires page key and customers edit API', () => {
    const u = baseUser();
    u.pageAccess = [PAGE_CUSTOMERS.MARKETING_DOC_DELETE, 'API_CUSTOMERS_EDIT'];
    expect(canDeleteMarketingDoc(u)).toBe(true);
    u.pageAccess = [PAGE_CUSTOMERS.MARKETING_DOC_DELETE];
    expect(canDeleteMarketingDoc(u)).toBe(false);
    u.pageAccess = ['API_CUSTOMERS_EDIT'];
    expect(canDeleteMarketingDoc(u)).toBe(false);
  });

  it('canViewCustomerTab maps tab id to page key', () => {
    const u = baseUser();
    u.pageAccess = [PAGE_CUSTOMERS_TAB_KEY.QUOTES];
    expect(canViewCustomerTab(u, 'QUOTES')).toBe(true);
    expect(canViewCustomerTab(u, 'ORDERS')).toBe(false);
  });

  it('canUnmaskCustomerContacts requires CONTACT_UNMASK page key only', () => {
    const u = baseUser();
    u.pageAccess = ['API_CUSTOMERS_EDIT'];
    expect(canUnmaskCustomerContacts(u)).toBe(false);
    u.pageAccess = [PAGE_CUSTOMERS.CONTACT_UNMASK];
    expect(canUnmaskCustomerContacts(u)).toBe(true);
    u.pageAccess = ['API_CUSTOMERS_READ'];
    expect(canUnmaskCustomerContacts(u)).toBe(false);
  });

  it('canViewAllCustomers checks PAGE_CUSTOMERS_VIEW_ALL', () => {
    const u = baseUser();
    u.pageAccess = [PAGE_CUSTOMERS.VIEW_ALL];
    expect(canViewAllCustomers(u)).toBe(true);
    u.pageAccess = [];
    expect(canViewAllCustomers(u)).toBe(false);
  });

  it('canEditCustomerFollowingSalesField requires API edit and FOLLOWING_SALES_EDIT page key', () => {
    const u = baseUser();
    u.pageAccess = ['API_CUSTOMERS_EDIT', PAGE_CUSTOMERS.FOLLOWING_SALES_EDIT];
    expect(canEditCustomerFollowingSalesField(u)).toBe(true);
    u.pageAccess = ['API_CUSTOMERS_EDIT'];
    expect(canEditCustomerFollowingSalesField(u)).toBe(false);
    u.pageAccess = [PAGE_CUSTOMERS.FOLLOWING_SALES_EDIT];
    expect(canEditCustomerFollowingSalesField(u)).toBe(false);
  });

});

describe('accessControl sales projects list scope', () => {
  it('hasSalesProjectsListFullScope requires PAGE_SALES_PROJECTS_VIEW_ALL (not API_PROJECTS_EDIT)', () => {
    const u = baseUser();
    expect(hasSalesProjectsListFullScope(u)).toBe(false);
    u.pageAccess = ['API_PROJECTS_EDIT'];
    expect(hasSalesProjectsListFullScope(u)).toBe(false);
    u.pageAccess = [PAGE_SALES_PROJECTS.VIEW_ALL];
    expect(hasSalesProjectsListFullScope(u)).toBe(true);
  });
});

describe('accessControl LLM security route', () => {
  it('requires both UI nav access and API_SETTINGS_READ', () => {
    const u = baseUser();
    const gate = {
      planNavReady: false,
      planNavRestricted: false,
      planNavAccess: {},
    };
    u.pageAccess = [UI_NAV.LLM_SECURITY];
    expect(canAccessLlmSecurityPage(u, gate)).toBe(false);

    u.pageAccess = [UI_NAV.LLM_SECURITY, 'API_SETTINGS_READ'];
    expect(canAccessLlmSecurityPage(u, gate)).toBe(true);
  });
});
