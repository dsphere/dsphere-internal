import React from 'react';
import RDTaskPage from './RDTaskPage';

/** R&D workspace: global task list only (no rd_projects roster). DB project_id may still exist for history. */
const RDProjectList: React.FC = () => <div className="flex-1 overflow-hidden"><RDTaskPage projects={[]} /></div>;

export default RDProjectList;
