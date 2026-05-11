
import React, { useState, useEffect } from 'react';
import { Customer, CustomerStatus, Agency, SalesMember } from '../../types';
import { Search, Filter, Plus, User, Handshake, Edit2 } from 'lucide-react';
import CustomerDrawer from '../customer/CustomerDrawer';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import { formatCurrency } from '../../utils/formatters';
import UserNameAvatar from '../uicontrols/UserNameAvatar';

interface AgencyListProps {
  customers: Customer[]; // Retaining for prop compatibility
  onSelectCustomer: (id: string) => void;
  onAddCustomer: (customer: Customer) => void;
  onUpdateCustomer: (customer: Customer) => void;
  onDeleteCustomer: (id: string) => void;
}

const AgencyList: React.FC<AgencyListProps> = ({ onSelectCustomer }) => {
  const { t } = useLanguage();
  const { showNotification } = useNotification();
  const [agencies, setAgencies] = useState<Agency[]>([]);
  const [members, setMembers] = useState<SalesMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  
  // Drawer State
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [editingAgency, setEditingAgency] = useState<Agency | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [forceEditMode, setForceEditMode] = useState(false);

  useEffect(() => {
    loadAgencies();
    loadMembers();
  }, []);

  const loadAgencies = async () => {
    try {
      setLoading(true);
      const data = await api.getAgencies();
      setAgencies(data);
    } catch (err) {
      console.error('Failed to load agencies', err);
      showNotification(t('agency.message.loadFailed'), 'error');
    } finally {
      setLoading(false);
    }
  };

  const loadMembers = async () => {
    try {
      const data = await api.getMembers();
      setMembers(data || []);
    } catch (err) {
      console.error('Failed to load members for agency list avatars', err);
    }
  };

  const filteredAgencies = agencies.filter(c => {
    const matchesSearch = (c.agencyName || c.companyName || '').toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus = statusFilter === 'All' || c.partnershipStatus === statusFilter || c.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const handleAddNew = () => {
    setEditingAgency(null);
    setForceEditMode(true);
    setIsDrawerOpen(true);
  };

  const handleRowClick = (agency: Agency) => {
      setEditingAgency(agency);
      setForceEditMode(false); 
      setIsDrawerOpen(true);
  };

  const handleSaveAgency = async (formData: Partial<Customer>) => {
    setIsSaving(true);
    try {
      if (editingAgency) {
        // Update existing agency using Agency API
        const updated = await api.updateAgency({ ...editingAgency, ...formData } as Agency);
        setAgencies(prev => prev.map(a => a.id === updated.id ? updated : a));
        showNotification(t('agency.message.updated'), 'success');
      } else {
        // Create new agency using Agency API
        const created = await api.createAgency(formData as Agency);
        setAgencies(prev => [created, ...prev]);
        showNotification(t('agency.message.created'), 'success');
      }
      setIsDrawerOpen(false);
    } catch (error) {
      console.error("Failed to save agency", error);
      showNotification(t('agency.message.saveFailed'), 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteAgency = async (id: string) => {
      try {
          await api.deleteAgency(id);
          setAgencies(prev => prev.filter(a => a.id !== id));
          showNotification(t('agency.message.deleted'), 'success');
          setIsDrawerOpen(false);
      } catch (e) {
          console.error(e);
          showNotification(t('agency.message.deleteFailed'), 'error');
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

  const findMemberByName = (name?: string) => {
    const normalized = String(name || '').trim().toLowerCase();
    if (!normalized) return undefined;
    return members.find((member) => String(member.name || '').trim().toLowerCase() === normalized);
  };

  const renderUserWithAvatar = (displayName?: string) => {
    const member = findMemberByName(displayName);
    const name = String(displayName || '').trim();
    return (
      <UserNameAvatar
        name={name || '-'}
        avatarUrl={member?.avatarUrl}
        avatarSize={24}
        textClassName="text-gray-600 text-sm"
      />
    );
  };

  return (
    <>
      <div className="bg-white rounded-xl shadow-md overflow-hidden min-h-[600px] flex flex-col relative animate-fade-in">
        {/* Toolbar */}
        <div className="p-5 border-b border-gray-100 flex flex-col md:flex-row gap-4 justify-between items-center bg-white">
          <h2 className="text-xl font-bold text-gray-800 flex items-center gap-2">
              <Handshake className="text-purple-600" size={24} />
              {t('agency.title')}
          </h2>
          <div className="flex flex-col md:flex-row gap-3 w-full md:w-auto items-center">
            <div className="relative flex-1 md:w-64 w-full">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={18} />
              <input 
                type="text" 
                placeholder={t('agency.searchPlaceholder')}
                className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <div className="flex gap-2 w-full md:w-auto">
                <div className="relative flex-1 md:flex-none">
                   <Filter className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={18} />
                   <select 
                     className="w-full md:w-auto pl-10 pr-8 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 appearance-none bg-white text-gray-600 cursor-pointer"
                     value={statusFilter}
                     onChange={(e) => setStatusFilter(e.target.value)}
                   >
                     <option value="All">{t('agency.filter.allStatus')}</option>
                     <option value="Active">{t('status.Active')}</option>
                     <option value="Negotiating">{t('agency.partnership.negotiating')}</option>
                     <option value="Denied">{t('agency.partnership.denied')}</option>
                   </select>
                </div>
                
                <button 
                  onClick={handleAddNew}
                  className="flex items-center gap-2 bg-purple-600 text-white px-4 py-2 rounded-lg hover:bg-purple-700 transition-colors shadow-sm whitespace-nowrap"
                >
                    <Plus size={18} /> <span className="hidden sm:inline">{t('agency.add')}</span>
                </button>
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto flex-1">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider sticky top-0 z-10">
                <th className="px-6 py-4 font-medium">{t('agency.table.agency')}</th>
                <th className="px-6 py-4 font-medium">{t('agency.table.level')}</th>
                <th className="px-6 py-4 font-medium">{t('agency.table.type')}</th>
                <th className="px-6 py-4 font-medium">{t('agency.table.partnership')}</th>
                <th className="px-6 py-4 font-medium">{t('table.manager')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredAgencies.map((agency) => (
                <tr 
                  key={agency.id} 
                  className="hover:bg-purple-50/20 transition-colors group cursor-pointer"
                  onClick={() => handleRowClick(agency)}
                >
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-purple-100 text-purple-600 flex items-center justify-center font-bold text-lg">
                          {(agency.agencyName || agency.companyName || '?').charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <div className="font-semibold text-gray-800">{agency.agencyName || agency.companyName}</div>
                        <div className="text-xs text-gray-500">{agency.shortName}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-gradient-to-r from-purple-100 to-blue-100 text-purple-700 border border-purple-200">
                        {t(`agency.level.${agency.agentLevel || 'Personal'}`) || agency.agentLevel || 'Personal'}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-sm text-gray-600">
                    <span className="inline-flex items-center px-2 py-0.5 rounded bg-gray-50 text-gray-600 text-xs border border-gray-200">
                        {t(`agency.type.${(agency.type || 'Organization').toLowerCase()}`) || agency.type || 'Organization'}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    <span className={`px-3 py-1 rounded-full text-xs font-medium 
                        ${getPartnershipStatusColor(agency.partnershipStatus)}`}>
                      {t(`agency.partnership.${String(agency.partnershipStatus || 'Negotiating').toLowerCase()}`) || agency.partnershipStatus || 'Negotiating'}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    {renderUserWithAvatar(agency.accountManager)}
                  </td>
                </tr>
              ))}
              {!loading && filteredAgencies.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                    {t('agency.noResults')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <CustomerDrawer 
        isOpen={isDrawerOpen} 
        onClose={() => setIsDrawerOpen(false)} 
        initialCustomer={editingAgency}
        initialEditMode={forceEditMode} // Pass the force edit mode prop
        onSave={handleSaveAgency}
        onDelete={handleDeleteAgency}
        isSaving={isSaving}
        defaultValues={{ salesChannel: 'Agency Factor' }}
        isAgencyView={true}
      />
    </>
  );
};

export default AgencyList;
