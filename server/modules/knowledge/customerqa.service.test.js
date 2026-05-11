import { jest } from '@jest/globals';

// Mock repository functions
const mockRepository = {
    createKnowledgeEntry: jest.fn(),
    findKnowledgeEntryById: jest.fn(),
    listKnowledgeEntries: jest.fn(),
    updateKnowledgeEntry: jest.fn(),
    softDeleteKnowledgeEntry: jest.fn(),
    restoreKnowledgeEntry: jest.fn(),
    incrementViewCount: jest.fn(),
    createKnowledgeCategory: jest.fn(),
    findKnowledgeCategoryById: jest.fn(),
    listKnowledgeCategories: jest.fn(),
    updateKnowledgeCategory: jest.fn(),
    deleteKnowledgeCategory: jest.fn(),
    createKnowledgeTag: jest.fn(),
    findKnowledgeTagByName: jest.fn(),
    findKnowledgeTagById: jest.fn(),
    listKnowledgeTags: jest.fn(),
    updateKnowledgeTag: jest.fn(),
    deleteKnowledgeTag: jest.fn(),
    incrementTagUsage: jest.fn(),
    decrementTagUsage: jest.fn(),
    addTagToEntry: jest.fn(),
    removeTagFromEntry: jest.fn(),
    getTagsForEntry: jest.fn(),
    setTagsForEntry: jest.fn(),
    createKnowledgeVersion: jest.fn(),
    listKnowledgeVersions: jest.fn(),
    findKnowledgeVersionByNumber: jest.fn(),
    getLatestVersionNumber: jest.fn(),
    createKnowledgeAttachment: jest.fn(),
    listKnowledgeAttachments: jest.fn(),
    findKnowledgeAttachmentById: jest.fn(),
    deleteKnowledgeAttachment: jest.fn(),
    createKnowledgeAiFeedback: jest.fn(),
    updateKnowledgeAiFeedback: jest.fn(),
    searchKnowledgeEntries: jest.fn(),
    getPopularKnowledgeEntries: jest.fn(),
    addCustomerToEntry: jest.fn(),
    removeCustomerFromEntry: jest.fn(),
    getCustomersForEntry: jest.fn(),
    setCustomersForEntry: jest.fn(),
};

// Mock ACL functions
const mockAcl = {
    ensureCreateAccess: jest.fn(),
    ensureEditAccess: jest.fn(),
    ensureDeleteAccess: jest.fn(),
    ensureCategoryManageAccess: jest.fn(),
    ensureTagCreateAccess: jest.fn(),
    ensureTagManageAccess: jest.fn(),
};

// ESM Mocks
jest.unstable_mockModule('./customerqa.repository.js', () => mockRepository);
jest.unstable_mockModule('./customerqa.acl.js', () => mockAcl);

// Dynamic import after mocks
const knowledgeService = await import('./customerqa.service.js');

describe('Knowledge Service', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockRepository.listKnowledgeAttachments.mockResolvedValue([]);
        mockRepository.getCustomersForEntry.mockResolvedValue([]);
    });

    // ==================== Entry Tests ====================
    describe('Entry Service', () => {
        describe('createEntry', () => {
            const mockCtx = { id: 'user1', name: 'Test User', role: 'Admin' };
            const mockPayload = {
                title: 'Test Entry',
                problemDescription: 'Problem desc',
                solution: 'Solution desc',
                categoryId: 1,
                severity: 'high',
                status: 'published',
            };

            test('should create entry with valid data', async () => {
                mockAcl.ensureCreateAccess.mockReturnValue(undefined);
                mockRepository.createKnowledgeEntry.mockResolvedValue(1);
                mockRepository.findKnowledgeEntryById.mockResolvedValue({
                    id: 1,
                    title: 'Test Entry',
                    problem_description: 'Problem desc',
                    solution: 'Solution desc',
                    category_id: 1,
                    category_name: 'General',
                    product_module: null,
                    severity: 'high',
                    status: 'published',
                    author_id: 'user1',
                    author_name: 'Test User',
                    customer_id: null,
                    customer_name: null,
                    view_count: 0,
                    created_at: new Date(),
                    updated_at: new Date(),
                    deleted_at: null,
                });
                mockRepository.getTagsForEntry.mockResolvedValue([]);

                const result = await knowledgeService.createEntry(mockCtx, mockPayload);

                expect(mockAcl.ensureCreateAccess).toHaveBeenCalledWith(mockCtx);
                expect(mockRepository.createKnowledgeEntry).toHaveBeenCalledWith(
                    expect.objectContaining({
                        title: 'Test Entry',
                        problemDescription: 'Problem desc',
                        solution: 'Solution desc',
                    })
                );
                expect(result.id).toBe(1);
                expect(result.title).toBe('Test Entry');
            });

            test('should create entry with tags', async () => {
                mockAcl.ensureCreateAccess.mockReturnValue(undefined);
                mockRepository.createKnowledgeEntry.mockResolvedValue(1);
                mockRepository.findKnowledgeEntryById.mockResolvedValue({
                    id: 1,
                    title: 'Test Entry',
                    problem_description: 'Problem desc',
                    solution: 'Solution desc',
                    category_id: null,
                    category_name: null,
                    product_module: null,
                    severity: 'medium',
                    status: 'draft',
                    author_id: 'user1',
                    author_name: 'Test User',
                    customer_id: null,
                    customer_name: null,
                    view_count: 0,
                    created_at: new Date(),
                    updated_at: new Date(),
                    deleted_at: null,
                });
                mockRepository.getTagsForEntry.mockResolvedValue([
                    { id: 1, name: 'tag1', usage_count: 1, created_at: new Date() },
                ]);
                mockRepository.findKnowledgeTagByName.mockResolvedValue(null);
                mockRepository.createKnowledgeTag.mockResolvedValue(1);
                mockRepository.findKnowledgeTagById.mockResolvedValue({
                    id: 1,
                    name: 'tag1',
                    usage_count: 0,
                    created_at: new Date(),
                });
                mockRepository.setTagsForEntry.mockResolvedValue(undefined);
                mockRepository.incrementTagUsage.mockResolvedValue(undefined);

                await knowledgeService.createEntry(mockCtx, { ...mockPayload, tags: ['tag1'] });

                expect(mockRepository.setTagsForEntry).toHaveBeenCalled();
                expect(mockRepository.incrementTagUsage).toHaveBeenCalled();
            });

            test('should use default values for optional fields', async () => {
                mockAcl.ensureCreateAccess.mockReturnValue(undefined);
                mockRepository.createKnowledgeEntry.mockResolvedValue(1);
                mockRepository.findKnowledgeEntryById.mockResolvedValue({
                    id: 1,
                    title: 'Minimal Entry',
                    problem_description: null,
                    solution: null,
                    category_id: null,
                    category_name: null,
                    product_module: null,
                    severity: 'medium',
                    status: 'draft',
                    author_id: 'user1',
                    author_name: 'Test User',
                    customer_id: null,
                    customer_name: null,
                    view_count: 0,
                    created_at: new Date(),
                    updated_at: new Date(),
                    deleted_at: null,
                });
                mockRepository.getTagsForEntry.mockResolvedValue([]);

                await knowledgeService.createEntry(mockCtx, { title: 'Minimal Entry' });

                expect(mockRepository.createKnowledgeEntry).toHaveBeenCalledWith(
                    expect.objectContaining({
                        severity: 'medium',
                        status: 'draft',
                    })
                );
            });
        });

        describe('getEntry', () => {
            const mockCtx = { id: 'user1', role: 'Admin' };

            test('should return entry and increment view count', async () => {
                mockRepository.findKnowledgeEntryById.mockResolvedValue({
                    id: 1,
                    title: 'Test Entry',
                    problem_description: 'Problem',
                    solution: 'Solution',
                    category_id: null,
                    category_name: null,
                    product_module: null,
                    severity: 'medium',
                    status: 'published',
                    author_id: 'user1',
                    author_name: 'Test User',
                    customer_id: null,
                    customer_name: null,
                    view_count: 5,
                    created_at: new Date(),
                    updated_at: new Date(),
                    deleted_at: null,
                });
                mockRepository.incrementViewCount.mockResolvedValue(undefined);
                mockRepository.getTagsForEntry.mockResolvedValue([]);

                const result = await knowledgeService.getEntry(mockCtx, 1);

                expect(mockRepository.findKnowledgeEntryById).toHaveBeenCalledWith(1);
                expect(mockRepository.incrementViewCount).toHaveBeenCalledWith(1);
                expect(result.id).toBe(1);
            });

            test('should throw 404 for non-existent entry', async () => {
                mockRepository.findKnowledgeEntryById.mockResolvedValue(null);

                await expect(knowledgeService.getEntry(mockCtx, 999))
                    .rejects.toThrow('Knowledge entry not found');
            });
        });

        describe('listEntries', () => {
            const mockCtx = { id: 'user1', role: 'Admin' };

            test('should return paginated entries', async () => {
                mockRepository.listKnowledgeEntries.mockResolvedValue({
                    rows: [
                        {
                            id: 1,
                            title: 'Entry 1',
                            problem_description: 'Problem 1',
                            solution: 'Solution 1',
                            category_id: null,
                            category_name: null,
                            product_module: null,
                            severity: 'medium',
                            status: 'published',
                            author_id: 'user1',
                            author_name: 'Test User',
                            customer_id: null,
                            customer_name: null,
                            view_count: 10,
                            created_at: new Date(),
                            updated_at: new Date(),
                            deleted_at: null,
                        },
                    ],
                    total: 1,
                    page: 1,
                    limit: 20,
                });
                mockRepository.getTagsForEntry.mockResolvedValue([]);

                const result = await knowledgeService.listEntries(mockCtx, {});

                expect(result.data).toHaveLength(1);
                expect(result.pagination.total).toBe(1);
                expect(result.pagination.totalPages).toBe(1);
            });

            test('should filter by category', async () => {
                mockRepository.listKnowledgeEntries.mockResolvedValue({
                    rows: [],
                    total: 0,
                    page: 1,
                    limit: 20,
                });
                mockRepository.getTagsForEntry.mockResolvedValue([]);

                await knowledgeService.listEntries(mockCtx, { categoryId: 5 });

                expect(mockRepository.listKnowledgeEntries).toHaveBeenCalledWith(
                    expect.objectContaining({ categoryId: 5 })
                );
            });

            test('should calculate totalPages correctly for empty results', async () => {
                mockRepository.listKnowledgeEntries.mockResolvedValue({
                    rows: [],
                    total: 0,
                    page: 1,
                    limit: 20,
                });
                mockRepository.getTagsForEntry.mockResolvedValue([]);

                const result = await knowledgeService.listEntries(mockCtx, {});

                expect(result.pagination.totalPages).toBe(1);
            });
        });

        describe('updateEntry', () => {
            const mockCtx = { id: 'user1', role: 'Admin' };
            const existingEntry = {
                id: 1,
                title: 'Old Title',
                problem_description: 'Old Problem',
                solution: 'Old Solution',
                category_id: null,
                product_module: null,
                severity: 'medium',
                status: 'draft',
                author_id: 'user1',
            };

            test('should update entry and create version', async () => {
                mockRepository.findKnowledgeEntryById
                    .mockResolvedValueOnce(existingEntry)
                    .mockResolvedValueOnce({
                        ...existingEntry,
                        title: 'New Title',
                        problem_description: 'New Problem',
                        solution: 'New Solution',
                        category_name: null,
                        author_name: 'Test User',
                        customer_id: null,
                        customer_name: null,
                        view_count: 0,
                        created_at: new Date(),
                        updated_at: new Date(),
                        deleted_at: null,
                    });
                mockAcl.ensureEditAccess.mockReturnValue(undefined);
                mockRepository.getLatestVersionNumber.mockResolvedValue(0);
                mockRepository.createKnowledgeVersion.mockResolvedValue(1);
                mockRepository.updateKnowledgeEntry.mockResolvedValue(undefined);
                mockRepository.getTagsForEntry.mockResolvedValue([]);

                const result = await knowledgeService.updateEntry(mockCtx, 1, {
                    title: 'New Title',
                    problemDescription: 'New Problem',
                    solution: 'New Solution',
                });

                expect(mockRepository.createKnowledgeVersion).toHaveBeenCalled();
                expect(mockRepository.updateKnowledgeEntry).toHaveBeenCalled();
                expect(result.title).toBe('New Title');
            });

            test('should throw 404 for non-existent entry', async () => {
                mockRepository.findKnowledgeEntryById.mockResolvedValue(null);

                await expect(knowledgeService.updateEntry(mockCtx, 999, { title: 'New' }))
                    .rejects.toThrow('Knowledge entry not found');
            });
        });

        describe('deleteEntry', () => {
            const mockCtx = { id: 'user1', role: 'Admin' };

            test('should soft delete entry', async () => {
                mockAcl.ensureDeleteAccess.mockReturnValue(undefined);
                mockRepository.findKnowledgeEntryById.mockResolvedValue({
                    id: 1,
                    title: 'Test Entry',
                });
                mockRepository.softDeleteKnowledgeEntry.mockResolvedValue(undefined);

                const result = await knowledgeService.deleteEntry(mockCtx, 1);

                expect(mockRepository.softDeleteKnowledgeEntry).toHaveBeenCalledWith(1);
                expect(result.deleted).toBe(true);
            });

            test('should throw 404 for non-existent entry', async () => {
                mockAcl.ensureDeleteAccess.mockReturnValue(undefined);
                mockRepository.findKnowledgeEntryById.mockResolvedValue(null);

                await expect(knowledgeService.deleteEntry(mockCtx, 999))
                    .rejects.toThrow('Knowledge entry not found');
            });
        });

        describe('restoreEntry', () => {
            const mockCtx = { id: 'user1', role: 'Admin' };

            test('should restore deleted entry', async () => {
                mockAcl.ensureDeleteAccess.mockReturnValue(undefined);
                mockRepository.restoreKnowledgeEntry.mockResolvedValue(undefined);
                mockRepository.findKnowledgeEntryById.mockResolvedValue({
                    id: 1,
                    title: 'Restored Entry',
                    problem_description: null,
                    solution: null,
                    category_id: null,
                    category_name: null,
                    product_module: null,
                    severity: 'medium',
                    status: 'draft',
                    author_id: 'user1',
                    author_name: 'Test User',
                    customer_id: null,
                    customer_name: null,
                    view_count: 0,
                    created_at: new Date(),
                    updated_at: new Date(),
                    deleted_at: null,
                });
                mockRepository.getTagsForEntry.mockResolvedValue([]);

                const result = await knowledgeService.restoreEntry(mockCtx, 1);

                expect(mockRepository.restoreKnowledgeEntry).toHaveBeenCalledWith(1);
                expect(result.id).toBe(1);
            });
        });
    });

    // ==================== Category Tests ====================
    describe('Category Service', () => {
        const mockCtx = { id: 'user1', role: 'Admin' };

        describe('createCategory', () => {
            test('should create category with valid data', async () => {
                mockAcl.ensureCategoryManageAccess.mockReturnValue(undefined);
                mockRepository.createKnowledgeCategory.mockResolvedValue(1);
                mockRepository.findKnowledgeCategoryById.mockResolvedValue({
                    id: 1,
                    name: 'General',
                    parent_id: null,
                    sort_order: 0,
                    created_at: new Date(),
                });

                const result = await knowledgeService.createCategory(mockCtx, { name: 'General' });

                expect(result.name).toBe('General');
            });

            test('should throw error for missing name', async () => {
                mockAcl.ensureCategoryManageAccess.mockReturnValue(undefined);

                await expect(knowledgeService.createCategory(mockCtx, {}))
                    .rejects.toThrow('Category name is required');
            });
        });

        describe('updateCategory', () => {
            test('should prevent self-reference', async () => {
                mockAcl.ensureCategoryManageAccess.mockReturnValue(undefined);
                mockRepository.findKnowledgeCategoryById.mockResolvedValue({
                    id: 1,
                    name: 'Category',
                });

                await expect(knowledgeService.updateCategory(mockCtx, 1, { parentId: 1 }))
                    .rejects.toThrow('Category cannot be its own parent');
            });

            test('should throw 404 for non-existent category', async () => {
                mockAcl.ensureCategoryManageAccess.mockReturnValue(undefined);
                mockRepository.findKnowledgeCategoryById.mockResolvedValue(null);

                await expect(knowledgeService.updateCategory(mockCtx, 999, { name: 'New' }))
                    .rejects.toThrow('Category not found');
            });
        });

        describe('deleteCategory', () => {
            test('should delete existing category', async () => {
                mockAcl.ensureCategoryManageAccess.mockReturnValue(undefined);
                mockRepository.findKnowledgeCategoryById.mockResolvedValue({ id: 1 });
                mockRepository.deleteKnowledgeCategory.mockResolvedValue(undefined);

                const result = await knowledgeService.deleteCategory(mockCtx, 1);

                expect(result.deleted).toBe(true);
            });
        });
    });

    // ==================== Tag Tests ====================
    describe('Tag Service', () => {
        const mockCtx = { id: 'user1', role: 'Admin' };

        describe('createTag', () => {
            test('should create new tag', async () => {
                mockAcl.ensureTagCreateAccess.mockReturnValue(undefined);
                mockRepository.findKnowledgeTagByName.mockResolvedValue(null);
                mockRepository.createKnowledgeTag.mockResolvedValue(1);
                mockRepository.findKnowledgeTagById.mockResolvedValue({
                    id: 1,
                    name: 'new-tag',
                    usage_count: 0,
                    created_at: new Date(),
                });

                const result = await knowledgeService.createTag(mockCtx, 'new-tag');

                expect(result.name).toBe('new-tag');
            });

            test('should return existing tag if name exists', async () => {
                mockAcl.ensureTagCreateAccess.mockReturnValue(undefined);
                mockRepository.findKnowledgeTagByName.mockResolvedValue({
                    id: 1,
                    name: 'existing-tag',
                    usage_count: 5,
                    created_at: new Date(),
                });

                const result = await knowledgeService.createTag(mockCtx, 'existing-tag');

                expect(mockRepository.createKnowledgeTag).not.toHaveBeenCalled();
                expect(result.name).toBe('existing-tag');
            });

            test('should throw error for empty name', async () => {
                mockAcl.ensureTagCreateAccess.mockReturnValue(undefined);

                await expect(knowledgeService.createTag(mockCtx, ''))
                    .rejects.toThrow('Tag name is required');
            });
        });

        describe('getTagList', () => {
            test('should return all tags', async () => {
                mockRepository.listKnowledgeTags.mockResolvedValue([
                    { id: 1, name: 'tag1', usage_count: 5, created_at: new Date() },
                    { id: 2, name: 'tag2', usage_count: 3, created_at: new Date() },
                ]);

                const result = await knowledgeService.getTagList();

                expect(result).toHaveLength(2);
            });
        });
    });

    // ==================== Version Tests ====================
    describe('Version Service', () => {
        const mockCtx = { id: 'user1', role: 'Admin' };

        describe('getEntryVersions', () => {
            test('should return paginated versions', async () => {
                mockRepository.findKnowledgeEntryById.mockResolvedValue({ id: 1 });
                mockRepository.listKnowledgeVersions.mockResolvedValue({
                    rows: [
                        {
                            id: 1,
                            entry_id: 1,
                            version_number: 1,
                            title: 'v1',
                            problem_description: null,
                            solution: null,
                            change_reason: null,
                            changed_by: 'user1',
                            changed_by_name: 'Test User',
                            created_at: new Date(),
                        },
                    ],
                    total: 1,
                    page: 1,
                    limit: 10,
                });

                const result = await knowledgeService.getEntryVersions(mockCtx, 1, { page: 1, limit: 10 });

                expect(result.data).toHaveLength(1);
                expect(result.data[0].versionNumber).toBe(1);
            });

            test('should throw 404 for non-existent entry', async () => {
                mockRepository.findKnowledgeEntryById.mockResolvedValue(null);

                await expect(knowledgeService.getEntryVersions(mockCtx, 999, { page: 1, limit: 10 }))
                    .rejects.toThrow('Knowledge entry not found');
            });
        });

        describe('restoreVersion', () => {
            test('should restore to previous version', async () => {
                mockRepository.findKnowledgeEntryById.mockResolvedValue({
                    id: 1,
                    author_id: 'user1',
                });
                mockAcl.ensureEditAccess.mockReturnValue(undefined);
                mockRepository.findKnowledgeVersionByNumber.mockResolvedValue({
                    id: 1,
                    entry_id: 1,
                    version_number: 1,
                    title: 'Old Title',
                    problem_description: 'Old Problem',
                    solution: 'Old Solution',
                });
                mockRepository.getLatestVersionNumber.mockResolvedValue(2);
                mockRepository.createKnowledgeVersion.mockResolvedValue(3);
                mockRepository.updateKnowledgeEntry.mockResolvedValue(undefined);

                await knowledgeService.restoreVersion(mockCtx, 1, 1);

                expect(mockRepository.createKnowledgeVersion).toHaveBeenCalledWith(
                    expect.objectContaining({
                        versionNumber: 3,
                    })
                );
                expect(mockRepository.updateKnowledgeEntry).toHaveBeenCalled();
            });

            test('should throw 404 for non-existent version', async () => {
                mockRepository.findKnowledgeEntryById.mockResolvedValue({ id: 1 });
                mockAcl.ensureEditAccess.mockReturnValue(undefined);
                mockRepository.findKnowledgeVersionByNumber.mockResolvedValue(null);

                await expect(knowledgeService.restoreVersion(mockCtx, 1, 999))
                    .rejects.toThrow('Version not found');
            });
        });
    });
});
