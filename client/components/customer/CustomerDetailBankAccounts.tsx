
import React from 'react';
import { BankAccount } from '../../types';
import { Wallet, Building } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';

interface CustomerDetailBankAccountsProps {
  bankAccounts: BankAccount[];
}

const CustomerDetailBankAccounts: React.FC<CustomerDetailBankAccountsProps> = ({ bankAccounts }) => {
  const { t } = useLanguage();

  if (!bankAccounts || bankAccounts.length === 0) {
    return (
      <div className="p-12 text-center text-gray-500 flex flex-col items-center justify-center h-full">
        <Wallet size={32} className="text-gray-300 mb-2" />
        <p>{t('drawer.banking.empty')}</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {bankAccounts.map((account) => (
        <div key={account.id} className="bg-white p-5 rounded-xl border border-gray-200 shadow-sm flex items-start gap-4 hover:shadow-md transition-shadow">
            <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold shrink-0 border border-emerald-100">
                <Building size={20} />
            </div>
            <div className="flex-1 overflow-hidden">
                <div className="flex justify-between items-start">
                    <h4 className="font-bold text-gray-800 text-lg truncate pr-2">{account.bankName}</h4>
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold bg-emerald-100 text-emerald-700 border border-emerald-200">
                        {account.currency}
                    </span>
                </div>
                <p className="text-sm text-gray-500 mb-4">{account.accountName}</p>
                
                <div className="space-y-2 text-sm">
                    <div className="flex items-center justify-between p-2 bg-gray-50 rounded-lg border border-gray-100">
                        <span className="text-gray-500 text-xs uppercase tracking-wider font-semibold">Account #</span>
                        <span className="font-mono font-medium text-gray-800">{account.accountNumber}</span>
                    </div>
                    
                    {(account.swiftCode || account.routingNumber) && (
                        <div className="grid grid-cols-2 gap-2 pt-1">
                            {account.swiftCode && (
                                <div className="flex flex-col">
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold">SWIFT / BIC</span>
                                    <span className="font-mono text-gray-600 text-xs">{account.swiftCode}</span>
                                </div>
                            )}
                            {account.routingNumber && (
                                <div className="flex flex-col">
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold">Routing</span>
                                    <span className="font-mono text-gray-600 text-xs">{account.routingNumber}</span>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
      ))}
    </div>
  );
};

export default CustomerDetailBankAccounts;
