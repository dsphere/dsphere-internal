export interface GmailFolder {
  id?: number;
  name: string;
  path: string;
  type?: string;
  delimiter?: string;
}

export interface GmailLabel {
  id: number;
  providerLabelId: string;
  displayName: string;
  labelType: 'system' | 'user' | string;
  categoryKey?: string | null;
  colorHex?: string | null;
  isVisible?: boolean;
}

export type GmailCategoryKey = 'all' | 'primary' | 'social' | 'promotions' | 'updates' | 'forums' | 'other';
