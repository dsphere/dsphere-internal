
import React from 'react';
import { Customer, Agency, CustomerStatus, CustomerDirectoryMember, ProductLine } from '../../types';
import { MapPin, User, ArrowUpDown, ArrowUp, ArrowDown } from 'lucide-react';
import { getPrivateAvatarProxyUrl } from '../../utils/avatar';
import ListColumnFilter from '../uicontrols/ListColumnFilter';
import UserNameAvatar from '../uicontrols/UserNameAvatar';

interface CustomerListTableProps {
  t: (key: string) => string;
  activeTab: 'CUSTOMERS' | 'AGENCIES';
  customers: Customer[];
  agencies: Agency[];
  members: CustomerDirectoryMember[];
  productLines: ProductLine[];
  loading: boolean;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
  onSort?: (field: string) => void;
  onRowClick: (item: Customer | Agency) => void;
  onCreateOrder: (e: React.MouseEvent, customer: Customer) => void;
  onMouseEnter: (e: React.MouseEvent, customer: Customer) => void;
  onMouseLeave: () => void;
  onInlineUpdate: (customerId: string, patch: Partial<Customer>) => Promise<void>;
  statusFilter: string[];
  showStatusFilter: boolean;
  onToggleStatusFilter: (e: React.MouseEvent) => void;
  onStatusFilterChange: (keys: string[]) => void;
}

const CustomerListTable: React.FC<CustomerListTableProps> = ({
  t,
  activeTab,
  customers,
  agencies,
  members,
  productLines,
  loading,
  sortBy,
  sortDir,
  onSort,
  onRowClick,
  onCreateOrder,
  onMouseEnter,
  onMouseLeave,
  onInlineUpdate,
  statusFilter,
  showStatusFilter,
  onToggleStatusFilter,
  onStatusFilterChange
}) => {
  const safeT = (key: string, fallback: string) => {
    const value = t(key);
    return value === key ? fallback : value;
  };

  const getLocationDisplay = (customer: Customer) => {
    const parts = [];
    if (customer.region) parts.push(customer.region);
    if (customer.city) parts.push(customer.city);
    return parts.join(' - ') || customer.location || '-';
  };

  const getStatusColor = (status: CustomerStatus) => {
    switch (status) {
      case CustomerStatus.Active: return 'bg-green-100 text-green-700';
      case CustomerStatus.Prospect: return 'bg-orange-100 text-orange-700';
      case CustomerStatus.Churned: return 'bg-red-100 text-red-700';
      case CustomerStatus.New: return 'bg-blue-100 text-blue-700';
      case CustomerStatus.InActive: return 'bg-slate-100 text-slate-700';
      case CustomerStatus.Competitor: return 'bg-purple-100 text-purple-700';
      case CustomerStatus.Misleads: return 'bg-rose-100 text-rose-700';
      default: return 'bg-gray-100 text-gray-700';
    }
  };

  const getPartnershipStatusColor = (status?: string) => {
    switch (status) {
      case 'Active': return 'bg-green-100 text-green-700';
      case 'Negotiating': return 'bg-orange-100 text-orange-700';
      case 'Denied': return 'bg-red-100 text-red-700';
      default: return 'bg-gray-100 text-gray-700';
    }
  };

  const getAgencyTypeLabel = (value?: string) => {
    const key = value === 'Personal' ? 'agency.type.personal' : 'agency.type.organization';
    return safeT(key, value || 'Organization');
  };

  const getAgentLevelLabel = (value?: string) => {
    const normalized = String(value || 'Personal');
    return safeT(`agency.level.${normalized}`, normalized);
  };

  const getPartnershipStatusLabel = (value?: string) => {
    const normalized = String(value || 'Negotiating');
    return safeT(`agency.partnership.${normalized.toLowerCase()}`, normalized);
  };

  const findMemberByName = (name?: string) => {
    const normalized = String(name || '').trim().toLowerCase();
    if (!normalized) return undefined;
    return members.find((member) => String(member.name || '').trim().toLowerCase() === normalized);
  };

  const getProductLine = (productLineId?: string | null) => {
    if (!productLineId) return null;
    return productLines.find((line) => String(line.id) === String(productLineId)) || null;
  };

  const renderUserWithAvatar = (displayName?: string) => {
    const member = findMemberByName(displayName);
    const name = String(displayName || '').trim();
    const avatarUrl = getPrivateAvatarProxyUrl(member?.avatarUrl);
    const initial = (name || '?').charAt(0).toUpperCase();

    return (
      <div className="flex items-center gap-2">
        {avatarUrl && avatarUrl.length > 10 ? (
          <img
            src={avatarUrl}
            alt={name || 'User'}
            className="w-6 h-6 rounded-full object-cover border border-gray-100 shrink-0"
          />
        ) : (
          <div className="w-6 h-6 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-xs font-bold shrink-0">
            {initial}
          </div>
        )}
        <span className="text-gray-600 text-sm">{name || '-'}</span>
      </div>
    );
  };

  const renderSortableHeader = (label: string, field: string) => (
    <div className="flex items-center gap-1">
      <span>{label}</span>
      <button
        type="button"
        onClick={() => onSort?.(field)}
        className={`p-1 rounded hover:bg-gray-200 transition-colors ${sortBy === field ? 'text-blue-600' : ''}`}
        title={safeT('table.sortBy', 'Sort by {label}').replace('{label}', label)}
      >
        {sortBy === field ? (
          sortDir === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />
        ) : (
          <ArrowUpDown size={14} />
        )}
      </button>
    </div>
  );

  return (
    <div className="overflow-x-auto flex-1">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10">
            {activeTab === 'AGENCIES' ? (
              <>
                <th className="px-6 py-4 font-medium">{safeT('agency.table.agency', 'Agency')}</th>
                <th className="px-6 py-4 font-medium">{safeT('agency.table.level', 'Level')}</th>
                <th className="px-6 py-4 font-medium">{safeT('agency.table.type', 'Type')}</th>
                <th className="px-6 py-4 font-medium">{safeT('agency.table.partnership', 'Partnership')}</th>
                <th className="px-6 py-4 font-medium">{safeT('table.manager', 'Manager')}</th>
              </>
            ) : (
              <>
                <th className="px-6 py-4 font-medium">{renderSortableHeader(safeT('table.company', 'Company'), 'company_name')}</th>
                <th className="px-6 py-4 font-medium">{safeT('table.location', 'Location')}</th>
                <th className="px-6 py-4 font-medium">{safeT('table.salesChannel', 'Sales Channel')}</th>
                <th className="px-6 py-4 font-medium">{safeT('table.productLine', 'Product Line')}</th>
                <th className="px-6 py-4 font-medium relative">
                  <div className="flex items-center gap-1">
                    {renderSortableHeader(safeT('table.status', 'Status'), 'status')}
                    <ListColumnFilter
                      title="Filter by status"
                      onToggle={(e) => {
                        e.stopPropagation();
                        onToggleStatusFilter(e);
                      }}
                      isOpen={showStatusFilter}
                      activeCount={statusFilter.length}
                      allLabel={safeT('customerList.filter.allExclChurned', 'All (excl. Churned)')}
                      isAllSelected={statusFilter.length === 0}
                      onClear={() => onStatusFilterChange([])}
                      options={Object.values(CustomerStatus).map((s) => ({
                        key: s,
                        label: t(`status.${s}`) || s
                      }))}
                      selectedKeys={statusFilter}
                      onToggleOption={(key) => {
                        const next = statusFilter.includes(key)
                          ? statusFilter.filter(k => k !== key)
                          : [...statusFilter, key];
                        onStatusFilterChange(next);
                      }}
                      dropdownClassName="min-w-[180px]"
                    />
                  </div>
                </th>
                <th className="px-6 py-4 font-medium">{renderSortableHeader(safeT('table.createdDate', 'Created Date'), 'created_at')}</th>
                <th className="px-6 py-4 font-medium">{renderSortableHeader(safeT('drawer.profile.followingSales', 'Following Sales'), 'following_sales_member')}</th>
              </>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">

          {/* CUSTOMERS ROW */}
          {activeTab === 'CUSTOMERS' && customers.map((customer) => (
            <tr
              key={customer.id}
              className="hover:bg-blue-50/30 transition-colors cursor-pointer group relative"
              onClick={() => onRowClick(customer)}
            >
              <td
                className="px-6 py-4 relative"
                onMouseEnter={(e) => onMouseEnter(e, customer)}
                onMouseLeave={onMouseLeave}
              >
                <div className="flex items-center gap-3">
                  {customer.logo ? (
                    <img
                      src={customer.logo}
                      alt={safeT('customerList.companyLogoAlt', '{name} logo').replace('{name}', customer.companyName || '')}
                      className="w-8 h-8 rounded object-cover border border-gray-100"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded bg-gray-100 text-gray-400 flex items-center justify-center font-bold text-xs">
                      {(customer.companyName || '?').charAt(0)}
                    </div>
                  )}
                  <div>
                    <div className="flex items-center gap-2">
                      <div className="font-semibold text-blue-700 group-hover:text-blue-900 transition-colors">
                        {customer.shortName || customer.companyName}
                      </div>
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-gray-100 text-gray-600 border border-gray-200">
                        {customer.industry}
                      </span>
                    </div>
                    <div className="text-xs text-gray-500">{customer.website}</div>
                  </div>
                </div>
              </td>
              <td className="px-6 py-4 text-gray-600 text-sm">
                <div className="flex items-center gap-1">
                  <MapPin size={14} className="text-gray-400" />
                  {getLocationDisplay(customer)}
                </div>
              </td>
              <td className="px-6 py-4 text-sm text-gray-600">
                <span className="px-2 py-1 rounded bg-gray-50 text-gray-600 text-xs border border-gray-200">
                  {customer.salesChannel === 'Agency Factor' ? t('salesChannel.agency') : t('salesChannel.direct')}
                </span>
              </td>
              <td className="px-6 py-4 text-sm text-gray-600">
                {(() => {
                  const productLine = getProductLine(customer.productLineId);
                  if (!productLine) return '-';
                  return (
                    <div className="flex items-center gap-2">
                      {productLine.logo_url ? (
                        <img
                          src={productLine.logo_url}
                          alt={productLine.name || 'Product Line'}
                          className="w-5 h-5 rounded object-contain border border-gray-100 shrink-0"
                        />
                      ) : (
                        <div className="w-5 h-5 rounded bg-gray-100 text-gray-500 flex items-center justify-center text-[10px] font-semibold shrink-0">
                          {(productLine.name || '?').charAt(0).toUpperCase()}
                        </div>
                      )}
                      <span className="truncate">{productLine.name || '-'}</span>
                    </div>
                  );
                })()}
              </td>
              <td className="px-6 py-4">
                <select
                  value={customer.status}
                  onClick={(e) => e.stopPropagation()}
                  onChange={async (e) => {
                    await onInlineUpdate(String(customer.id), { status: e.target.value as CustomerStatus });
                  }}
                  className={`px-2 py-1 rounded-full text-xs font-medium border ${getStatusColor(customer.status)}`}
                >
                  {Object.values(CustomerStatus).map((status) => (
                    <option key={status} value={status}>
                      {t(`status.${status}`) || status}
                    </option>
                  ))}
                </select>
              </td>
              <td className="px-6 py-4 text-sm text-gray-600">
                {customer.createdAt || '-'}
              </td>
              <td className="px-6 py-4 relative">
                {(() => {
                  const followingSalesName = String(customer.followingSalesMember || '').trim();
                  const followingSalesMember = findMemberByName(followingSalesName);
                  return (
                    <UserNameAvatar
                      name={followingSalesName || undefined}
                      avatarUrl={followingSalesMember?.avatarUrl}
                      avatarSize={24}
                      textClassName="text-gray-600 text-sm"
                    />
                  );
                })()}

                {/* Hover Action Button Overlay */}
                {/* Hover Action Button Overlay Removed */}
              </td>
            </tr>
          ))}

          {/* AGENCIES ROW */}
          {activeTab === 'AGENCIES' && agencies.map((agency) => (
            <tr
              key={agency.id}
              className="hover:bg-purple-50/20 transition-colors group cursor-pointer"
              onClick={() => onRowClick(agency)}
            >
              <td className="px-6 py-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-purple-100 text-purple-600 flex items-center justify-center font-bold text-lg overflow-hidden shrink-0">
                    {agency.logo ? (
                      <img src={agency.logo} alt={agency.agencyName} className="w-full h-full object-cover" />
                    ) : (
                      (agency.agencyName || agency.companyName || '?').charAt(0).toUpperCase()
                    )}
                  </div>
                  <div>
                    <div className="font-semibold text-gray-800">{agency.agencyName || agency.companyName}</div>
                    <div className="text-xs text-gray-500">{agency.shortName}</div>
                  </div>
                </div>
              </td>
              <td className="px-6 py-4">
                <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-gradient-to-r from-purple-100 to-blue-100 text-purple-700 border border-purple-200">
                  {getAgentLevelLabel(agency.agentLevel)}
                </span>
              </td>
              <td className="px-6 py-4 text-sm text-gray-600">
                <span className="inline-flex items-center px-2 py-0.5 rounded bg-gray-50 text-gray-600 text-xs border border-gray-200">
                  {getAgencyTypeLabel(agency.type)}
                </span>
              </td>
              <td className="px-6 py-4">
                <span className={`px-3 py-1 rounded-full text-xs font-medium 
                    ${getPartnershipStatusColor(agency.partnershipStatus)}`}>
                  {getPartnershipStatusLabel(agency.partnershipStatus)}
                </span>
              </td>
              <td className="px-6 py-4">
                {renderUserWithAvatar(agency.accountManager)}
              </td>
            </tr>
          ))}

          {/* Empty States */}
          {activeTab === 'CUSTOMERS' && customers.length === 0 && (
            <tr>
              <td colSpan={7} className="px-6 py-12 text-center text-gray-500">
                {t('customerList.noResults')}
              </td>
            </tr>
          )}
          {activeTab === 'AGENCIES' && !loading && agencies.length === 0 && (
            <tr>
              <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                {t('agency.noResults')}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
};

export default CustomerListTable;
