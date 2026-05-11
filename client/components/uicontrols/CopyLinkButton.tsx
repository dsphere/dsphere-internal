
import React from 'react';
import { Link } from 'lucide-react';
import { useNotification } from '../../contexts/useNotification';
import { useLanguage } from '../../contexts/useLanguage';

interface CopyLinkButtonProps {
    url?: string;
    className?: string;
}

const CopyLinkButton: React.FC<CopyLinkButtonProps> = ({ url, className = '' }) => {
    const { showNotification } = useNotification();
    const { t } = useLanguage();

    const handleCopy = async () => {
        const textToCopy = url || window.location.href;
        try {
            await navigator.clipboard.writeText(textToCopy);
            showNotification(t('common.linkCopied') || 'Link copied to clipboard', 'success');
        } catch (err) {
            console.error('Failed to copy link:', err);
            showNotification(t('common.copyFailed') || 'Failed to copy link', 'error');
        }
    };

    return (
        <button
            onClick={handleCopy}
            className={`p-2 hover:bg-gray-200 rounded-full transition-colors text-gray-600 ${className}`}
            title={t('common.copyLink') || 'Copy Link'}
            type="button"
        >
            <Link size={20} />
        </button>
    );
};

export default CopyLinkButton;
