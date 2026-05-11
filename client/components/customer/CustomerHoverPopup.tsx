
import React from 'react';
import { Customer } from '../../types';
import { MapPin, Globe, User } from 'lucide-react';

interface CustomerHoverPopupProps {
  customer: Customer | null;
  position: { x: number; y: number } | null;
}

const CustomerHoverPopup: React.FC<CustomerHoverPopupProps> = ({ customer, position }) => {
  if (!customer || !position) return null;

  const getLocationDisplay = (c: Customer) => {
    const parts = [];
    if (c.region) parts.push(c.region);
    if (c.city) parts.push(c.city);
    return parts.join(' - ') || c.location || '-';
  };

  return (
    <div
      className="fixed z-50 bg-white rounded-lg shadow-xl border border-gray-200 p-4 w-72 animate-fade-in pointer-events-none"
      style={{ top: position.y, left: position.x }}
    >
      <div className="flex items-center gap-3 mb-3 border-b border-gray-100 pb-2">
        {customer.logo ? (
          <img src={customer.logo} alt="" className="w-10 h-10 rounded border border-gray-100 object-cover" />
        ) : (
          <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center text-blue-600 font-bold">
            {(customer.companyName || '?').charAt(0).toUpperCase()}
          </div>
        )}
        <div>
          <h4 className="font-bold text-gray-800 text-sm leading-tight">{customer.companyName}</h4>
          <p className="text-xs text-gray-500">{customer.industry}</p>
        </div>
      </div>
      <div className="space-y-2 text-sm text-gray-600">
        <div className="flex items-center gap-2">
          <MapPin size={14} className="text-gray-400" />
          <span>{getLocationDisplay(customer)}</span>
        </div>
        <div className="flex items-center gap-2">
          <Globe size={14} className="text-gray-400" />
          <span>{customer.website}</span>
        </div>
        <div className="flex items-center gap-2">
          <User size={14} className="text-gray-400" />
          <span>Sales: {customer.followingSalesMember || '-'}</span>
        </div>
      </div>
      <div className="mt-3 pt-2 border-t border-gray-100 flex gap-1 flex-wrap">
        {customer.tags && Array.isArray(customer.tags) && customer.tags.slice(0, 3).map(tag => (
          <span key={tag} className="px-2 py-0.5 bg-gray-100 text-gray-500 text-xs rounded-full">
            {tag}
          </span>
        ))}
        {customer.tags && !Array.isArray(customer.tags) && (
          <span className="px-2 py-0.5 bg-gray-100 text-gray-500 text-xs rounded-full">
            {typeof customer.tags === 'object' ? JSON.stringify(customer.tags) : String(customer.tags)}
          </span>
        )}
      </div>
    </div>
  );
};

export default CustomerHoverPopup;
