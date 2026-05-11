/**
 * Resource Type Service for delivery_center module.
 * Provides CRUD operations for resource_types table.
 */

import prisma from '../../utils/prisma.js';

const resourceTypeService = {
  /**
   * List all resource types for a tenant.
   * @param {string} tenantId
   * @returns {Promise<Array>}
   */
  async findAll(tenantId) {
    return prisma.resource_types.findMany({
      where: { tenant_id: tenantId },
      orderBy: { created_at: 'asc' },
    });
  },

  /**
   * Get a single resource type by ID.
   * @param {string} id
   * @param {string} tenantId
   * @returns {Promise<Object|null>}
   */
  async findOne(id, _tenantId) {
    return prisma.resource_types.findUnique({
      where: { id, tenant_id: _tenantId },
    });
  },

  /**
   * Create a new resource type.
   * @param {Object} data - { name, description?, fields, tenantId }
   * @returns {Promise<Object>}
   */
  async create(data) {
    const { name, description, fields, category, tenantId } = data;
    return prisma.resource_types.create({
      data: {
        name,
        description: description || null,
        fields: fields || [],
        category: category || null,
        tenant_id: tenantId,
      },
    });
  },

  /**
   * Update an existing resource type.
   * @param {string} id
   * @param {Object} data - { name?, description?, fields? }
   * @param {string} tenantId
   * @returns {Promise<Object>}
   */
  async update(id, data, _tenantId) {
    const updateData = {};
    if (data.name !== undefined) updateData.name = data.name;
    if (data.description !== undefined) updateData.description = data.description;
    if (data.fields !== undefined) updateData.fields = data.fields;
    if (data.category !== undefined) updateData.category = data.category;

    return prisma.resource_types.update({
      where: { id, tenant_id: _tenantId },
      data: updateData,
    });
  },

  /**
   * Delete a resource type. System types cannot be deleted.
   * @param {string} id
   * @param {string} tenantId
   * @returns {Promise<Object>}
   */
  async delete(id, _tenantId) {
    const rt = await prisma.resource_types.findUnique({ where: { id, tenant_id: _tenantId } });
    if (!rt) throw new Error('Resource type not found');
    if (rt.is_system) throw new Error('Cannot delete system resource type');
    return prisma.resource_types.delete({ where: { id, tenant_id: _tenantId } });
  },
};

export { resourceTypeService };
