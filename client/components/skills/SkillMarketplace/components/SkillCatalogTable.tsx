import React from 'react';
import { Download } from 'lucide-react';
import ListHoverActionButton from '../../../uicontrols/ListHoverActionButton';
import UserNameAvatar from '../../../uicontrols/UserNameAvatar';
import { SkillItem } from '../types';

interface SkillCatalogTableProps {
  loading: boolean;
  skills: SkillItem[];
  installInProgressBySkillId: Record<string, boolean>;
  onInstall: (skill: SkillItem) => void;
  onOpenSkill: (skill: SkillItem) => void;
}

const SkillCatalogTable: React.FC<SkillCatalogTableProps> = ({
  loading,
  skills,
  installInProgressBySkillId,
  onInstall,
  onOpenSkill
}) => (
  <div className="overflow-x-auto">
    <table className="w-full text-left border-collapse">
      <thead>
        <tr className="bg-gray-50 text-gray-600 text-sm uppercase tracking-wider border-b border-gray-200">
          <th className="px-6 py-4 font-medium">Skill</th>
          <th className="px-6 py-4 font-medium">Version</th>
          <th className="px-6 py-4 font-medium">Owner</th>
          <th className="px-6 py-4 font-medium text-center align-middle">Status</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-gray-100">
        {loading ? (
          <tr>
            <td colSpan={4} className="py-16 text-center text-gray-400 text-sm">Loading skills...</td>
          </tr>
        ) : skills.length <= 0 ? (
          <tr>
            <td colSpan={4} className="py-16 text-center text-gray-400 text-sm">No skills found.</td>
          </tr>
        ) : skills.map((skill) => {
          const installInProgress = Boolean(installInProgressBySkillId[skill.id]);
          const installLabel = installInProgress ? 'Installing...' : 'Install';
          return (
            <tr
              key={skill.id}
              className="group cursor-pointer hover:bg-indigo-50/40 transition-colors"
              onClick={() => onOpenSkill(skill)}
            >
              <td className="px-6 py-4 text-sm text-gray-700">
                <div className="font-medium text-gray-800">{skill.name}</div>
                <div className="text-xs text-gray-500 mt-1">{skill.description || 'No description'}</div>
                {Array.isArray(skill.tags) && skill.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-2">
                    {skill.tags.map((tag) => (
                      <span key={`${skill.id}-${tag}`} className="inline-flex px-2 py-0.5 rounded-full text-xs bg-gray-100 text-gray-600">
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </td>
              <td className="px-6 py-4 text-sm text-gray-700">{skill.version || '-'}</td>
              <td className="px-6 py-4 text-sm text-gray-700">
                <UserNameAvatar
                  name={skill.createdByName || '-'}
                  avatarUrl={skill.createdByAvatarUrl || undefined}
                  avatarSize={22}
                  textClassName="text-sm text-gray-700"
                />
              </td>
              <td className="px-6 py-4 text-sm text-center align-middle">
                <div className="relative flex min-h-[32px] items-center justify-center">
                  <span className={`inline-flex whitespace-nowrap px-2.5 py-1 rounded-full text-xs font-medium ${
                    skill.installed ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'
                  }`}>
                    {skill.installed ? 'Installed' : 'Not Installed'}
                  </span>
                  {!skill.installed ? (
                    <ListHoverActionButton
                      disabled={installInProgress}
                      variant="primary"
                      title={installLabel}
                      onClick={(event) => {
                        onInstall(skill);
                      }}
                      icon={<Download size={12} aria-hidden />}
                      label={installLabel}
                      className="absolute right-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100"
                    />
                  ) : null}
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);

export default SkillCatalogTable;
