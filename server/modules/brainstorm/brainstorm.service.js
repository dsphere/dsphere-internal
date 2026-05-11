import { PrismaClient } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';
import { requireTenantId } from '../../utils/tenantScope.js';

const prisma = new PrismaClient();

export const getIdeas = async (tenantId = null) => {
    const where = tenantId ? { tenant_id: tenantId } : {};
    const ideas = await prisma.brainstorm_ideas.findMany({
        where,
        orderBy: {
            created_at: 'desc'
        }
    });

    // Manually count votes for each idea
    const ideasWithVotes = await Promise.all(
        ideas.map(async (idea) => {
            const voteCount = await prisma.brainstorm_votes.count({
                where: { idea_id: idea.id, tenant_id: idea.tenant_id }
            });
            return {
                ...idea,
                votes: voteCount
            };
        })
    );

    return ideasWithVotes;
};

export const createIdea = async (data, tenantId = null) => {
    const tid = requireTenantId(tenantId, 'createIdea');
    const id = uuidv4();
    const createData = {
        id,
        title: data.title,
        description: data.description,
        author_id: data.author_id,
        author_name: data.author_name,
        tags: data.tags,
        tenant_id: tid,
        created_at: new Date()
    };
    return await prisma.brainstorm_ideas.create({ data: createData });
};

export const updateIdea = async (id, data, _userId) => {
    // Check if idea exists
    const idea = await prisma.brainstorm_ideas.findUnique({ where: { id } });
    if (!idea) throw new Error('Idea not found');

    return await prisma.brainstorm_ideas.update({
        where: { id },
        data: {
            title: data.title,
            description: data.description,
            tags: data.tags,
            updated_at: new Date()
        }
    });
};

export const voteIdea = async (ideaId, userId) => {
    try {
        const existing = await prisma.brainstorm_votes.findUnique({
            where: {
                idea_id_voter_id: {
                    idea_id: ideaId,
                    voter_id: userId
                }
            }
        });

        if (existing) {
            // Unvote
            await prisma.brainstorm_votes.delete({
                where: {
                    idea_id_voter_id: {
                        idea_id: ideaId,
                        voter_id: userId
                    }
                }
            });
            return { voted: false };
        } else {
            // Vote
            await prisma.brainstorm_votes.create({
                data: {
                    id: uuidv4(),
                    idea_id: ideaId,
                    voter_id: userId,
                    created_at: new Date()
                }
            });
            return { voted: true };
        }
    } catch (error) {
        console.error('Error toggling vote:', error);
        throw error;
    }
};

export const deleteIdea = async (id, _userId) => {
    const tid = requireTenantId(null, 'deleteIdea');
    const idea = await prisma.brainstorm_ideas.findUnique({ where: { id, tenant_id: tid } });
    if (!idea) throw new Error('Idea not found');

    // Only author or admin can delete? Let's assume user.id matches author_id for now or skip check
    return await prisma.brainstorm_ideas.delete({
        where: { id }
    });
};
