import React, { useEffect, useState } from 'react';
import { Save, Database } from 'lucide-react';
import { Customer, ProductLine, DeploymentResource } from '../../types';
import { useLanguage } from '../../contexts/useLanguage';
import StandardDrawer from '../uicontrols/StandardDrawer';

interface DeploymentResourceDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (payload: Partial<DeploymentResource>) => Promise<void>;
    initialData?: Partial<DeploymentResource> | null;
    customers: Customer[];
    productLines: ProductLine[];
}

const CATEGORY_OPTIONS = [
    { value: 'Server Resources', key: 'project.deployment.resourceCategory.serverResources' },
    { value: 'Network Ports', key: 'project.deployment.resourceCategory.networkPorts' },
    { value: 'Domain', key: 'project.deployment.resourceCategory.domain' },
    { value: 'Storage', key: 'project.deployment.resourceCategory.storage' },
    { value: 'Middleware', key: 'project.deployment.resourceCategory.middleware' },
    { value: 'Other', key: 'common.other' }
];
const TYPE_OPTIONS = [
    { value: 'ECS', key: 'project.deployment.resourceType.ecs' },
    { value: 'MySQL', key: 'project.deployment.resourceType.mysql' },
    { value: 'IMM', key: 'project.deployment.resourceType.imm' },
    { value: 'Redis', key: 'project.deployment.resourceType.redis' },
    { value: 'RocketMQ', key: 'project.deployment.resourceType.rocketmq' },
    { value: 'OSS', key: 'project.deployment.resourceType.oss' },
    { value: 'ARMS', key: 'project.deployment.resourceType.arms' },
    { value: 'SLS', key: 'project.deployment.resourceType.sls' },
    { value: 'HTTP', key: 'project.deployment.resourceType.http' },
    { value: 'HTTPS', key: 'project.deployment.resourceType.https' },
    { value: 'SSH', key: 'project.deployment.resourceType.ssh' },
    { value: 'DNS', key: 'project.deployment.resourceType.dns' },
    { value: 'Other', key: 'common.other' }
];

const DeploymentResourceDrawer: React.FC<DeploymentResourceDrawerProps> = ({
    isOpen,
    onClose,
    onSave,
    initialData,
    customers,
    productLines
}) => {
    const { t } = useLanguage();
    const [isSaving, setIsSaving] = useState(false);
    const [formData, setFormData] = useState({
        customerId: '',
        productLineId: '',
        environment: 'Customer_IDC' as 'Customer_IDC' | 'Dsphere_Cloud',
        resourceCategory: 'Server Resources',
        requiredLevel: 'Required' as 'Required' | 'Optional',
        categoryPurpose: '',
        resourceType: '',
        quantity: '',
        configuration: '',
        usageDescription: ''
    });

    useEffect(() => {
        if (!isOpen) return;
        setFormData({
            customerId: initialData?.customerId || (customers[0]?.id || ''),
            productLineId: initialData?.productLineId || '',
            environment: (initialData?.environment as 'Customer_IDC' | 'Dsphere_Cloud') || 'Customer_IDC',
            resourceCategory: initialData?.resourceCategory || 'Server Resources',
            requiredLevel: (initialData?.requiredLevel as 'Required' | 'Optional') || 'Required',
            categoryPurpose: initialData?.categoryPurpose || '',
            resourceType: initialData?.resourceType || '',
            quantity: initialData?.quantity || '',
            configuration: initialData?.configuration || '',
            usageDescription: initialData?.usageDescription || ''
        });
    }, [isOpen, initialData, customers]);

    const handleSubmit = async () => {
        const resolvedCustomerId = formData.customerId || customers[0]?.id || '';
        if (!resolvedCustomerId || !formData.productLineId || !formData.resourceType) return;
        setIsSaving(true);
        try {
            await onSave({
                ...formData,
                customerId: resolvedCustomerId
            });
            onClose();
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <StandardDrawer
            isOpen={isOpen}
            onClose={onClose}
            title={`${initialData?.id ? (t('common.edit') || 'Edit') : (t('common.new') || 'New')} ${t('project.deployment.resource') || 'Resource'}`}
            headerIcon={<Database size={20} />}
            widthClass="w-full max-w-2xl"
            footerRightActions={[
                { id: 'cancel', label: t('common.cancel'), onClick: onClose, variant: 'secondary' },
                {
                    id: 'save',
                    label: isSaving ? t('common.saving') : t('common.save'),
                    onClick: handleSubmit,
                    variant: 'primary',
                    disabled: isSaving || !formData.productLineId || !formData.resourceType,
                    icon: <Save size={16} />,
                },
            ]}
        >
                <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('project.checklist.productLines') || 'Product Line'} *</label>
                            <select
                                value={formData.productLineId}
                                onChange={(e) => setFormData((prev) => ({ ...prev, productLineId: e.target.value }))}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
                            >
                                <option value="">{t('common.select') || 'Select'}</option>
                                {productLines.map((line) => (
                                    <option key={line.id} value={line.id}>{line.name}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('project.deployment.environment') || 'Environment'} *</label>
                            <select
                                value={formData.environment}
                                onChange={(e) => setFormData((prev) => ({ ...prev, environment: e.target.value as 'Customer_IDC' | 'Dsphere_Cloud' }))}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
                            >
                                <option value="Customer_IDC">{t('project.deployment.environment.customerIdc') || 'Customer IDC'}</option>
                                <option value="Dsphere_Cloud">{t('project.deployment.environment.dsphereCloud') || 'Dsphere Cloud'}</option>
                            </select>
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('project.deployment.resourceCategory') || 'Resource Category'} *</label>
                            <select
                                value={formData.resourceCategory}
                                onChange={(e) => setFormData((prev) => ({ ...prev, resourceCategory: e.target.value }))}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
                            >
                                {CATEGORY_OPTIONS.map((item) => (
                                    <option key={item.value} value={item.value}>{t(item.key) || item.value}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('project.deployment.requiredOptional') || 'Required / Optional'} *</label>
                            <select
                                value={formData.requiredLevel}
                                onChange={(e) => setFormData((prev) => ({ ...prev, requiredLevel: e.target.value as 'Required' | 'Optional' }))}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
                            >
                                <option value="Required">{t('project.deployment.required') || 'Required'}</option>
                                <option value="Optional">{t('project.deployment.optional') || 'Optional'}</option>
                            </select>
                        </div>
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('project.deployment.categoryPurpose') || 'Category Purpose'}</label>
                        <textarea
                            rows={2}
                            value={formData.categoryPurpose}
                            onChange={(e) => setFormData((prev) => ({ ...prev, categoryPurpose: e.target.value }))}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('project.deployment.resourceType') || 'Resource Type'} *</label>
                            <select
                                value={formData.resourceType}
                                onChange={(e) => setFormData((prev) => ({ ...prev, resourceType: e.target.value }))}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
                            >
                                <option value="">{t('common.select') || 'Select'}</option>
                                {TYPE_OPTIONS.map((item) => (
                                    <option key={item.value} value={item.value}>{t(item.key) || item.value}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">{t('project.deployment.quantity') || 'Quantity'}</label>
                            <input
                                value={formData.quantity}
                                onChange={(e) => setFormData((prev) => ({ ...prev, quantity: e.target.value }))}
                                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('project.deployment.configuration') || 'Configuration'}</label>
                        <textarea
                            rows={3}
                            value={formData.configuration}
                            onChange={(e) => setFormData((prev) => ({ ...prev, configuration: e.target.value }))}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                        />
                    </div>

                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">{t('project.deployment.usageDescription') || 'Usage Description'}</label>
                        <textarea
                            rows={3}
                            value={formData.usageDescription}
                            onChange={(e) => setFormData((prev) => ({ ...prev, usageDescription: e.target.value }))}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                        />
                    </div>
                </div>
        </StandardDrawer>
    );
};

export default DeploymentResourceDrawer;
