
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ProjectEvent, ProjectEventTag } from '../../types';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { Clock, User, CheckCircle2, AlertTriangle, FileText, Loader2, Plus, Edit2, Trash2, Tag } from 'lucide-react';
import ProjectEventDrawer from './ProjectEventDrawer';
import ConfirmDialog from '../uicontrols/ConfirmDialog';
import { useDialog } from '../../hooks/useDialog';

interface ProjectDrawerHistoryProps {
  projectId: string;
}

const FEISHU_ASYNC_IMAGE_TAG_REGEX = /<img\b[^>]*\bsrc=(['"])(https?:\/\/[^"' >]*feishu\.cn\/space\/api\/box\/stream\/download\/asynccode\/\?code=[^"' >]+)\1[^>]*>/gi;

const normalizeEventDescriptionHtml = (html: string): string => {
  if (!html) return '';
  // Feishu asynccode image URLs are short-lived and often expire when rendering history later.
  // Render them as links to avoid repeated browser 400 image fetch noise.
  return html.replace(
    FEISHU_ASYNC_IMAGE_TAG_REGEX,
    (_match, _quote, src) => `<a href="${src}" target="_blank" rel="noreferrer">Open Feishu Image</a>`
  );
};

const ProjectDrawerHistory: React.FC<ProjectDrawerHistoryProps> = ({ projectId }) => {
  const { t } = useLanguage();
  const { dialogConfig, showDialog, closeDialog } = useDialog();
  const [events, setEvents] = useState<ProjectEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchParams, setSearchParams] = useSearchParams();

  // Filter state
  const [allTags, setAllTags] = useState<ProjectEventTag[]>([]);

  const updateParams = (newParams: Record<string, string | null>) => {
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      Object.entries(newParams).forEach(([key, value]) => {
        if (value === null) {
          next.delete(key);
        } else {
          next.set(key, value);
        }
      });
      return next;
    }, { replace: true });
  };

  const historyId = searchParams.get('historyId');
  const isCalendarReadonly = searchParams.get('calendarReadonly') === '1';
  const isDrawerOpen = !!historyId;

  const editingEvent = useMemo(() => {
    if (!historyId || historyId === 'new') return null;
    return events.find(e => e.id === historyId) || null;
  }, [events, historyId]);

  const selectedTagIds = useMemo(() => {
    const raw = searchParams.get('historyTags') || '';
    return raw
      .split(',')
      .map((id) => Number.parseInt(String(id).trim(), 10))
      .filter((id) => Number.isFinite(id));
  }, [searchParams]);
  const selectedCreators = useMemo(() => {
    const raw = searchParams.get('historyCreators') || '';
    return raw
      .split(',')
      .map((name) => String(name || '').trim())
      .filter(Boolean);
  }, [searchParams]);
  const startDate = String(searchParams.get('historyStartDate') || '');
  const endDate = String(searchParams.get('historyEndDate') || '');
  const historySearch = String(searchParams.get('historySearch') || '').trim().toLowerCase();
  const hasActiveFilters = selectedTagIds.length > 0 || selectedCreators.length > 0 || startDate || endDate || Boolean(historySearch);

  useEffect(() => {
    loadTags();
  }, [projectId]);

  const loadTags = async () => {
    try {
      const data = await api.getProjectEventTags();
      setAllTags(data);
    } catch (error) {
      console.error('Failed to load tags', error);
    }
  };

  const loadEvents = useCallback(async (filters?: {
    tagIds?: number[];
    createdBy?: string[];
    startDate?: string;
    endDate?: string;
  }) => {
    try {
      setLoading(true);
      const data = await api.getProjectEvents(projectId, filters);
      setEvents(data);
    } catch (error) {
      console.error("Failed to load events", error);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  const applyFilters = useCallback(() => {
    const filters: any = {};
    if (selectedTagIds.length > 0) filters.tagIds = selectedTagIds;
    if (selectedCreators.length > 0) filters.createdBy = selectedCreators;
    if (startDate) filters.startDate = startDate;
    if (endDate) filters.endDate = endDate;
    loadEvents(Object.keys(filters).length > 0 ? filters : undefined);
  }, [selectedTagIds, selectedCreators, startDate, endDate, loadEvents]);

  useEffect(() => {
    applyFilters();
  }, [selectedTagIds, selectedCreators, startDate, endDate, projectId]);

  const filteredEvents = useMemo(() => {
    if (!historySearch) return events;
    return events.filter((event) => {
      const tagText = (event.tags || []).map((tag) => tag.name).join(' ');
      const haystack = [
        event.type,
        event.createdBy,
        tagText,
        event.description
      ]
        .map((part) => String(part || '').toLowerCase())
        .join(' ');
      return haystack.includes(historySearch);
    });
  }, [events, historySearch]);

  const handleSave = async (formData: any) => {
    if (editingEvent?.id) {
      try {
        const updatedEvent = await api.updateProjectEvent(projectId, {
          ...editingEvent,
          ...formData
        });
        setEvents(prev => prev.map(e => e.id === updatedEvent.id ? updatedEvent : e));
        updateParams({ historyId: null, calendarReadonly: null });
      } catch (error) {
        console.error("Failed to update event", error);
      }
    } else {
      try {
        const event = await api.addProjectEvent(projectId, {
          description: formData.description,
          type: formData.type,
          tagIds: formData.tagIds
        });
        setEvents(prev => [event, ...prev]);
        updateParams({ historyId: null, calendarReadonly: null });
      } catch (error) {
        console.error("Failed to create event", error);
      }
    }
  };

  const handleDelete = (event: ProjectEvent) => {
    showDialog(
      t('dialog.confirmDelete.title'),
      t('dialog.confirmDelete.message'),
      'danger',
      async () => {
        try {
          await api.deleteProjectEvent(projectId, event.id);
          setEvents(prev => prev.filter(e => e.id !== event.id));
          if (historyId === event.id) {
            updateParams({ historyId: null, calendarReadonly: null });
          }
        } catch (error) {
          console.error("Failed to delete event", error);
        }
        closeDialog();
      },
      t('common.delete')
    );
  };

  const getEventIcon = (type: string) => {
    switch (type) {
      case 'Milestone': return <CheckCircle2 size={16} className="text-green-600" />;
      case 'Issue': return <AlertTriangle size={16} className="text-red-600" />;
      default: return <FileText size={16} className="text-blue-600" />;
    }
  };

  const getEventColor = (type: string) => {
    switch (type) {
      case 'Milestone': return 'bg-green-50 border-green-200';
      case 'Issue': return 'bg-red-50 border-red-200';
      default: return 'bg-white border-gray-200';
    }
  };

  return (
    <>
      <div className="space-y-4">
        {/* Timeline */}
        <div className="space-y-4 pr-2">
          {loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="animate-spin text-gray-400" size={24} />
            </div>
          ) : filteredEvents.length === 0 ? (
            <div className="text-center py-10 text-gray-400 text-sm bg-gray-50 rounded-xl border border-dashed border-gray-200">
              {hasActiveFilters ? t('project.history.noFilterResults') : t('project.history.noEvents')}
            </div>
          ) : (
            <div className="relative before:absolute before:inset-0 before:ml-6 before:w-0.5 before:bg-gray-200">
              {filteredEvents.map((event) => (
                <div key={event.id} className="relative pl-12 py-2 group">
                  {/* Timeline Dot */}
                  <div className="absolute left-4 top-4 w-4 h-4 -ml-2 rounded-full border-2 border-white shadow-sm z-10 flex items-center justify-center bg-white">
                    <div className={`w-2 h-2 rounded-full ${event.type === 'Milestone' ? 'bg-green-500' :
                      event.type === 'Issue' ? 'bg-red-500' : 'bg-blue-500'
                      }`}></div>
                  </div>

                  {/* Card */}
                  <div className={`p-4 rounded-xl border shadow-sm ${getEventColor(event.type)} transition-shadow hover:shadow-md overflow-x-auto`}>
                    <div className="flex justify-between items-start mb-2">
                      <div className="flex items-center gap-2">
                        <div className="p-1.5 rounded-md bg-white border border-gray-100 shadow-sm">
                          {getEventIcon(event.type)}
                        </div>
                        <span className="text-xs font-bold uppercase tracking-wider text-gray-500">{event.type}</span>
                      </div>
                      <div className="flex items-center gap-3 text-xs text-gray-400">
                        <span className="flex items-center gap-1">
                          <User size={12} /> {event.createdBy}
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock size={12} /> {new Date(event.createdAt).toLocaleString()}
                        </span>

                        {/* Actions */}
                        <div className="flex items-center gap-1 pl-2 border-l border-gray-200 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            onClick={() => updateParams({ historyId: event.id, calendarReadonly: null })}
                            className="p-1 text-gray-400 hover:text-blue-600 rounded hover:bg-blue-50 transition-colors"
                            title={t('common.edit')}
                          >
                            <Edit2 size={12} />
                          </button>
                          <button
                            onClick={() => handleDelete(event)}
                            className="p-1 text-gray-400 hover:text-red-600 rounded hover:bg-red-50 transition-colors"
                            title={t('common.delete')}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Tags */}
                    {event.tags && event.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1 mb-2">
                        {event.tags.map(tag => (
                          <span key={tag.id} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-600 border border-indigo-100">
                            <Tag size={10} />
                            {tag.name}
                          </span>
                        ))}
                      </div>
                    )}

                    <div
                      className="text-sm text-gray-700 prose prose-sm max-w-none prose-p:my-1 prose-ul:my-1 prose-img:rounded-lg"
                      dangerouslySetInnerHTML={{ __html: normalizeEventDescriptionHtml(event.description || '') }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Event Drawer */}
      <ProjectEventDrawer
        key={editingEvent?.id || historyId || 'new'}
        isOpen={isDrawerOpen}
        onClose={() => updateParams({ historyId: null, calendarReadonly: null })}
        initialData={editingEvent}
        onSave={handleSave}
        allTags={allTags}
        onTagsChange={setAllTags}
        readOnly={isCalendarReadonly}
      />

      <ConfirmDialog {...dialogConfig} onCancel={closeDialog} />
    </>
  );
};

export default ProjectDrawerHistory;
