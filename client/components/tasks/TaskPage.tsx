import React from 'react';
import { useLanguage } from '../../contexts/useLanguage';

const TaskPage: React.FC = () => {
    const { t } = useLanguage();

    return (
        <div className="p-6">
            <h1 className="text-2xl font-bold mb-4">{t('tasks.page.title')}</h1>
            <div className="bg-white rounded-lg shadow p-6">
                <p className="text-gray-500">{t('tasks.page.description')}</p>
            </div>
        </div>
    );
};

export default TaskPage;
