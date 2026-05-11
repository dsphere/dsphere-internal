import React from 'react';
import { getPrivateAvatarProxyUrl } from '../../utils/avatar';

type UserNameAvatarProps = {
    name?: string | null;
    avatarUrl?: string | null;
    className?: string;
    textClassName?: string;
    avatarSize?: number;
};

const UserNameAvatar: React.FC<UserNameAvatarProps> = ({
    name,
    avatarUrl,
    className = '',
    textClassName = 'text-sm text-gray-700',
    avatarSize = 24
}) => {
    const displayName = String(name || '').trim();
    if (!displayName) {
        return <span className={textClassName}>-</span>;
    }

    const resolvedAvatarUrl = getPrivateAvatarProxyUrl(avatarUrl || undefined);
    const initials = displayName.slice(0, 2).toUpperCase();

    return (
        <div className={`flex items-center gap-2 min-w-0 ${className}`.trim()}>
            <div
                className="rounded-full bg-gray-100 border border-gray-200 flex items-center justify-center overflow-hidden shrink-0 text-[10px] font-semibold text-gray-500"
                style={{ width: avatarSize, height: avatarSize }}
            >
                {resolvedAvatarUrl ? (
                    <img
                        src={resolvedAvatarUrl}
                        alt={displayName}
                        className="h-full w-full object-cover"
                        loading="lazy"
                        decoding="async"
                    />
                ) : (
                    <span>{initials}</span>
                )}
            </div>
            <span className={`truncate ${textClassName}`.trim()} title={displayName}>
                {displayName}
            </span>
        </div>
    );
};

export default UserNameAvatar;
