import React from 'react';
import UserNameAvatar from '../../uicontrols/UserNameAvatar';

interface MemberAvatarNameProps {
    name?: string | null;
    avatarUrl?: string | null;
    size?: 'xs' | 'sm' | 'md';
    className?: string;
    textClassName?: string;
    fallbackText?: string;
}

const SIZE_MAP: Record<NonNullable<MemberAvatarNameProps['size']>, number> = {
    xs: 20,
    sm: 24,
    md: 32
};

const MemberAvatarName: React.FC<MemberAvatarNameProps> = ({
    name,
    avatarUrl,
    size = 'sm',
    className = '',
    textClassName = 'text-gray-700',
    fallbackText = '-'
}) => {
    const displayName = String(name || '').trim();
    const avatarSize = SIZE_MAP[size];

    return (
        <UserNameAvatar
            name={displayName || fallbackText}
            avatarUrl={avatarUrl}
            avatarSize={avatarSize}
            className={className}
            textClassName={`truncate ${textClassName}`.trim()}
        />
    );
};

export default MemberAvatarName;
