import React, { useCallback, useState } from 'react';
import { Eye } from 'lucide-react';
import { buildInlineOssPreviewUrl } from '../../utils/previewEncryptedFile';
import PDFPreviewModal from './PDFPreviewModal';
import ImagePreviewOverlay from './ImagePreviewOverlay';
import OfficeFilePreviewModal from './OfficeFilePreviewModal';
import CardListActionButton from './CardListActionButton';

export const getExtensionFromPath = (value: string): string => {
    const raw = String(value || '').split('?')[0].split('#')[0];
    const parts = raw.split('.');
    return (parts.length > 1 ? parts[parts.length - 1] : '').toLowerCase();
};

export const resolveExtension = (fileName: string, url: string): string => {
    const fromName = getExtensionFromPath(fileName);
    if (fromName) return fromName;
    return getExtensionFromPath(url);
};

export const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp'];
export const OFFICE_EXT = ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'];
export const TEXT_EXT = [
    'txt', 'log', 'md', 'csv', 'json', 'xml', 'yml', 'yaml', 'ini', 'cfg', 'conf', 'sh', 'bat', 'env',
    'html', 'htm', 'css', 'js', 'jsx', 'ts', 'tsx', 'sql', 'py', 'java', 'go', 'rs'
];

export const guessPdfFromUrl = (u: string): boolean => /\.pdf(\?|#|$)/i.test(u);
export const guessImageFromUrl = (u: string): boolean => /\.(jpe?g|png|gif|webp|bmp)(\?|#|$)/i.test(u);
export const guessTextFromUrl = (u: string): boolean => /\.(txt|log|md|csv|json|xml|ya?ml|ini|cfg|conf|sh|bat|env|html?|css|jsx?|tsx?|sql|py|java|go|rs)(\?|#|$)/i.test(u);

export type FilePreviewKind = 'pdf' | 'image' | 'office' | 'text' | 'other';

export const resolveFilePreviewKind = (fileName: string, url: string): FilePreviewKind => {
    const ext = resolveExtension(fileName, url);
    if (ext === 'pdf' || (!ext && guessPdfFromUrl(url))) return 'pdf';
    if (IMAGE_EXT.includes(ext) || (!ext && guessImageFromUrl(url))) return 'image';
    if (OFFICE_EXT.includes(ext)) return 'office';
    if (TEXT_EXT.includes(ext) || (!ext && guessTextFromUrl(url))) return 'text';
    return 'other';
};

export interface FileUrlPreviewTriggerProps {
    url: string;
    fileName: string;
    label: string;
    disabled?: boolean;
    /** Dense toolbar / list rows */
    compact?: boolean;
}

/**
 * Opens PDF / image / Office previews in-app (modals). Other types fall back to a new tab.
 */
const FileUrlPreviewTrigger: React.FC<FileUrlPreviewTriggerProps> = ({
    url,
    fileName,
    label,
    disabled,
    compact = true
}) => {
    const [pdfOpen, setPdfOpen] = useState(false);
    const [pdfUrl, setPdfUrl] = useState('');
    const [imgOpen, setImgOpen] = useState(false);
    const [imgUrl, setImgUrl] = useState('');
    const [officeOpen, setOfficeOpen] = useState(false);
    const [officeUrl, setOfficeUrl] = useState('');

    const openPreview = useCallback(() => {
        if (!url?.trim() || disabled) return;
        const inlineSrc = buildInlineOssPreviewUrl(url, fileName);
        const kind = resolveFilePreviewKind(fileName, url);
        if (kind === 'pdf') {
            setPdfUrl(inlineSrc);
            setPdfOpen(true);
            return;
        }
        if (kind === 'image') {
            setImgUrl(inlineSrc);
            setImgOpen(true);
            return;
        }
        if (kind === 'office') {
            setOfficeUrl(inlineSrc);
            setOfficeOpen(true);
            return;
        }
        window.open(inlineSrc, '_blank', 'noopener,noreferrer');
    }, [url, fileName, disabled]);

    const closePdf = () => {
        setPdfOpen(false);
        setPdfUrl('');
    };
    const closeImg = () => {
        setImgOpen(false);
        setImgUrl('');
    };
    const closeOffice = () => {
        setOfficeOpen(false);
        setOfficeUrl('');
    };

    const title = fileName?.trim() || label;

    return (
        <>
            <CardListActionButton
                type="button"
                variant="secondary"
                icon={<Eye size={compact ? 14 : 16} />}
                label={label}
                onClick={openPreview}
                disabled={disabled}
                aria-label={label}
                className={compact ? '!py-1 !px-2 !text-xs !shadow-none gap-1' : '!shadow-none'}
            />
            <PDFPreviewModal isOpen={pdfOpen} url={pdfUrl} onClose={closePdf} title={title} />
            <ImagePreviewOverlay isOpen={imgOpen} imageUrl={imgUrl} imageAlt={fileName} onClose={closeImg} />
            <OfficeFilePreviewModal
                isOpen={officeOpen}
                url={officeUrl}
                fileName={fileName}
                onClose={closeOffice}
                title={title}
            />
        </>
    );
};

export default FileUrlPreviewTrigger;
