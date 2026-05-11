
import React, { useState, useEffect, useRef } from 'react';
import { Customer, CustomerStatus, CustomerAddress, Agency, SalesMember, ProductLine } from '../../types';
import { Building2, Hash, User, Globe, MapPin, Tag, Phone, FileText, ChevronDown, Plus, Trash2, Link, Store, Handshake, Award, Upload, X as XIcon, Image as ImageIcon } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import { hasApiPermission, canEditCustomerFollowingSalesField } from '../../utils/accessControl';
import { useNotification } from '../../contexts/useNotification';
import { useDialog } from '../../hooks/useDialog';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import MemberSingleSelect from '../uicontrols/MemberSingleSelect';
import ProductLineMultiSelect from '../uicontrols/ProductLineMultiSelect';

interface CustomerDrawerProfileProps {
    formData: Partial<Customer>;
    handleChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => void;
    onAddressesChange: (addresses: CustomerAddress[]) => void;
    tagInput: string;
    setTagInput: (value: string) => void;
    handleSubmit: (e: React.FormEvent) => void;
    readOnly?: boolean;
    isAgencyView?: boolean;
}

const REGION_COUNTRY_MAP: Record<string, string[]> = {
    'North America': ['USA', 'Canada', 'Mexico'],
    'Europe': ['UK', 'Germany', 'France', 'Italy', 'Spain', 'Netherlands', 'Sweden', 'Norway', 'Poland', 'Ireland', 'Belgium', 'Switzerland', 'Austria'],
    'APAC': ['China', 'Japan', 'India', 'Australia', 'Singapore', 'South Korea', 'Vietnam', 'Thailand', 'Indonesia', 'Malaysia', 'New Zealand'],
    'LATAM': ['Brazil', 'Argentina', 'Chile', 'Colombia', 'Peru', 'Mexico'],
    'Middle East & Africa': ['UAE', 'Saudi Arabia', 'South Africa', 'Israel', 'Egypt', 'Turkey', 'Qatar', 'Kuwait']
};

const ADDRESS_TYPES = ['HQ', 'Billing', 'Shipping', 'Office', 'Warehouse'];
const AGENT_LEVELS = ['Diamond', 'Gold', 'Silver', 'Personal'];
const INDUSTRY_OPTIONS = [
    'Technology',
    'Finance',
    'Bank',
    'E-Commerce',
    'New Energy Vehicle',
    'Advertising',
    'Cyber Security',
    'College',
    'Logistics Company',
    'Manufacturing'
];

const INDUSTRY_KEY_MAP: Record<string, string> = {
    'Technology': 'industry.technology',
    'Finance': 'industry.finance',
    'Bank': 'industry.bank',
    'E-Commerce': 'industry.ecommerce',
    'New Energy Vehicle': 'industry.newEnergyVehicle',
    'Advertising': 'industry.advertising',
    'Cyber Security': 'industry.cyberSecurity',
    'College': 'industry.college',
    'Logistics Company': 'industry.logisticsCompany',
    'Manufacturing': 'industry.manufacturing'
};

const CustomerDrawerProfile: React.FC<CustomerDrawerProfileProps> = ({
    formData,
    handleChange,
    onAddressesChange,
    tagInput,
    setTagInput,
    handleSubmit,
    readOnly = false,
    isAgencyView = false
}) => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const { showNotification } = useNotification();
    const { dialogConfig, showError, closeDialog } = useDialog();
    const canEditCustomers = hasApiPermission(user, 'CUSTOMERS', 'EDIT');
    const canEditFollowingSalesField = canEditCustomerFollowingSalesField(user);
    const followingSalesNoticeRef = useRef(0);
    const [salesMembers, setSalesMembers] = useState<SalesMember[]>([]);
    const [agencies, setAgencies] = useState<Agency[]>([]);
    const [productLines, setProductLines] = useState<ProductLine[]>([]);

    // Logo upload state
    const logoInputRef = useRef<HTMLInputElement>(null);
    const [uploadingLogo, setUploadingLogo] = useState(false);
    const [showRemoveLogoDialog, setShowRemoveLogoDialog] = useState(false);

    // Flag to check if this is an Agency Context (passed via props)
    const isAgency = isAgencyView;

    useEffect(() => {
        const loadData = async () => {
            try {
                const [agencyData, memberData, productLineData] = await Promise.all([
                    api.getAgencies(),
                    api.getMembers(),
                    api.getProductLines()
                ]);
                setAgencies(agencyData);
                setSalesMembers(memberData || []);
                setProductLines(Array.isArray(productLineData) ? productLineData : []);
            } catch (error) {
                console.error("Failed to load dropdown data", error);
            }
        };
        loadData();
    }, []);

    const handleAddAddress = () => {
        const newId = `addr-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
        const currentAddresses = formData.addresses || [];
        onAddressesChange([...currentAddresses, { id: newId, type: 'HQ', address: '' }]);
    };

    const handleRemoveAddress = (id: string) => {
        const currentAddresses = formData.addresses || [];
        onAddressesChange(currentAddresses.filter(a => a.id !== id));
    };

    const handleAddressChange = (id: string, field: 'type' | 'address', value: string) => {
        const currentAddresses = formData.addresses || [];
        onAddressesChange(currentAddresses.map(a => a.id === id ? { ...a, [field]: value } : a));
    };

    const handleRegionChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
        const region = e.target.value;
        // Update region
        handleChange(e);
        // Reset country if region changed (to avoid invalid state)
        // We manually trigger a change event for 'country'
        const countryEvent = {
            target: { name: 'country', value: '' }
        } as React.ChangeEvent<HTMLSelectElement>;
        handleChange(countryEvent);
    };

    const notifyFollowingSalesNoPermission = () => {
        if (canEditFollowingSalesField || readOnly) return;
        const now = Date.now();
        if (now - followingSalesNoticeRef.current < 1200) return;
        followingSalesNoticeRef.current = now;
        showNotification(t('customer.error.followingSalesEditPermission'), 'warning');
    };

    // Logo upload handlers
    const handleLogoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        // Validate file type
        const validTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/svg+xml'];
        if (!validTypes.includes(file.type)) {
            showError(t('drawer.profile.logo.error.invalidType'));
            return;
        }

        // Validate file size (2MB max)
        if (file.size > 2 * 1024 * 1024) {
            showError(t('drawer.profile.logo.error.maxSize'));
            return;
        }

        setUploadingLogo(true);
        try {
            // Convert to base64
            const reader = new FileReader();
            reader.onloadend = () => {
                const base64String = reader.result as string;
                // Update formData with base64 logo
                const logoEvent = {
                    target: { name: 'logo', value: base64String }
                } as React.ChangeEvent<HTMLInputElement>;
                handleChange(logoEvent);
                setUploadingLogo(false);
            };
            reader.onerror = () => {
                showError(t('drawer.profile.logo.error.readFailed'));
                setUploadingLogo(false);
            };
            reader.readAsDataURL(file);
        } catch (error) {
            console.error('Logo upload error:', error);
            showError(t('drawer.profile.logo.error.uploadFailed'));
            setUploadingLogo(false);
        } finally {
            if (logoInputRef.current) {
                logoInputRef.current.value = '';
            }
        }
    };

    const handleRemoveLogo = () => {
        const logoEvent = {
            target: { name: 'logo', value: '' }
        } as React.ChangeEvent<HTMLInputElement>;
        handleChange(logoEvent);
        setShowRemoveLogoDialog(false);
    };

    const availableCountries = formData.region ? REGION_COUNTRY_MAP[formData.region] || [] : [];
    const selectedFollowingSalesId = salesMembers.find(
        (member) => String(member.name || '').trim() === String(formData.followingSalesMember || '').trim()
    )?.id || null;

    const displayValue = (value: unknown) => {
        if (Array.isArray(value)) {
            const list = value.map(v => String(v || '').trim()).filter(Boolean);
            return list.length ? list.join(', ') : '-';
        }
        const text = String(value ?? '').trim();
        return text || '-';
    };
    const selectedProductLineIds = formData.productLineId ? [String(formData.productLineId)] : [];
    const selectedProductLineName = productLines.find((line) => String(line.id) === selectedProductLineIds[0])?.name || '';
    const unselectedLabel = (() => {
        const localized = t('common.unselected');
        return localized && localized !== 'common.unselected' ? localized : 'Unassigned';
    })();

    const ReadOnlyField: React.FC<{ label: string; value: string }> = ({ label, value }) => (
        <div className="space-y-1">
            <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{label}</div>
            <div className="text-sm text-gray-900 break-words">{value}</div>
        </div>
    );

    if (readOnly) {
        const agencyName = agencies.find(a => a.id === formData.agencyId)?.agencyName || '';
        return (
            <div className="p-6 space-y-5">
                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                    <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                        <Building2 size={16} /> {isAgency ? t('agency.details') : t('drawer.profile.companyDetails')}
                    </h3>
                    <div className="flex items-start gap-4">
                        <div className="w-16 h-16 rounded-lg border border-gray-200 bg-gray-50 overflow-hidden flex items-center justify-center shrink-0">
                            {formData.logo ? (
                                <img src={formData.logo} alt="Logo" className="w-full h-full object-contain p-1" />
                            ) : (
                                <ImageIcon className="text-gray-300" size={24} />
                            )}
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full">
                            <ReadOnlyField label={isAgency ? t('agency.field.name') : t('drawer.profile.companyName')} value={displayValue(isAgency ? (formData.agencyName || formData.companyName) : formData.companyName)} />
                            <ReadOnlyField label={t('drawer.profile.shortName')} value={displayValue(formData.shortName)} />
                            {isAgency ? (
                                <>
                                    <ReadOnlyField label={t('agency.table.type')} value={displayValue(formData.type)} />
                                    <ReadOnlyField label={t('agency.field.agentLevel')} value={displayValue(formData.agentLevel ? t(`agency.level.${formData.agentLevel}`) : '')} />
                                    <ReadOnlyField label={t('agency.field.partnership')} value={displayValue(formData.partnershipStatus ? t(`status.${formData.partnershipStatus}`) : '')} />
                                </>
                            ) : (
                                <>
                                    <ReadOnlyField label={t('drawer.profile.industry')} value={displayValue(formData.industry ? t(INDUSTRY_KEY_MAP[formData.industry] || formData.industry) : '')} />
                                    <ReadOnlyField label={t('drawer.profile.status')} value={displayValue(formData.status ? t(`status.${formData.status}`) : '')} />
                                    <ReadOnlyField label={t('drawer.profile.productLine') || 'Product Line'} value={displayValue(selectedProductLineName)} />
                                    <ReadOnlyField label={t('drawer.profile.taxId')} value={displayValue(formData.taxId)} />
                                    <ReadOnlyField label={t('drawer.profile.salesChannel')} value={displayValue(formData.salesChannel ? t(formData.salesChannel === 'Agency Factor' ? 'salesChannel.agency' : 'salesChannel.direct') : '')} />
                                    {formData.salesChannel === 'Agency Factor' && (
                                        <ReadOnlyField label={t('agency.title')} value={displayValue(agencyName)} />
                                    )}
                                </>
                            )}
                        </div>
                    </div>
                </div>

                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                    <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                        <Hash size={16} /> {t('drawer.profile.businessMetrics')}
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <ReadOnlyField label={t('drawer.profile.revenue')} value={displayValue(formData.annualRevenue)} />
                        <ReadOnlyField label={t('drawer.profile.employeeCount')} value={displayValue(formData.employeeCount)} />
                        <ReadOnlyField label={t('drawer.profile.followingSales') || 'Following Sales'} value={displayValue(formData.followingSalesMember)} />
                    </div>
                </div>

                {!isAgency && (
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                            <FileText size={16} /> {t('drawer.profile.importDetails')}
                        </h3>
                        <ReadOnlyField label={t('drawer.profile.importBackground')} value={displayValue(formData.importBackground)} />
                    </div>
                )}

                {!isAgency && (
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2">
                            <Globe size={16} /> {t('drawer.profile.contactInfo')}
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <ReadOnlyField label={t('drawer.profile.phone')} value={displayValue(formData.phoneNumber)} />
                            <ReadOnlyField label={t('drawer.profile.region')} value={displayValue(formData.region ? t(`region.${formData.region}`) : '')} />
                            <ReadOnlyField label={t('drawer.profile.country')} value={displayValue(formData.country ? t(`country.${formData.country}`) : '')} />
                            <ReadOnlyField label={t('drawer.profile.city')} value={displayValue(formData.city)} />
                            <ReadOnlyField label={t('drawer.profile.website')} value={displayValue(formData.website)} />
                            <ReadOnlyField label={t('drawer.profile.supplierPlatform')} value={displayValue(formData.supplierPlatform)} />
                        </div>
                        <div className="pt-2 border-t border-gray-100 space-y-2">
                            <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{t('drawer.profile.addresses')}</div>
                            {(formData.addresses || []).length === 0 ? (
                                <p className="text-sm text-gray-400 italic">{t('drawer.profile.addresses.empty')}</p>
                            ) : (
                                <div className="space-y-2">
                                    {(formData.addresses || []).map((addr) => (
                                        <div key={addr.id} className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-800">
                                            <span className="font-semibold mr-2">{t(`drawer.profile.addressType.${addr.type}`)}:</span>
                                            <span>{displayValue(addr.address)}</span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                )}

                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-2">
                    <label className="text-sm font-medium text-gray-700 flex items-center gap-2">
                        <Tag size={16} /> {t('drawer.profile.tags')}
                    </label>
                    <div className="flex flex-wrap gap-2 mt-1">
                        {tagInput.split(',').filter(t => t.trim()).length === 0 ? (
                            <span className="text-sm text-gray-400">-</span>
                        ) : (
                            tagInput.split(',').filter(t => t.trim()).map((tag, idx) => (
                                <span key={idx} className="px-2 py-1 bg-blue-50 text-blue-700 text-xs rounded-md border border-blue-100">
                                    {tag.trim()}
                                </span>
                            ))
                        )}
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="p-6">
            <form id="customer-form" onSubmit={handleSubmit} className="space-y-6">
                {/* Company / Agency Info */}
                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                    <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                        <Building2 size={16} /> {isAgency ? t('agency.details') : t('drawer.profile.companyDetails')}
                    </h3>

                    <div className="flex gap-6 items-start mb-4 pb-4 border-b border-gray-100">
                        {/* Logo Preview */}
                        <div className="relative group shrink-0">
                            <div className="w-24 h-24 rounded-lg border-2 border-dashed border-gray-300 flex items-center justify-center bg-gray-50 overflow-hidden">
                                {formData.logo ? (
                                    <img
                                        src={formData.logo}
                                        alt="Logo"
                                        className="w-full h-full object-contain p-1"
                                    />
                                ) : (
                                    <ImageIcon className="text-gray-300" size={32} />
                                )}
                            </div>

                            {/* Hidden File Input */}
                            <input
                                type="file"
                                ref={logoInputRef}
                                className="hidden"
                                accept="image/png, image/jpeg, image/jpg, image/svg+xml"
                                onChange={handleLogoSelect}
                                disabled={readOnly || uploadingLogo}
                            />
                        </div>

                        {/* Actions */}
                        <div className="space-y-2 pt-1">
                            <label className="text-sm font-medium text-gray-700 block">
                                {t('drawer.profile.logo')}
                            </label>

                            {!readOnly && (
                                <div className="flex gap-2">
                                    <button
                                        type="button"
                                        onClick={() => logoInputRef.current?.click()}
                                        disabled={uploadingLogo}
                                        className="px-3 py-1.5 bg-white border border-gray-300 rounded-md text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors flex items-center gap-2 shadow-sm"
                                    >
                                        <Upload size={14} />
                                        {uploadingLogo ? '...' : (formData.logo ? t('drawer.profile.logo.change') : t('drawer.profile.logo.upload'))}
                                    </button>

                                    {formData.logo && (
                                        <button
                                            type="button"
                                            onClick={() => setShowRemoveLogoDialog(true)}
                                            className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                                            title={t('drawer.profile.logo.remove')}
                                        >
                                            <Trash2 size={16} />
                                        </button>
                                    )}
                                </div>
                            )}
                            <p className="text-xs text-gray-500">
                                {t('drawer.profile.logo.hint')}
                            </p>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-2 col-span-2 md:col-span-1">
                            <label className="text-sm font-medium text-gray-700">
                                {isAgency ? `${t('agency.field.name')} *` : `${t('drawer.profile.companyName')} *`}
                            </label>
                            <input
                                required
                                name={isAgency ? "agencyName" : "companyName"}
                                value={isAgency ? (formData.agencyName || formData.companyName) : formData.companyName}
                                onChange={handleChange}
                                disabled={readOnly}
                                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-gray-50 disabled:text-gray-500"
                                placeholder={isAgency ? t('agency.placeholder.name') : t('drawer.profile.placeholder.companyName')}
                            />
                        </div>
                        <div className="space-y-2 col-span-2 md:col-span-1">
                            <label className="text-sm font-medium text-gray-700">{t('drawer.profile.shortName')}</label>
                            <input
                                name="shortName"
                                value={formData.shortName || ''}
                                onChange={handleChange}
                                disabled={readOnly}
                                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-gray-50 disabled:text-gray-500"
                                placeholder={t('drawer.profile.placeholder.shortName')}
                            />
                        </div>
                    </div>

                    {/* Agency Specific Fields */}
                    {isAgency ? (
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <label className="text-sm font-medium text-gray-700">{t('agency.table.type')}</label>
                                <div className="relative">
                                    <select
                                        name="type"
                                        value={formData.type || 'Organization'}
                                        onChange={handleChange}
                                        disabled={readOnly}
                                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white appearance-none pr-10 disabled:bg-gray-50 disabled:text-gray-500"
                                    >
                                        <option value="Organization">{t('agency.type.organization')}</option>
                                        <option value="Personal">{t('agency.type.personal')}</option>
                                    </select>
                                    <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                                </div>
                            </div>
                            <div className="space-y-2">
                                <label className="text-sm font-medium text-gray-700">{t('agency.field.agentLevel')}</label>
                                <div className="relative">
                                    <Award size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 z-10" />
                                    <select
                                        name="agentLevel"
                                        value={formData.agentLevel || 'Personal'}
                                        onChange={handleChange}
                                        disabled={readOnly}
                                        className="w-full pl-9 pr-10 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white appearance-none disabled:bg-gray-50 disabled:text-gray-500"
                                    >
                                        {AGENT_LEVELS.map(level => (
                                            <option key={level} value={level}>{t(`agency.level.${level}`)}</option>
                                        ))}
                                    </select>
                                    <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                                </div>
                            </div>
                            <div className="space-y-2">
                                <label className="text-sm font-medium text-gray-700">{t('agency.field.partnership')}</label>
                                <div className="relative">
                                    <select
                                        name="partnershipStatus"
                                        value={formData.partnershipStatus || 'Negotiating'}
                                        onChange={handleChange}
                                        disabled={readOnly}
                                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white appearance-none pr-10 disabled:bg-gray-50 disabled:text-gray-500"
                                    >
                                        <option value="Active">{t('status.Active')}</option>
                                        <option value="Negotiating">{t('agency.partnership.negotiating')}</option>
                                        <option value="Denied">{t('agency.partnership.denied')}</option>
                                    </select>
                                    <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                                </div>
                            </div>
                        </div>
                    ) : (
                        // Customer Fields
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <label className="text-sm font-medium text-gray-700">{t('drawer.profile.industry')}</label>
                                <div className="relative">
                                    <select
                                        name="industry"
                                        value={formData.industry}
                                        onChange={handleChange}
                                        disabled={readOnly}
                                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white appearance-none pr-10 disabled:bg-gray-50 disabled:text-gray-500"
                                    >
                                        <option value="">{t('drawer.profile.placeholder.selectIndustry')}</option>
                                        {INDUSTRY_OPTIONS.map((item) => (
                                            <option key={item} value={item}>{t(INDUSTRY_KEY_MAP[item] || item)}</option>
                                        ))}
                                    </select>
                                    <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                                </div>
                            </div>
                            <div className="space-y-2">
                                <label className="text-sm font-medium text-gray-700">{t('drawer.profile.status')}</label>
                                <div className="relative">
                                    <select
                                        name="status"
                                        value={formData.status}
                                        onChange={handleChange}
                                        disabled={readOnly}
                                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white appearance-none pr-10 disabled:bg-gray-50 disabled:text-gray-500"
                                    >
                                        {Object.values(CustomerStatus).map(status => (
                                            <option key={status} value={status}>{t(`status.${status}`)}</option>
                                        ))}
                                    </select>
                                    <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                                </div>
                            </div>
                            <div className="space-y-2">
                                <label className="text-sm font-medium text-gray-700">{t('drawer.profile.productLine')}</label>
                                <ProductLineMultiSelect
                                    productLines={productLines}
                                    selectedIds={selectedProductLineIds}
                                    onChange={(ids) => {
                                        const event = {
                                            target: { name: 'productLineId', value: ids[0] || '' }
                                        } as React.ChangeEvent<HTMLInputElement>;
                                        handleChange(event);
                                    }}
                                    disabled={readOnly}
                                    selectionMode="single"
                                    showLabel={false}
                                    label={t('drawer.profile.productLine')}
                                    placeholder={unselectedLabel}
                                />
                            </div>
                        </div>
                    )}

                    {!isAgency && (
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <label className="text-sm font-medium text-gray-700">{t('drawer.profile.taxId')}</label>
                                <div className="relative">
                                    <Hash size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                    <input
                                        name="taxId"
                                        value={formData.taxId || ''}
                                        onChange={handleChange}
                                        disabled={readOnly}
                                        className="w-full pl-9 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-gray-50 disabled:text-gray-500"
                                        placeholder={t('drawer.profile.placeholder.taxId')}
                                    />
                                </div>
                            </div>
                            <div className="space-y-2">
                                <label className="text-sm font-medium text-gray-700">{t('drawer.profile.salesChannel')}</label>
                                <div className="relative">
                                    <Store size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 z-10" />
                                    <select
                                        name="salesChannel"
                                        value={formData.salesChannel || 'Direct Selling'}
                                        onChange={handleChange}
                                        disabled={readOnly}
                                        className="w-full pl-9 pr-10 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white appearance-none disabled:bg-gray-50 disabled:text-gray-500"
                                    >
                                        <option value="Direct Selling">{t('salesChannel.direct')}</option>
                                        <option value="Agency Factor">{t('salesChannel.agency')}</option>
                                    </select>
                                    <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                                </div>
                            </div>

                            {formData.salesChannel === 'Agency Factor' && (
                                <div className="space-y-2 col-span-2">
                                    <label className="text-sm font-medium text-gray-700">{t('agency.title')}</label>
                                    <div className="relative">
                                        <Handshake size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 z-10" />
                                        <select
                                            name="agencyId"
                                            value={formData.agencyId || ''}
                                            onChange={handleChange}
                                            disabled={readOnly}
                                            className="w-full pl-9 pr-10 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white appearance-none disabled:bg-gray-50 disabled:text-gray-500"
                                        >
                                            <option value="">{t('agency.placeholder.select')}</option>
                                            {agencies.map(agency => (
                                                <option key={agency.id} value={agency.id}>
                                                    {agency.agencyName || agency.companyName} {agency.agentLevel ? `(${agency.agentLevel})` : ''}
                                                </option>
                                            ))}
                                        </select>
                                        <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* Business Info */}
                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                    <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                        <Hash size={16} /> {t('drawer.profile.businessMetrics')}
                    </h3>

                    <div className="grid grid-cols-2 gap-4">
                        {/* Revenue Input */}
                        <div className="space-y-2 col-span-2 md:col-span-1">
                            <label className="text-sm font-medium text-gray-700">{t('drawer.profile.revenue')}</label>
                            <div className="relative">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 font-bold">¥</span>
                                <input
                                    type="number"
                                    name="annualRevenue"
                                    value={formData.annualRevenue || ''}
                                    onChange={handleChange}
                                    disabled={readOnly}
                                    className="w-full pl-8 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-gray-50 disabled:text-gray-500"
                                    placeholder={t('drawer.profile.placeholder.revenue')}
                                />
                            </div>
                        </div>

                        <div className="space-y-2 col-span-2 md:col-span-1">
                            <label className="text-sm font-medium text-gray-700">{t('drawer.profile.employeeCount')}</label>
                            <input
                                type="number"
                                name="employeeCount"
                                value={formData.employeeCount || ''}
                                onChange={handleChange}
                                disabled={readOnly}
                                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-gray-50 disabled:text-gray-500"
                                placeholder={t('drawer.profile.placeholder.employeeCount')}
                            />
                        </div>

                        <div
                            className="space-y-2 col-span-2"
                            onMouseDown={notifyFollowingSalesNoPermission}
                            onFocusCapture={notifyFollowingSalesNoPermission}
                        >
                            <MemberSingleSelect
                                members={salesMembers}
                                selectedId={selectedFollowingSalesId}
                                onChange={(id) => {
                                    if (!canEditFollowingSalesField) return;
                                    const selectedName = salesMembers.find((member) => String(member.id) === String(id))?.name || '';
                                    const event = {
                                        target: { name: 'followingSalesMember', value: selectedName }
                                    } as React.ChangeEvent<HTMLInputElement>;
                                    handleChange(event);
                                }}
                                label={t('drawer.profile.followingSales') || 'Following Sales'}
                                placeholder={t('drawer.profile.placeholder.selectSalesMember') || 'Select Sales Member...'}
                                disabled={readOnly || !canEditFollowingSalesField}
                            />
                        </div>
                    </div>
                </div>

                {/* Import Info - Hide for Agency */}
                {!isAgency && (
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                            <FileText size={16} /> {t('drawer.profile.importDetails')}
                        </h3>

                        <div className="grid grid-cols-1 gap-4">
                            <div className="space-y-2">
                                <label className="text-sm font-medium text-gray-700">{t('drawer.profile.importBackground')}</label>
                                <input
                                    name="importBackground"
                                    value={formData.importBackground || ''}
                                    onChange={handleChange}
                                    disabled={readOnly}
                                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-gray-50 disabled:text-gray-500"
                                    placeholder={t('drawer.profile.placeholder.importBackground')}
                                />
                            </div>
                        </div>
                    </div>
                )}

                {/* Location & Web - Hide for Agency */}
                {!isAgency && (
                    <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-4">
                        <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2">
                            <Globe size={16} /> {t('drawer.profile.contactInfo')}
                        </h3>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-2 col-span-2">
                                <label className="text-sm font-medium text-gray-700">{t('drawer.profile.phone')}</label>
                                <div className="relative">
                                    <Phone size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                    <input
                                        name="phoneNumber"
                                        value={formData.phoneNumber || ''}
                                        onChange={handleChange}
                                        disabled={readOnly}
                                        className="w-full pl-9 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-gray-50 disabled:text-gray-500"
                                        placeholder={t('drawer.profile.placeholder.phone')}
                                    />
                                </div>
                            </div>

                            <div className="space-y-2">
                                <label className="text-sm font-medium text-gray-700">{t('drawer.profile.region')}</label>
                                <div className="relative">
                                    <select
                                        name="region"
                                        value={formData.region || ''}
                                        onChange={handleRegionChange}
                                        disabled={readOnly}
                                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white appearance-none pr-10 disabled:bg-gray-50 disabled:text-gray-500"
                                    >
                                        <option value="">{t('drawer.profile.placeholder.selectRegion')}</option>
                                        {Object.keys(REGION_COUNTRY_MAP).map((r) => (
                                            <option key={r} value={r}>{t(`region.${r}`) || r}</option>
                                        ))}
                                    </select>
                                    <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                                </div>
                            </div>

                            <div className="space-y-2">
                                <label className="text-sm font-medium text-gray-700">{t('drawer.profile.country')}</label>
                                <div className="relative">
                                    <select
                                        name="country"
                                        value={formData.country || ''}
                                        onChange={handleChange}
                                        disabled={!formData.region || readOnly}
                                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white appearance-none pr-10 disabled:bg-gray-100 disabled:text-gray-400"
                                    >
                                        <option value="">{formData.region ? t('drawer.profile.placeholder.selectCountry') : t('drawer.profile.placeholder.selectRegionFirst')}</option>
                                        {availableCountries.map((c) => (
                                            <option key={c} value={c}>{t(`country.${c}`) || c}</option>
                                        ))}
                                    </select>
                                    <ChevronDown size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                                </div>
                            </div>

                            <div className="space-y-2">
                                <label className="text-sm font-medium text-gray-700">{t('drawer.profile.city')}</label>
                                <input
                                    name="city"
                                    value={formData.city || ''}
                                    onChange={handleChange}
                                    disabled={readOnly}
                                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-gray-50 disabled:text-gray-500"
                                    placeholder={t('drawer.profile.city')}
                                />
                            </div>

                            <div className="space-y-2">
                                <label className="text-sm font-medium text-gray-700">{t('drawer.profile.website')}</label>
                                <div className="relative">
                                    <Globe size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                    <input
                                        name="website"
                                        value={formData.website || ''}
                                        onChange={handleChange}
                                        disabled={readOnly}
                                        className="w-full pl-9 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-gray-50 disabled:text-gray-500"
                                        placeholder={t('drawer.profile.placeholder.website')}
                                    />
                                </div>
                            </div>

                            <div className="space-y-2">
                                <label className="text-sm font-medium text-gray-700">{t('drawer.profile.supplierPlatform')}</label>
                                <div className="relative">
                                    <Link size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                    <input
                                        name="supplierPlatform"
                                        value={formData.supplierPlatform || ''}
                                        onChange={handleChange}
                                        disabled={readOnly}
                                        className="w-full pl-9 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-gray-50 disabled:text-gray-500"
                                        placeholder={t('drawer.profile.placeholder.supplierPlatform')}
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Multiple Addresses Section */}
                        <div className="space-y-3 pt-2 border-t border-gray-100">
                            <div className="flex justify-between items-center">
                                <label className="text-sm font-medium text-gray-700 flex items-center gap-2">
                                    <MapPin size={16} /> {t('drawer.profile.addresses')}
                                </label>
                                {!readOnly && (
                                    <button type="button" onClick={handleAddAddress} className="text-blue-600 hover:text-blue-700 text-xs font-medium flex items-center gap-1">
                                        <Plus size={14} /> {t('drawer.profile.addresses.add')}
                                    </button>
                                )}
                            </div>

                            {(formData.addresses || []).length === 0 && (
                                <p className="text-xs text-gray-400 italic">{t('drawer.profile.addresses.empty')}</p>
                            )}

                            {(formData.addresses || []).map((addr) => (
                                <div key={addr.id} className="flex gap-2 items-start">
                                    <div className="w-1/3 relative">
                                        <select
                                            value={addr.type}
                                            onChange={(e) => handleAddressChange(addr.id, 'type', e.target.value)}
                                            disabled={readOnly}
                                            className="w-full px-2 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white text-xs appearance-none pr-6 disabled:bg-gray-50 disabled:text-gray-500"
                                        >
                                            {ADDRESS_TYPES.map((addressType) => (
                                                <option key={addressType} value={addressType}>{t(`drawer.profile.addressType.${addressType}`)}</option>
                                            ))}
                                        </select>
                                        <ChevronDown size={12} className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                                    </div>
                                    <input
                                        value={addr.address}
                                        onChange={(e) => handleAddressChange(addr.id, 'address', e.target.value)}
                                        disabled={readOnly}
                                        placeholder={t('drawer.profile.addresses.fullAddress')}
                                        className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none text-sm disabled:bg-gray-50 disabled:text-gray-500"
                                    />
                                    {!readOnly && (
                                        <button
                                            type="button"
                                            onClick={() => handleRemoveAddress(addr.id)}
                                            className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                                        >
                                            <Trash2 size={16} />
                                        </button>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* Tags */}
                <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm space-y-2">
                    <label className="text-sm font-medium text-gray-700 flex items-center gap-2">
                        <Tag size={16} /> {t('drawer.profile.tags')}
                    </label>
                    <input
                        value={tagInput}
                        onChange={(e) => setTagInput(e.target.value)}
                        disabled={readOnly}
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-gray-50 disabled:text-gray-500"
                        placeholder={t('drawer.profile.placeholder.tags')}
                    />
                    <div className="flex flex-wrap gap-2 mt-2">
                        {tagInput.split(',').filter(t => t.trim()).map((tag, idx) => (
                            <span key={idx} className="px-2 py-1 bg-blue-50 text-blue-600 text-xs rounded-md border border-blue-100">
                                {tag.trim()}
                            </span>
                        ))}
                    </div>
                </div>
            </form>

            {/* Remove Logo Confirmation */}
            <ConfirmDialog
                isOpen={showRemoveLogoDialog}
                title={t('drawer.profile.logo.remove')}
                message={t('dialog.confirmDelete.message')}
                onConfirm={handleRemoveLogo}
                onCancel={() => setShowRemoveLogoDialog(false)}
                variant="danger"
                confirmText={t('common.delete')}
                cancelText={t('common.cancel')}
            />

            {/* Error Dialog */}
            <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
        </div>
    );
};

export default CustomerDrawerProfile;
