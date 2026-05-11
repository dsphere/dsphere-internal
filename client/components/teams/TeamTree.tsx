import React, { useState, useEffect } from 'react';
import { Team, SalesMember } from '../../types'; // Update imports
import { api } from '../../services/api';
import { Plus, Folder, FolderOpen, Edit2, Trash2, X, Check, User } from 'lucide-react'; // Update imports
import { useLanguage } from '../../contexts/useLanguage';
import { useNotification } from '../../contexts/useNotification';
import ConfirmDialog from '../uicontrols/ConfirmDialog';

interface TeamTreeProps {
    onSelectTeam: (teamId: string | null) => void;
    selectedTeamId: string | null;
    allMembers?: SalesMember[]; // Add prop
    /** Show org management actions (from permission checks, not role name). */
    canManage?: boolean;
}

interface TeamDialogProps {
    isOpen: boolean;
    onClose: () => void;
    team: Partial<Team> | null;
    onSave: (team: Partial<Team>) => Promise<void>;
    allMembers?: SalesMember[];
}

const TeamDialog: React.FC<TeamDialogProps> = ({ isOpen, onClose, team, onSave, allMembers }) => {
    const [formData, setFormData] = useState<Partial<Team>>({});

    useEffect(() => {
        if (team) {
            setFormData({ ...team });
        } else {
            setFormData({ name: '', managerId: '' });
        }
    }, [team, isOpen]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        await onSave(formData);
        onClose();
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 bg-black/30 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden">
                <div className="px-6 py-4 border-b border-gray-100 bg-gray-50 flex justify-between items-center">
                    <h3 className="font-bold text-gray-800">{team?.id ? 'Edit Team' : 'Create New Team'}</h3>
                    <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={20} /></button>
                </div>
                <form onSubmit={handleSubmit} className="p-6 space-y-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 mb-1">Team Name</label>
                        <input
                            required
                            value={formData.name || ''}
                            onChange={e => setFormData({ ...formData, name: e.target.value })}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none"
                            autoFocus
                        />
                    </div>
                    {allMembers && (
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">Team Manager</label>
                            <div className="relative">
                                <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                                <select
                                    value={formData.managerId || ''}
                                    onChange={e => setFormData({ ...formData, managerId: e.target.value || undefined })} // Handle empty string as undefined
                                    className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white appearance-none"
                                >
                                    <option value="">No Manager</option>
                                    {allMembers.map(m => (
                                        <option key={m.id} value={m.id}>{m.name}</option>
                                    ))}
                                </select>
                            </div>
                            <p className="text-xs text-gray-400 mt-1">Managers will be automatically assigned to new members of this team.</p>
                        </div>
                    )}
                    <div className="flex justify-end gap-2 pt-2">
                        <button type="button" onClick={onClose} className="px-4 py-2 border rounded-lg hover:bg-gray-50 text-gray-700 font-medium">Cancel</button>
                        <button type="submit" className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium">Save</button>
                    </div>
                </form>
            </div>
        </div>
    );
};

const TeamTree: React.FC<TeamTreeProps> = ({ onSelectTeam, selectedTeamId, allMembers, canManage = false }) => {
    const { t } = useLanguage();
    const { showNotification, showApiError } = useNotification();
    const [teams, setTeams] = useState<Team[]>([]);
    const [loading, setLoading] = useState(true);
    const [expanded, setExpanded] = useState<Record<string, boolean>>({});

    // Dialog State
    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [editingTeam, setEditingTeam] = useState<Partial<Team> | null>(null);
    const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

    useEffect(() => {
        loadTeams();
    }, []);

    const loadTeams = async () => {
        try {
            const data = await api.getTeams();
            setTeams(data);
        } catch (err) {
            console.error('Failed to load teams', err);
            showApiError(err, t('error.load.generic') || 'Failed to load');
        } finally {
            setLoading(false);
        }
    };

    const handleCreateStart = () => {
        setEditingTeam(null);
        setIsDialogOpen(true);
    };

    const handleEditStart = (team: Team) => {
        setEditingTeam(team);
        setIsDialogOpen(true);
    };

    const handleSaveTeam = async (teamData: Partial<Team>) => {
        try {
            if (teamData.id) {
                await api.updateTeam(teamData as Team); // Cast or refine type
                showNotification('Team updated successfully', 'success');
            } else {
                await api.createTeam(teamData as any);
                showNotification('Team created successfully', 'success');
            }
            loadTeams();
            setIsDialogOpen(false);
        } catch (err) {
            console.error(err);
            showNotification('Failed to save team', 'error');
        }
    };

    const handleDelete = async () => {
        if (!deleteConfirm) return;
        try {
            await api.deleteTeam(deleteConfirm);
            loadTeams();
            setDeleteConfirm(null);
            showNotification('Team deleted successfully', 'success');
            if (selectedTeamId === deleteConfirm) {
                onSelectTeam(null);
            }
        } catch (err) {
            showNotification('Failed to delete team', 'error');
        }
    };

    const toggleExpand = (id: string, e: React.MouseEvent) => {
        e.stopPropagation();
        setExpanded(prev => ({ ...prev, [id]: !prev[id] }));
    };

    if (loading) return <div className="p-4 text-gray-400 text-sm">Loading teams...</div>;

    return (
        <div className="bg-gray-50 border-r border-gray-200 w-64 flex-shrink-0 flex flex-col h-full">
            <div className="p-4 border-b border-gray-200 flex justify-between items-center bg-white">
                <h3 className="font-semibold text-gray-700">Organization</h3>
                {canManage && (
                    <button
                        onClick={handleCreateStart}
                        className="p-1.5 rounded hover:bg-gray-100 text-blue-600 transition-colors"
                        title="Create Team"
                    >
                        <Plus size={18} />
                    </button>
                )}
            </div>

            <div className="flex-1 overflow-y-auto p-2">
                <div
                    onClick={() => onSelectTeam(null)}
                    className={`
                        flex items-center gap-2 p-2 rounded-lg cursor-pointer mb-1 text-sm font-medium transition-colors
                        ${selectedTeamId === null ? 'bg-blue-50 text-blue-700' : 'text-gray-700 hover:bg-gray-100'}
                    `}
                >
                    <FolderOpen size={16} className={selectedTeamId === null ? 'text-blue-500' : 'text-gray-400'} />
                    All Members
                </div>

                {teams.map(team => (
                    <div key={team.id} className="mb-1 group">
                        <div
                            onClick={() => onSelectTeam(team.id)}
                            className={`
                                flex items-center justify-between p-2 rounded-lg cursor-pointer text-sm transition-colors group
                                ${selectedTeamId === team.id ? 'bg-blue-50 text-blue-700 font-medium' : 'text-gray-700 hover:bg-gray-100'}
                            `}
                        >
                            <div className="flex items-center gap-2 overflow-hidden flex-1">
                                <Folder size={16} className={selectedTeamId === team.id ? 'text-blue-500' : 'text-gray-400'} />
                                <div className="truncate flex flex-col items-start leading-tight">
                                    <span>{team.name}</span>
                                    {team.managerName && (
                                        <span className="text-[10px] text-gray-400 flex items-center gap-1">
                                            <User size={8} /> {team.managerName}
                                        </span>
                                    )}
                                </div>
                            </div>

                            {canManage && (
                                <div className="hidden group-hover:flex items-center">
                                    <button
                                        onClick={(e) => { e.stopPropagation(); handleEditStart(team); }}
                                        className="p-1 hover:bg-gray-200 rounded text-gray-500 hover:text-blue-600"
                                    >
                                        <Edit2 size={12} />
                                    </button>
                                    <button
                                        onClick={(e) => { e.stopPropagation(); setDeleteConfirm(team.id); }}
                                        className="p-1 hover:bg-gray-200 rounded text-gray-500 hover:text-red-600"
                                    >
                                        <Trash2 size={12} />
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                ))}
            </div>

            {/* Modals */}
            <TeamDialog
                isOpen={isDialogOpen}
                onClose={() => setIsDialogOpen(false)}
                team={editingTeam}
                onSave={handleSaveTeam}
                allMembers={allMembers}
            />

            <ConfirmDialog
                isOpen={!!deleteConfirm}
                title="Delete Team"
                message="Are you sure you want to delete this team? Members will be unassigned."
                onConfirm={handleDelete}
                onCancel={() => setDeleteConfirm(null)}
                variant="danger"
            />
        </div>
    );
};

export default TeamTree;
