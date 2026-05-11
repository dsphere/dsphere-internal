import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check, FolderKanban } from 'lucide-react';

interface Project {
    id: string;
    name: string;
}

interface ProjectSingleSelectProps {
    projects: Project[];
    selectedProjectId: string;
    onChange: (projectId: string) => void;
    placeholder?: string;
    disabled?: boolean;
}

const ProjectSingleSelect: React.FC<ProjectSingleSelectProps> = ({
    projects,
    selectedProjectId,
    onChange,
    placeholder = 'Select project...',
    disabled = false
}) => {
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);
    const dropdownRef = useRef<HTMLDivElement>(null);

    const selectedProject = projects.find(p => p.id === selectedProjectId);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setIsDropdownOpen(false);
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const handleSelect = (projectId: string) => {
        onChange(projectId);
        setIsDropdownOpen(false);
    };

    return (
        <div className="relative" ref={dropdownRef}>
            <div
                onClick={() => !disabled && setIsDropdownOpen(!isDropdownOpen)}
                className={`w-full px-4 py-2 border border-gray-300 rounded-lg flex items-center justify-between cursor-pointer transition-colors ${disabled ? 'bg-gray-100 cursor-not-allowed' : 'hover:border-indigo-400 bg-white'
                    }`}
            >
                <div className="flex items-center gap-2 flex-1 min-w-0">
                    <FolderKanban size={16} className="text-gray-400 flex-shrink-0" />
                    {selectedProject ? (
                        <span className="text-gray-900 truncate">{selectedProject.name}</span>
                    ) : (
                        <span className="text-gray-400">{placeholder}</span>
                    )}
                </div>
                <ChevronDown
                    size={16}
                    className={`text-gray-400 transition-transform flex-shrink-0 ml-2 ${isDropdownOpen ? 'rotate-180' : ''}`}
                />
            </div>

            {isDropdownOpen && !disabled && (
                <div className="absolute top-full left-0 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-xl z-20 max-h-60 overflow-y-auto">
                    {projects.length === 0 ? (
                        <div className="px-4 py-8 text-center text-gray-500 text-sm">
                            No projects available
                        </div>
                    ) : (
                        projects.map((project) => {
                            const isSelected = project.id === selectedProjectId;
                            return (
                                <div
                                    key={project.id}
                                    onClick={() => handleSelect(project.id)}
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

export default ProjectSingleSelect;
