import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, X, FolderKanban, Check } from 'lucide-react';

interface Project {
    id: string;
    name: string;
}

interface ProjectMultiSelectProps {
    projects: Project[];
    selectedIds: string[];
    onChange: (selectedIds: string[]) => void;
    placeholder?: string;
    disabled?: boolean;
}

const ProjectMultiSelect: React.FC<ProjectMultiSelectProps> = ({
    projects,
    selectedIds,
    onChange,
    placeholder = 'Select projects...',
    disabled = false
}) => {
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);
    const dropdownRef = useRef<HTMLDivElement>(null);

    const selectedProjects = projects.filter(p => selectedIds.includes(p.id));

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setIsDropdownOpen(false);
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const toggleProject = (projectId: string) => {
        if (selectedIds.includes(projectId)) {
            onChange(selectedIds.filter(id => id !== projectId));
        } else {
            onChange([...selectedIds, projectId]);
        }
    };

    const removeProject = (projectId: string, e: React.MouseEvent) => {
        e.stopPropagation();
        onChange(selectedIds.filter(id => id !== projectId));
    };

    return (
        <div className="relative" ref={dropdownRef}>
            <div
                onClick={() => !disabled && setIsDropdownOpen(!isDropdownOpen)}
                className={`w-full min-h-[42px] px-4 py-2 border border-gray-300 rounded-lg cursor-pointer transition-colors ${disabled ? 'bg-gray-100 cursor-not-allowed' : 'hover:border-indigo-400 bg-white'
                    }`}
            >
                <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5 flex-1 min-w-0">
                        {selectedProjects.length === 0 ? (
                            <span className="text-gray-400 text-sm py-0.5">{placeholder}</span>
                        ) : (
                            selectedProjects.map((project) => (
                                <span
                                    key={project.id}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 bg-indigo-50 text-indigo-700 text-xs rounded border border-indigo-200"
                                >
                                    <FolderKanban size={12} />
                                    <span className="max-w-[120px] truncate">{project.name}</span>
                                    {!disabled && (
                                        <button
                                            onClick={(e) => removeProject(project.id, e)}
                                            className="hover:bg-indigo-100 rounded-full p-0.5"
                                        >
                                            <X size={12} />
                                        </button>
                                    )}
                                </span>
                            ))
                        )}
                    </div>
                    <ChevronDown
                        size={16}
                        className={`text-gray-400 transition-transform flex-shrink-0 ${isDropdownOpen ? 'rotate-180' : ''}`}
                    />
                </div>
            </div>

            {isDropdownOpen && !disabled && (
                <div className="absolute top-full left-0 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-xl z-20 max-h-60 overflow-y-auto">
                    {projects.length === 0 ? (
                        <div className="px-4 py-8 text-center text-gray-500 text-sm">
                            No projects available
                        </div>
                    ) : (
                        projects.map((project) => {
                            const isSelected = selectedIds.includes(project.id);
                            return (
                                <div
                                    key={project.id}
                                    onClick={() => toggleProject(project.id)}
                                    className={`px-4 py-2.5 cursor-pointer transition-colors flex items-center justify-between ${isSelected
                                            ? 'bg-indigo-50 hover:bg-indigo-100'
                                            : 'hover:bg-gray-50'
                                        }`}
                                >
                                    <div className="flex items-center gap-2 flex-1 min-w-0">
                                        <FolderKanban size={14} className="text-gray-400 flex-shrink-0" />
                                        <p className={`text-sm truncate ${isSelected ? 'font-medium text-indigo-700' : 'text-gray-700'}`}>
                                            {project.name}
                                        </p>
                                    </div>
                                    {isSelected && (
                                        <Check size={16} className="text-indigo-600 flex-shrink-0" />
                                    )}
                                </div>
                            );
                        })
                    )}
                </div>
            )}
        </div>
    );
};

export default ProjectMultiSelect;
