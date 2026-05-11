
import React, { useState } from 'react';
import { BankAccount } from '../../types';
import { Plus, X, Save, Edit2, Wallet, CreditCard, Building, ChevronDown } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';

interface CustomerDrawerBankAccountsProps {
  bankAccounts?: BankAccount[];
  onAddAccount?: (account: Omit<BankAccount, 'id'>) => Promise<void>;
  onUpdateAccount?: (account: BankAccount) => Promise<void>;
  readOnly?: boolean;
}

const CustomerDrawerBankAccounts: React.FC<CustomerDrawerBankAccountsProps> = ({ bankAccounts = [], onAddAccount, onUpdateAccount, readOnly = false }) => {
  const { t } = useLanguage();
  const [isEditing, setIsEditing] = useState(false);
  const [editMode, setEditMode] = useState<'CREATE' | 'UPDATE'>('CREATE');
  const [currentAccount, setCurrentAccount] = useState<Partial<BankAccount>>({});
  const [isSaving, setIsSaving] = useState(false);

  const handleCreateNew = () => {
    setCurrentAccount({
      bankName: '',
      accountName: '',
      accountNumber: '',
      routingNumber: '',
      swiftCode: '',
      currency: 'USD'
    });
    setEditMode('CREATE');
    setIsEditing(true);
  };

  const handleEdit = (account: BankAccount) => {
    setCurrentAccount({ ...account });
    setEditMode('UPDATE');
    setIsEditing(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      if (editMode === 'CREATE' && onAddAccount) {
        await onAddAccount(currentAccount as Omit<BankAccount, 'id'>);
      } else if (editMode === 'UPDATE' && onUpdateAccount && currentAccount.id) {
        await onUpdateAccount(currentAccount as BankAccount);
      }
      setIsEditing(false);
    } catch (error) {
      console.error(error);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="p-6 space-y-4">
      {/* Add Button */}
      {!readOnly && !isEditing && onAddAccount && (
         <button 
           onClick={handleCreateNew}
           className="w-full py-3 border-2 border-dashed border-gray-300 rounded-xl text-gray-500 hover:border-blue-400 hover:text-blue-500 transition-colors flex items-center justify-center gap-2 font-medium"
         >
           <Plus size={18} /> {t('drawer.banking.addNew')}
         </button>
      )}

      {/* Form */}
      {!readOnly && isEditing && (
        <div className="bg-gray-50 p-4 rounded-xl border border-blue-200 animate-fade-in">
           <div className="flex justify-between items-center mb-3">
             <h4 className="font-semibold text-gray-800">{editMode === 'CREATE' ? t('drawer.banking.title.add') : t('drawer.banking.title.edit')}</h4>
             <button onClick={() => setIsEditing(false)} className="text-gray-400 hover:text-gray-600">
               <X size={18} />
             </button>
           </div>
           
           <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="text-xs font-medium text-gray-500 uppercase">{t('drawer.banking.bankName')}</label>
                <div className="relative">
                   <Building size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/>
                   <input 
                     required
                     value={currentAccount.bankName || ''}
                     onChange={e => setCurrentAccount({...currentAccount, bankName: e.target.value})}
                     className="w-full pl-8 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" 
                     placeholder="e.g. Chase Bank"
                   />
                </div>
              </div>

              <div>
                <label className="text-xs font-medium text-gray-500 uppercase">{t('drawer.banking.accountName')}</label>
                <input 
                    value={currentAccount.accountName || ''}
                    onChange={e => setCurrentAccount({...currentAccount, accountName: e.target.value})}
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" 
                    placeholder="e.g. Operating Account"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                 <div>
                    <label className="text-xs font-medium text-gray-500 uppercase">{t('drawer.banking.accountNumber')}</label>
                    <div className="relative">
                       <CreditCard size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/>
                       <input 
                         value={currentAccount.accountNumber || ''}
                         onChange={e => setCurrentAccount({...currentAccount, accountNumber: e.target.value})}
                         className="w-full pl-8 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" 
                         placeholder="1234567890"
                       />
                    </div>
                 </div>
                 <div>
                    <label className="text-xs font-medium text-gray-500 uppercase">{t('drawer.banking.currency')}</label>
                    <div className="relative">
                        <select
                            value={currentAccount.currency || 'USD'}
                            onChange={e => setCurrentAccount({...currentAccount, currency: e.target.value})}
                            className="w-full px-3 py-2 pr-10 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white appearance-none"
                        >
                            <option value="USD">USD ($)</option>
                            <option value="EUR">EUR (€)</option>
                            <option value="GBP">GBP (£)</option>
                            <option value="CAD">CAD ($)</option>
                            <option value="CNY">CNY (¥)</option>
                        </select>
                        <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                    </div>
                 </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                    <label className="text-xs font-medium text-gray-500 uppercase">{t('drawer.banking.routing')}</label>
                    <input 
                        value={currentAccount.routingNumber || ''}
                        onChange={e => setCurrentAccount({...currentAccount, routingNumber: e.target.value})}
                        className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" 
                        placeholder="Optional"
                    />
                </div>
                <div>
                    <label className="text-xs font-medium text-gray-500 uppercase">{t('drawer.banking.swift')}</label>
                    <input 
                        value={currentAccount.swiftCode || ''}
                        onChange={e => setCurrentAccount({...currentAccount, swiftCode: e.target.value})}
                        className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none" 
                        placeholder="Optional"
                    />
                </div>
              </div>
              
              <div className="pt-2 flex justify-end gap-2">
                <button 
                  type="button" 
                  onClick={() => setIsEditing(false)}
                  className="px-3 py-1.5 text-sm text-gray-600 hover:bg-gray-200 rounded-lg"
                >
                  {t('common.cancel')}
                </button>
                <button 
                  type="submit" 
                  disabled={isSaving}
                  className="px-4 py-1.5 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center gap-2 disabled:opacity-50"
                >
                  {isSaving ? 'Saving...' : <><Save size={14}/> {t('drawer.banking.save')}</>}
                </button>
              </div>
           </form>
        </div>
      )}

      {/* List */}
      {bankAccounts.length === 0 && !isEditing ? (
        <div className="text-center py-10 bg-white rounded-xl border border-dashed border-gray-300">
          <p className="text-gray-500">{t('drawer.banking.empty')}</p>
        </div>
      ) : (
        <div className="grid gap-3">
             {bankAccounts.map((account) => (
                <div key={account.id} className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm relative group">
                    {!readOnly && (
                    <button 
                        onClick={() => handleEdit(account)}
                        className="absolute top-4 right-4 text-gray-400 hover:text-blue-600 opacity-0 group-hover:opacity-100 transition-all"
                    >
                        <Edit2 size={16} />
                    </button>
                    )}
                    <div className="flex items-start gap-4">
                        <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center font-bold shrink-0">
                             <Wallet size={20} />
                        </div>
                        <div>
                            <h4 className="font-semibold text-gray-800">{account.bankName}</h4>
                            <p className="text-sm text-gray-500 mb-1">{account.accountName}</p>
                            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600 font-mono">
                                <span>Acc: {account.accountNumber}</span>
                                {account.routingNumber && <span>Routing: {account.routingNumber}</span>}
                                {account.swiftCode && <span>SWIFT: {account.swiftCode}</span>}
                            </div>
                            <span className="inline-block mt-2 px-2 py-0.5 bg-gray-100 text-gray-600 text-xs rounded border border-gray-200 font-medium">
                                {account.currency}
                            </span>
                        </div>
                    </div>
                </div>
            ))}
        </div>
      )}
    </div>
  );
};

export default CustomerDrawerBankAccounts;
