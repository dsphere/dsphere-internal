import { useState } from 'react';
import { QAEnvironment, QAEnvironmentAccount } from '../../../types';

const INITIAL_ENVIRONMENT_FORM: Partial<QAEnvironment> = {
    name: '',
    type: 'dsphere workspace',
    address: '',
    status: 'usable',
    description: ''
};

const INITIAL_ACCOUNT_FORM: Partial<QAEnvironmentAccount> = {
    environmentId: '',
    accountName: '',
    accountPassword: '',
    description: ''
};

export const useQAEnvironmentAccountForms = () => {
    const [isEnvironmentDrawerOpen, setIsEnvironmentDrawerOpen] = useState(false);
    const [isAccountDrawerOpen, setIsAccountDrawerOpen] = useState(false);
    const [editingEnvironmentId, setEditingEnvironmentId] = useState<string | null>(null);
    const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
    const [isAccountPasswordVisible, setIsAccountPasswordVisible] = useState(false);
    const [environmentForm, setEnvironmentForm] = useState<Partial<QAEnvironment>>(INITIAL_ENVIRONMENT_FORM);
    const [accountForm, setAccountForm] = useState<Partial<QAEnvironmentAccount>>(INITIAL_ACCOUNT_FORM);

    const resetEnvironmentForm = () => setEnvironmentForm(INITIAL_ENVIRONMENT_FORM);
    const resetAccountForm = () => setAccountForm(INITIAL_ACCOUNT_FORM);

    const openCreateEnvironmentDrawer = () => {
        setEditingEnvironmentId(null);
        resetEnvironmentForm();
        setIsEnvironmentDrawerOpen(true);
    };

    const openEditEnvironmentDrawer = (item: QAEnvironment) => {
        setEditingEnvironmentId(item.id);
        setEnvironmentForm({
            name: item.name,
            type: item.type,
            address: item.address || '',
            status: item.status,
            description: item.description || ''
        });
        setIsEnvironmentDrawerOpen(true);
    };

    const openCreateAccountDrawer = () => {
        setEditingAccountId(null);
        resetAccountForm();
        setIsAccountPasswordVisible(false);
        setIsAccountDrawerOpen(true);
    };

    const openEditAccountDrawer = (item: QAEnvironmentAccount) => {
        setEditingAccountId(item.id);
        setAccountForm({
            environmentId: item.environmentId,
            accountName: item.accountName,
            accountPassword: item.accountPassword || '',
            description: item.description || ''
        });
        setIsAccountPasswordVisible(false);
        setIsAccountDrawerOpen(true);
    };

    return {
        isEnvironmentDrawerOpen,
        setIsEnvironmentDrawerOpen,
        isAccountDrawerOpen,
        setIsAccountDrawerOpen,
        editingEnvironmentId,
        setEditingEnvironmentId,
        editingAccountId,
        setEditingAccountId,
        isAccountPasswordVisible,
        setIsAccountPasswordVisible,
        environmentForm,
        setEnvironmentForm,
        accountForm,
        setAccountForm,
        resetEnvironmentForm,
        resetAccountForm,
        openCreateEnvironmentDrawer,
        openEditEnvironmentDrawer,
        openCreateAccountDrawer,
        openEditAccountDrawer
    };
};
