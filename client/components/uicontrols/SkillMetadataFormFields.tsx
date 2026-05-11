import React from 'react';

interface SkillMetadataFormValues {
  name: string;
  description: string;
  version: string;
  tagsText: string;
}

interface SkillMetadataFormFieldsProps {
  values: SkillMetadataFormValues;
  onChange: (next: SkillMetadataFormValues) => void;
  compact?: boolean;
}

const inputClassName = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500';

const SkillMetadataFormFields: React.FC<SkillMetadataFormFieldsProps> = ({
  values,
  onChange,
  compact = false
}) => {
  const layoutClass = compact ? 'grid grid-cols-1 md:grid-cols-2 gap-3' : 'space-y-3';

  return (
    <div className={layoutClass}>
      <div className={compact ? 'md:col-span-2' : ''}>
        <label className="block text-sm font-medium text-gray-700 mb-1">Skill Name</label>
        <input
          type="text"
          value={values.name}
          onChange={(event) => onChange({ ...values, name: event.target.value })}
          placeholder="Skill Name"
          className={inputClassName}
        />
      </div>
      <div className={compact ? 'md:col-span-2' : ''}>
        <label className="block text-sm font-medium text-gray-700 mb-1">Description</label>
        <textarea
          value={values.description}
          onChange={(event) => onChange({ ...values, description: event.target.value })}
          placeholder="Description"
          rows={compact ? 3 : 2}
          className={`${inputClassName} resize-none`}
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Version</label>
        <input
          type="text"
          value={values.version}
          onChange={(event) => onChange({ ...values, version: event.target.value })}
          placeholder="Version"
          className={inputClassName}
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Tags</label>
        <input
          type="text"
          value={values.tagsText}
          onChange={(event) => onChange({ ...values, tagsText: event.target.value })}
          placeholder="Tags (comma-separated)"
          className={inputClassName}
        />
      </div>
    </div>
  );
};

export default SkillMetadataFormFields;
