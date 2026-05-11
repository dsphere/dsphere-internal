
import React, { useState, useEffect, useRef } from 'react';
import { Contact, CustomerDirectoryMember } from '../../types';
import { Save, User, Briefcase, Mail, Phone, MessageSquare, ChevronDown } from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import { hasApiPermission } from '../../utils/accessControl';
import MemberSingleSelect from '../uicontrols/MemberSingleSelect';
import StandardDrawer from '../uicontrols/StandardDrawer';

interface ContactDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    customerId: string;
    initialContact?: Contact | null;
    onSave: (contact: Contact) => void;
    isAgencyView?: boolean;
}

const ContactDrawer: React.FC<ContactDrawerProps> = ({
    isOpen,
    onClose,
    customerId,
    initialContact,
    onSave,
    isAgencyView = false
}) => {
    const { t } = useLanguage();
    const { user } = useAuth();
    const canEditCustomers = hasApiPermission(user, 'CUSTOMERS', 'EDIT');

    const [formData, setFormData] = useState<Partial<Contact>>({
        name: '',
        gender: 'Male',
        role: '',
        email: '',
        phone: '',
        followingMember: '',
        communicationChannel: ''
    });

    const [isSaving, setIsSaving] = useState(false);
    const [availableChannels, setAvailableChannels] = useState<string[]>([]);
    const [availableMembers, setAvailableMembers] = useState<CustomerDirectoryMember[]>([]);

    // Track open state to reset form
    const prevIsOpen = useRef(isOpen);

    const PREDEFINED_ROLES = [
        'Security Team',
        'Purchase Team',
        'Business Team',
        'Legal Team',
        'Finance Team',
        'IT Team'
    ];

    const ROLE_KEY_MAP: Record<string, string> = {
        'Security Team': 'role.securityTeam',
        'Purchase Team': 'role.purchaseTeam',
        'Business Team': 'role.businessTeam',
        'Legal Team': 'role.legalTeam',
        'Finance Team': 'role.financeTeam',
        'IT Team': 'role.itTeam'
    };

    useEffect(() => {
        const loadDropdowns = async () => {
            try {
                const channels = await api.getCommunicationChannels();
                const members = await api.getCustomerDirectoryMembers();
                setAvailableChannels(channels);
                setAvailableMembers(members);
            } catch (e) {
                console.error("Failed to load dropdown options", e);
            }
        };

        if (isOpen) {
            loadDropdowns();
        }
    }, [isOpen]);

    useEffect(() => {
        if (isOpen && !prevIsOpen.current) {
            if (initialContact) {
                setFormData({ ...initialContact });
            } else {
                setFormData({
                    name: '',
                    gender: 'Male',
                    role: '',
                    email: '',
                    phone: '',
                    followingMember: '',
                    communicationChannel: ''
                });
            }
        } else if (isOpen && initialContact && initialContact.id !== formData.id) {
            setFormData({ ...initialContact });
        }
        prevIsOpen.current = isOpen;
    }, [isOpen, initialContact]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSaving(true);
        try {
            let resultContact: Contact;

            if (initialContact?.id) {
                // Update
                const payload = { ...formData, id: initialContact.id } as Contact;
                if (!canEditCustomers) {
                    delete (payload as Partial<Contact>).followingMember;
                }
                if (isAgencyView) {
                    await api.updateAgencyContact(payload);
                } else {
                    await api.updateContact(payload);
                }
                resultContact = payload;
            } else {
                // Create
                const payload = { ...formData } as Omit<Contact, 'id'>;
                if (!canEditCustomers) {
                    delete (payload as Partial<Omit<Contact, 'id'>>).followingMember;
                }
                if (isAgencyView) {
                    resultContact = await api.addAgencyContact(customerId, payload);
                } else {
                    resultContact = await api.addContact(customerId, payload);
                }
            }

            onSave(resultContact);
            onClose();
        } catch (error) {
            console.error("Failed to save contact", error);
        } finally {
            setIsSaving(false);
        }
    };

    const isEdit = !!initialContact;

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={isEdit ? t('drawer.contacts.title.edit') : t('drawer.contacts.title.add')}
            widthClass="w-full md:w-[600px]"
            footerRightActions={[
                {
                    id: 'cancel',
                    label: t('common.cancel'),
                    onClick: onClose,
                    variant: 'secondary',
                },
                {
                    id: 'save',
                    label: t('common.save'),
                    onClick: () => {
                        const form = document.getElementById('contact-form') as HTMLFormElement | null;
                        form?.requestSubmit();
                    },
                    disabled: isSaving,
                    icon: isSaving
                        ? <span className="animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent" />
                        : <Save size={18} />,
                    variant: 'primary',
                },
            ]}
        >
            <form id="contact-form" onSubmit={handleSubmit} className="space-y-6">
                <div className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('drawer.contacts.name')}</label>
                            <div className="relative">
                                <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                <input
                                    required
                                    value={formData.name || ''}
                                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                                    className="w-full pl-10 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                    placeholder="Full Name"
                                />
                            </div>
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('drawer.contacts.role')}</label>
                            <div className="relative">
                                <Briefcase size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none z-10" />
                                <select
                                    value={formData.role || ''}
                                    onChange={e => setFormData({ ...formData, role: e.target.value })}
                                    className="w-full pl-10 pr-10 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white appearance-none cursor-pointer"
                                >
                                    <option value="">Select Role...</option>
                                    {PREDEFINED_ROLES.map(role => (
                                        <option key={role} value={role}>{t(ROLE_KEY_MAP[role] || role)}</option>
                                    ))}
                                    {formData.role && !PREDEFINED_ROLES.includes(formData.role) && (
                                        <option value={formData.role}>{formData.role}</option>
                                    )}
                                </select>
                                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                            </div>
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('drawer.contacts.gender')}</label>
                            <div className="relative">
                                <select
                                    value={formData.gender || 'Male'}
                                    onChange={e => setFormData({ ...formData, gender: e.target.value as 'Male' | 'Female' })}
                                    className="w-full px-3 py-2 pr-10 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white appearance-none cursor-pointer"
                                >
                                    <option value="Male">{t('drawer.contacts.gender.male')}</option>
                                    <option value="Female">{t('drawer.contacts.gender.female')}</option>
                                </select>
                                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                            </div>
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('drawer.contacts.email')}</label>
                            <div className="relative">
                                <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                <input
                                    type="email"
                                    value={formData.email || ''}
                                    onChange={e => setFormData({ ...formData, email: e.target.value })}
                                    className="w-full pl-10 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                    placeholder="email@company.com"
                                />
                            </div>
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('drawer.contacts.phone')}</label>
                            <div className="relative">
                                <Phone size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                <input
                                    type="tel"
                                    value={formData.phone || ''}
                                    onChange={e => setFormData({ ...formData, phone: e.target.value })}
                                    className="w-full pl-10 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                                    placeholder="+1..."
                                />
                            </div>
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('drawer.contacts.channel')}</label>
                            <div className="relative">
                                <MessageSquare size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 z-10" />
                                <select
                                    value={formData.communicationChannel || ''}
                                    onChange={e => setFormData({ ...formData, communicationChannel: e.target.value })}
                                    className="w-full pl-10 pr-10 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white appearance-none cursor-pointer"
                                >
                                    <option value="">Select Channel...</option>
                                    {availableChannels.map(c => (
                                        <option key={c} value={c}>{c}</option>
                                    ))}
                                </select>
                                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                            </div>
                        </div>
                    </div>

                    <div>
                        {canEditCustomers ? (
                            <MemberSingleSelect
                                members={availableMembers}
                                selectedId={availableMembers.find(m => m.name === formData.followingMember)?.id || null}
                                onChange={(id) => {
                                    const selectedMember = availableMembers.find(m => m.id === id);
                                    setFormData({ ...formData, followingMember: selectedMember?.name || '' });
                                }}
                                label={t('drawer.contacts.followingMember')}
                                placeholder="Select Member..."
                                allowClear={true}
                            />
                        ) : (
                            <div>
                                <label className="block text-xs font-medium text-gray-500 uppercase mb-1">{t('drawer.contacts.followingMember')}</label>
                                <div className="px-3 py-2 rounded-lg border border-gray-200 bg-gray-50 text-sm text-gray-600">
                                    {formData.followingMember || '-'}
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </form>
        </StandardDrawer>
    );
};

export default ContactDrawer;
