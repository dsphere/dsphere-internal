import React from 'react';
import UserNameAvatar from '../uicontrols/UserNameAvatar';

type AvatarSize = 'sm' | 'md';

interface TechnicalMemberAvatarProps {
  name?: string | null;
  avatarUrl?: string | null;
  size?: AvatarSize;
  textClassName?: string;
}

const SIZE_STYLES: Record<AvatarSize, { avatarSize: number; text: string }> = {
  sm: { avatarSize: 20, text: 'text-[10px]' },
  md: { avatarSize: 24, text: 'text-xs' },
};

const TechnicalMemberAvatar: React.FC<TechnicalMemberAvatarProps> = ({
  name,
  avatarUrl,
  size = 'md',
  textClassName = 'text-sm text-gray-700',
}) => {
  const displayName = String(name || '').trim() || '-';
  const sizeStyle = SIZE_STYLES[size];

  return (
    <UserNameAvatar
      name={displayName}
      avatarUrl={avatarUrl}
      avatarSize={sizeStyle.avatarSize}
      textClassName={`${sizeStyle.text} ${textClassName}`.trim()}
    />
  );
};

export default TechnicalMemberAvatar;
