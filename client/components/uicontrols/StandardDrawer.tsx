import React from 'react';
import { PanelRightOpen, X } from 'lucide-react';
import { createPortal } from 'react-dom';

type StandardDrawerButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

export interface StandardDrawerFooterAction {
    id?: string;
    label: React.ReactNode;
    onClick: () => void;
    icon?: React.ReactNode;
    disabled?: boolean;
    variant?: StandardDrawerButtonVariant;
    className?: string;
}

interface StandardDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    title: React.ReactNode;
    subtitle?: string;
    widthClass?: string;
    headerIcon?: React.ReactNode;
    headerActions?: React.ReactNode;
    children: React.ReactNode;
    footer?: React.ReactNode;
    zIndexClass?: string;
    /** Backdrop stacks below the drawer panel; raise for nested overlays (defaults to z-40). */
    backdropZIndexClass?: string;
    headerTabs?: React.ReactNode;
    headerTabItems?: Array<{
        id: string;
        label: React.ReactNode;
        icon?: React.ReactNode;
        badge?: React.ReactNode;
        isActive: boolean;
        onClick: () => void;
        disabled?: boolean;
        title?: string;
    }>;
    readOnly?: boolean;
    onEdit?: () => void;
    readOnlyLabel?: string;
    editLabel?: string;
    headerGradientClass?: string;
    headerIconWrapperClass?: string;
    /** When set, replaces the default title/subtitle/headerActions row (and built-in close). Use for fully custom headers (e.g. editable titles). Optional tabs row below is omitted; include tabs inside the override if needed. */
    headerOverride?: React.ReactNode;
    /** Override scrollable body wrapper classes (default includes p-6). */
    contentClassName?: string;
    footerClassName?: string;
    footerDeleteAction?: StandardDrawerFooterAction;
    footerRightActions?: StandardDrawerFooterAction[];
    footerLeftActions?: StandardDrawerFooterAction[];
    readOnlyStyleMode?: 'plain-text' | 'overview-form' | 'sales-overview';
    annotation?: {
        title: React.ReactNode;
        description: React.ReactNode;
        className?: string;
        titleClassName?: string;
        descriptionClassName?: string;
    };
}

const FOOTER_BUTTON_STYLE: Record<StandardDrawerButtonVariant, string> = {
    // Keep variants aligned with RDTaskDrawer footer baseline.
    primary: 'px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium shadow-sm inline-flex items-center gap-2 disabled:opacity-50',
    secondary: 'px-6 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-100 transition-colors font-medium inline-flex items-center gap-2 disabled:opacity-50',
    danger: 'px-6 py-2 border border-red-200 text-red-600 bg-red-50 rounded-lg hover:bg-red-100 transition-colors font-medium inline-flex items-center gap-2 disabled:opacity-50',
    ghost: 'px-3 py-2 text-gray-600 rounded-lg hover:bg-gray-100 transition-colors inline-flex items-center gap-2 disabled:opacity-50'
};

/** Canonical form-card shell for drawer body sections. */
export const STANDARD_DRAWER_FORM_CARD_CLASS = 'bg-white p-5 rounded-xl border border-gray-200 shadow-sm';
/** Canonical spacing rhythm inside drawer form cards. */
export const STANDARD_DRAWER_FORM_CARD_CONTENT_CLASS = 'space-y-4';
/** Canonical card title style used by drawer form sections. */
export const STANDARD_DRAWER_FORM_CARD_TITLE_CLASS = 'text-sm font-semibold text-gray-500 uppercase tracking-wider flex items-center gap-2 mb-2';
/** Canonical annotation shell (from Settings > Storage). */
export const STANDARD_DRAWER_ANNOTATION_CLASS = 'mb-4 p-4 bg-blue-50 border border-blue-200 rounded-xl';
/** Canonical drawer annotation title style. */
export const STANDARD_DRAWER_ANNOTATION_TITLE_CLASS = 'text-sm font-semibold text-blue-800 mb-1';
/** Canonical drawer annotation description style. */
export const STANDARD_DRAWER_ANNOTATION_DESCRIPTION_CLASS = 'text-sm text-blue-600';

const DEFAULT_DRAWER_HEADER_ICON = <PanelRightOpen size={22} />;
const READ_ONLY_BODY_CLASS_PLAIN_TEXT = [
    // Read-only style aligned with RDProject overview presentation.
    '[&_label]:text-sm',
    '[&_label]:font-medium',
    '[&_label]:text-gray-700',
    '[&_label]:mb-1',
    '[&_input]:border',
    '[&_input]:border-gray-200',
    '[&_input]:bg-gray-50',
    '[&_input]:rounded-lg',
    '[&_input]:px-3',
    '[&_input]:py-2',
    '[&_input]:text-sm',
    '[&_input]:text-gray-700',
    '[&_input]:pointer-events-none',
    '[&_input]:select-none',
    '[&_input:focus]:ring-0',
    '[&_input:focus]:outline-none',
    '[&_input::-webkit-calendar-picker-indicator]:opacity-0',
    '[&_select]:border',
    '[&_select]:border-gray-200',
    '[&_select]:bg-gray-50',
    '[&_select]:rounded-lg',
    '[&_select]:px-3',
    '[&_select]:py-2',
    '[&_select]:text-sm',
    '[&_select]:text-gray-700',
    '[&_select]:pointer-events-none',
    '[&_select]:appearance-none',
    '[&_select]:select-none',
    '[&_select:focus]:ring-0',
    '[&_select:focus]:outline-none',
    '[&_textarea]:border',
    '[&_textarea]:border-gray-200',
    '[&_textarea]:bg-gray-50',
    '[&_textarea]:rounded-lg',
    '[&_textarea]:px-3',
    '[&_textarea]:py-2',
    '[&_textarea]:text-sm',
    '[&_textarea]:text-gray-700',
    '[&_textarea]:pointer-events-none',
    '[&_textarea]:select-none',
    '[&_textarea:focus]:ring-0',
    '[&_textarea:focus]:outline-none'
].join(' ');
const READ_ONLY_BODY_CLASS_OVERVIEW_FORM = [
    // Mimic RDProject overview readonly visual style.
    '[&_label]:text-sm',
    '[&_label]:font-medium',
    '[&_label]:text-gray-700',
    '[&_label]:mb-1',
    '[&_input]:w-full',
    '[&_input]:px-3',
    '[&_input]:py-2',
    '[&_input]:border',
    '[&_input]:border-gray-300',
    '[&_input]:rounded-lg',
    '[&_input]:bg-gray-50',
    '[&_input]:text-gray-500',
    '[&_input]:cursor-default',
    '[&_input]:pointer-events-none',
    '[&_input:focus]:ring-0',
    '[&_input:focus]:outline-none',
    '[&_select]:w-full',
    '[&_select]:px-3',
    '[&_select]:py-2',
    '[&_select]:border',
    '[&_select]:border-gray-300',
    '[&_select]:rounded-lg',
    '[&_select]:bg-gray-50',
    '[&_select]:text-gray-500',
    '[&_select]:appearance-none',
    '[&_select]:cursor-default',
    '[&_select]:pointer-events-none',
    '[&_select:focus]:ring-0',
    '[&_select:focus]:outline-none',
    '[&_textarea]:w-full',
    '[&_textarea]:px-3',
    '[&_textarea]:py-2',
    '[&_textarea]:border',
    '[&_textarea]:border-gray-300',
    '[&_textarea]:rounded-lg',
    '[&_textarea]:bg-gray-50',
    '[&_textarea]:text-gray-500',
    '[&_textarea]:cursor-default',
    '[&_textarea]:pointer-events-none',
    '[&_textarea:focus]:ring-0',
    '[&_textarea:focus]:outline-none'
].join(' ');
const READ_ONLY_BODY_CLASS_SALES_OVERVIEW = [
    // Match sales ProjectDrawer overview readonly style.
    '[&_label]:text-xs',
    '[&_label]:font-semibold',
    '[&_label]:text-gray-500',
    '[&_label]:uppercase',
    '[&_label]:tracking-wide',
    '[&_label]:block',
    '[&_label]:mb-0',
    '[&_input]:border-0',
    '[&_input]:bg-transparent',
    '[&_input]:shadow-none',
    '[&_input]:p-0',
    '[&_input]:h-auto',
    '[&_input]:rounded-none',
    '[&_input]:text-sm',
    '[&_input]:text-gray-900',
    '[&_input]:mt-1',
    '[&_input]:pointer-events-none',
    '[&_input:focus]:ring-0',
    '[&_input:focus]:outline-none',
    '[&_select]:border-0',
    '[&_select]:bg-transparent',
    '[&_select]:shadow-none',
    '[&_select]:p-0',
    '[&_select]:h-auto',
    '[&_select]:rounded-none',
    '[&_select]:appearance-none',
    '[&_select]:text-sm',
    '[&_select]:text-gray-900',
    '[&_select]:mt-1',
    '[&_select]:pointer-events-none',
    '[&_select:focus]:ring-0',
    '[&_select:focus]:outline-none',
    '[&_textarea]:border-0',
    '[&_textarea]:bg-transparent',
    '[&_textarea]:shadow-none',
    '[&_textarea]:p-0',
    '[&_textarea]:rounded-none',
    '[&_textarea]:min-h-0',
    '[&_textarea]:text-sm',
    '[&_textarea]:text-gray-900',
    '[&_textarea]:mt-1',
    '[&_textarea]:whitespace-pre-wrap',
    '[&_textarea]:pointer-events-none',
    '[&_textarea:focus]:ring-0',
    '[&_textarea:focus]:outline-none'
].join(' ');

export const StandardDrawerReadOnlyField: React.FC<{
    label: React.ReactNode;
    value: React.ReactNode;
    emptyValue?: React.ReactNode;
    className?: string;
}> = ({
    label,
    value,
    emptyValue = '-',
    className
}) => {
    const text = String(value ?? '').trim();
    return (
        <div className={className}>
            <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide">{label}</div>
            <div className="mt-1 text-sm text-gray-900 leading-6 whitespace-pre-wrap">{text || emptyValue}</div>
        </div>
    );
};

export const StandardDrawerFormCard: React.FC<{
    className?: string;
    children: React.ReactNode;
}> = ({ className, children }) => (
    <div className={`${STANDARD_DRAWER_FORM_CARD_CLASS} ${className || ''}`.trim()}>
        {children}
    </div>
);

export const StandardDrawerFormCardTitle: React.FC<{
    icon?: React.ReactNode;
    className?: string;
    children: React.ReactNode;
}> = ({ icon, className, children }) => (
    <h3 className={`${STANDARD_DRAWER_FORM_CARD_TITLE_CLASS} ${className || ''}`.trim()}>
        <span className="inline-flex items-center">{icon || <PanelRightOpen size={14} />}</span>
        <span>{children}</span>
    </h3>
);

export const StandardDrawerAnnotation: React.FC<{
    title: React.ReactNode;
    description: React.ReactNode;
    className?: string;
    titleClassName?: string;
    descriptionClassName?: string;
}> = ({ title, description, className, titleClassName, descriptionClassName }) => (
    <div className={`${STANDARD_DRAWER_ANNOTATION_CLASS} ${className || ''}`.trim()}>
        <h3 className={`${STANDARD_DRAWER_ANNOTATION_TITLE_CLASS} ${titleClassName || ''}`.trim()}>
            {title}
        </h3>
        <p className={`${STANDARD_DRAWER_ANNOTATION_DESCRIPTION_CLASS} ${descriptionClassName || ''}`.trim()}>
            {description}
        </p>
    </div>
);

const StandardDrawer: React.FC<StandardDrawerProps> = ({
    isOpen,
    onClose,
    title,
    subtitle,
    widthClass = 'MiddleDrawerWidth',
    headerIcon,
    headerActions,
    children,
    footer,
    zIndexClass = 'z-50',
    backdropZIndexClass = 'z-40',
    headerTabs,
    headerTabItems,
    readOnly = false,
    onEdit,
    readOnlyLabel = 'Read Only',
    editLabel = 'Edit',
    headerGradientClass = 'bg-gradient-to-r from-blue-600 to-blue-700',
    headerIconWrapperClass = 'bg-white/20 p-2 rounded-lg text-white',
    headerOverride,
    contentClassName,
    footerClassName = 'shrink-0 mt-auto p-6 border-t border-gray-100 bg-gray-50 flex justify-between items-center gap-3',
    footerDeleteAction,
    footerRightActions,
    footerLeftActions,
    readOnlyStyleMode = 'sales-overview',
    annotation
}) => {
    const rememberedHeaderIconRef = React.useRef<React.ReactNode>(headerIcon ?? null);
    React.useEffect(() => {
        if (!isOpen) return;

        const handleEscClose = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                onClose();
            }
        };

        document.addEventListener('keydown', handleEscClose);
        return () => document.removeEventListener('keydown', handleEscClose);
    }, [isOpen, onClose]);

    React.useEffect(() => {
        if (headerIcon) {
            rememberedHeaderIconRef.current = headerIcon;
        }
    }, [headerIcon]);
    const effectiveHeaderIcon = headerIcon || rememberedHeaderIconRef.current || DEFAULT_DRAWER_HEADER_ICON;
    if (!isOpen) return null;
    if (typeof document === 'undefined') return null;

    const renderFooterAction = (action: StandardDrawerFooterAction, fallbackId: string) => (
        <button
            key={action.id || fallbackId}
            type="button"
            onClick={action.onClick}
            disabled={action.disabled}
            className={`${FOOTER_BUTTON_STYLE[action.variant || 'secondary']} ${action.className || ''}`.trim()}
        >
            {action.icon ? <span className="inline-flex items-center">{action.icon}</span> : null}
            <span>{action.label}</span>
        </button>
    );

    const readOnlyBodyClass = readOnly
        ? (
            readOnlyStyleMode === 'overview-form'
                ? READ_ONLY_BODY_CLASS_OVERVIEW_FORM
                : readOnlyStyleMode === 'sales-overview'
                    ? READ_ONLY_BODY_CLASS_SALES_OVERVIEW
                    : READ_ONLY_BODY_CLASS_PLAIN_TEXT
        )
        : '';

  return createPortal(
    (
        <>
            <div
                className={`fixed inset-0 bg-black/30 backdrop-blur-sm ${backdropZIndexClass} transition-opacity`}
                onClick={onClose}
            />
            <div
                className={`fixed inset-y-0 right-0 h-screen max-h-screen min-h-0 min-w-0 ${widthClass} overflow-hidden bg-white shadow-2xl ${zIndexClass} flex flex-col transform transition-transform animate-slide-in`}
                onClick={(e) => e.stopPropagation()}
            >
                {headerOverride ? (
                    headerOverride
                ) : (
                    <div className={`px-6 py-4 border-b border-gray-100 ${headerGradientClass}`}>
                        <div className="flex justify-between items-center gap-3">
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                                {effectiveHeaderIcon ? (
                                    <div className={headerIconWrapperClass}>
                                        {effectiveHeaderIcon}
                                    </div>
                                ) : null}
                                <div className="min-w-0">
                                    <h3
                                        className="text-xl font-bold text-white truncate"
                                        title={typeof title === 'string' ? title : undefined}
                                    >
                                        {title}
                                    </h3>
                                    {subtitle ? <p className="text-xs text-blue-100 mt-0.5">{subtitle}</p> : null}
                                </div>
                            </div>
                            <div className="flex items-center gap-2">
                                {readOnly ? (
                                    <span className="inline-flex items-center rounded-full bg-white/20 px-2.5 py-1 text-[11px] font-medium text-white">
                                        {readOnlyLabel}
                                    </span>
                                ) : null}
                                {readOnly && onEdit ? (
                                    <button
                                        type="button"
                                        onClick={onEdit}
                                        className="px-3 py-1.5 rounded-lg bg-white text-blue-700 text-xs font-semibold hover:bg-blue-50 transition-colors"
                                    >
                                        {editLabel}
                                    </button>
                                ) : null}
                                {headerActions}
                                <button
                                    onClick={onClose}
                                    className="p-2 text-white hover:bg-white/20 rounded-full transition-colors"
                                >
                                    <X size={24} />
                                </button>
                            </div>
                        </div>
                        {headerTabItems && headerTabItems.length > 0 ? (
                            <div className="mt-3 flex gap-6 text-sm font-medium overflow-x-auto">
                                {headerTabItems.map((tab) => (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        onClick={tab.onClick}
                                        disabled={tab.disabled}
                                        title={tab.title}
                                        className={`py-3 border-b-2 transition-colors flex items-center gap-2 whitespace-nowrap ${tab.isActive
                                            ? 'border-white text-white'
                                            : (tab.disabled ? 'text-blue-100/70 cursor-not-allowed border-transparent' : 'border-transparent text-blue-100 hover:text-white')
                                            }`}
                                    >
                                        {tab.icon ? <span className="inline-flex items-center">{tab.icon}</span> : null}
                                        <span>{tab.label}</span>
                                        {tab.badge ? (
                                            <span className="bg-white/20 text-white px-2 py-0.5 rounded-full text-xs">
                                                {tab.badge}
                                            </span>
                                        ) : null}
                                    </button>
                                ))}
                            </div>
                        ) : headerTabs ? (
                            <div className="mt-3 flex gap-6 text-sm font-medium overflow-x-auto">
                                {headerTabs}
                            </div>
                        ) : null}
                    </div>
                )}
                <div className={(contentClassName ?? `flex min-h-0 min-w-0 max-w-full flex-1 flex-col overflow-y-auto overflow-x-auto p-6 bg-gray-50/50 ${readOnlyBodyClass}`).trim()}>
                    {annotation ? (
                        <StandardDrawerAnnotation
                            title={annotation.title}
                            description={annotation.description}
                            className={annotation.className}
                            titleClassName={annotation.titleClassName}
                            descriptionClassName={annotation.descriptionClassName}
                        />
                    ) : null}
                    {children}
                </div>
                {footer ? (
                    <div className="shrink-0 mt-auto p-6 border-t border-gray-100 bg-gray-50 flex justify-end items-center gap-3">
                        {footer}
                    </div>
                ) : (footerDeleteAction || (footerRightActions && footerRightActions.length > 0) || (footerLeftActions && footerLeftActions.length > 0)) ? (
                    <div className={footerClassName}>
                        <div className="flex items-center gap-3">
                            {footerDeleteAction ? renderFooterAction({ ...footerDeleteAction, variant: footerDeleteAction.variant || 'danger' }, 'delete') : null}
                            {(footerLeftActions || []).map((action, index) => renderFooterAction(action, `left-${index}`))}
                        </div>
                        <div className="flex items-center gap-3">
                            {(footerRightActions || []).map((action, index) => renderFooterAction(action, `right-${index}`))}
                        </div>
                    </div>
                ) : null}
            </div>
        </>
    ),
    document.body
  );
};

export default StandardDrawer;
