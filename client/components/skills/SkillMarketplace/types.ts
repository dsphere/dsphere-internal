export interface SkillItem {
  id: string;
  name: string;
  description: string;
  version: string;
  tags: string[];
  skillIds: string[];
  manifest?: Record<string, unknown> | null;
  packageFileName?: string | null;
  packagePath?: string | null;
  packageUrl?: string | null;
  storageType?: string | null;
  installed?: boolean;
  installedAt?: string | null;
  createdBy?: string | null;
  createdByName?: string | null;
  createdByAvatarUrl?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface SkillMetadataFormValues {
  name: string;
  description: string;
  version: string;
  tagsText: string;
}
