/**
 * Masks sensitive personal information (email, phone) based on user role
 */

/**
 * Masks an email address
 * Example: john.doe@example.com -> j***@example.com
 */
export const maskEmail = (email: string | undefined | null): string => {
    if (!email) return '';

    const [localPart, domain] = email.split('@');
    if (!domain) return email; // Invalid email format

    const maskedLocal = localPart.charAt(0) + '***';
    return `${maskedLocal}@${domain}`;
};

/**
 * Masks a phone number
 * Example: +86 138 1234 5678 -> +86 138 **** 5678
 * Example: 13812345678 -> 138****5678
 */
export const maskPhone = (phone: string | undefined | null): string => {
    if (!phone) return '';

    // Remove all non-digit characters except + at the start
    const cleaned = phone.replace(/[^\d+]/g, '');

    if (cleaned.length <= 4) return phone; // Too short to mask meaningfully

    // Keep first 3 and last 4 digits, mask the middle
    const firstPart = cleaned.substring(0, 3);
    const lastPart = cleaned.substring(cleaned.length - 4);
    const middleLength = cleaned.length - 7;
    const maskedMiddle = '*'.repeat(Math.max(4, middleLength));

    return `${firstPart}${maskedMiddle}${lastPart}`;
};

/**
 * Checks if the current user should see masked data
 * Returns true if user is Employee role (non-admin)
 */
export const shouldMaskData = (userRole: string | string[] | undefined): boolean => {
    if (!userRole) return true; // Default to masking if role is unknown

    const roles = Array.isArray(userRole) ? userRole : [userRole];

    // Don't mask for Admin or HR users
    return !roles.includes('Admin') && !roles.includes('HR');
};
