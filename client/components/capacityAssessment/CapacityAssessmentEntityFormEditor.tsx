import React from 'react';
import CapacityAssessmentCollectionFormEditor, {
  type CapacityAssessmentCollectionEntity,
} from './CapacityAssessmentCollectionFormEditor';
import CapacityAssessmentTemplateFormEditor from './CapacityAssessmentTemplateFormEditor';

/** All capacity admin drawer entities (same payload shape as API). */
export type CapacityAssessmentEntityFormKind = 'templates' | CapacityAssessmentCollectionEntity;

export type CapacityAssessmentEntityFormEditorProps = {
  entity: CapacityAssessmentEntityFormKind;
  initialJsonText: string;
  onChange: (nextJsonText: string) => void;
};

/**
 * Single entry for editing any `cap_*` admin row as a form (no JSON body editor).
 */
const CapacityAssessmentEntityFormEditor: React.FC<CapacityAssessmentEntityFormEditorProps> = ({
  entity,
  initialJsonText,
  onChange,
}) => {
  if (entity === 'templates') {
    return <CapacityAssessmentTemplateFormEditor initialJsonText={initialJsonText} onChange={onChange} />;
  }
  return (
    <div className="capacity-assessment-entity-form-editor">
      <CapacityAssessmentCollectionFormEditor entity={entity} initialJsonText={initialJsonText} onChange={onChange} />
    </div>
  );
};

export default CapacityAssessmentEntityFormEditor;
