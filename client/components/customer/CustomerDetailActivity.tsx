
import React, { useState } from 'react';
import { Interaction, InteractionType, Contact } from '../../types';
import { Loader2, Send, Users, User } from 'lucide-react';
import { useLanguage } from '../../contexts/useLanguage';
import { useAuth } from '../../contexts/useAuth';
import { api } from '../../services/api';
import RichTextEditor from '../uicontrols/RichTextEditor';

interface CustomerDetailActivityProps {
  interactions: Interaction[];
  contacts?: Contact[];
  isLoading: boolean;
  onAddInteraction: (note: string, contactId?: string) => Promise<void>;
}

const CustomerDetailActivity: React.FC<CustomerDetailActivityProps> = ({ interactions, contacts = [], isLoading, onAddInteraction }) => {
  const { t } = useLanguage();
  const { user } = useAuth();

  // Form State
  const [htmlContent, setHtmlContent] = useState('');
  const [selectedContactId, setSelectedContactId] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editorKey, setEditorKey] = useState(0); // Used to force reset the editor

  const handleSubmit = async () => {
    // Basic validation: Strip HTML tags to check for real text content
    const textContent = htmlContent.replace(/<[^>]*>?/gm, '').trim();
    // Allow submission if there are images/iframes even if no text
    const hasMedia = htmlContent.includes('<img') || htmlContent.includes('<iframe');

    if ((!textContent && !hasMedia) || isSubmitting) return;

    setIsSubmitting(true);
    try {
      await onAddInteraction(htmlContent, selectedContactId || undefined);
      setHtmlContent(''); // Clear state
      setSelectedContactId('');
      setEditorKey(prev => prev + 1); // Force re-render of editor to clear content
    } catch (err) {
      console.error("Error submitting log:", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  const getContactName = (id?: string) => {
    if (!id) return null;
    return contacts.find(c => c.id === id)?.name || id;
  };

  return (
    <div className="space-y-6">
      {/* Editor Section */}
      <div className="space-y-3 bg-white p-1 rounded-xl shadow-sm border border-gray-100">
        <RichTextEditor
          key={editorKey}
          value={htmlContent}
          onChange={setHtmlContent}
          placeholder={t('detail.placeholder.note')}
          className="border-none shadow-none"
        />

        <div className="flex justify-between items-center px-4 pb-3 pt-2 bg-gray-50/50 rounded-b-xl border-t border-gray-100">
          {/* Contact Selector */}
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <Users size={14} className="text-gray-400" />
            </div>
            <select
              value={selectedContactId}
              onChange={(e) => setSelectedContactId(e.target.value)}
              className="pl-9 pr-8 py-2 text-xs border border-gray-200 rounded-lg bg-white focus:ring-2 focus:ring-blue-500 outline-none appearance-none cursor-pointer hover:border-blue-300 transition-colors shadow-sm min-w-[200px]"
            >
              <option value="">Link a Contact (Optional)</option>
              {contacts.map(c => (
                <option key={c.id} value={c.id}>{c.name} ({c.role})</option>
              ))}
            </select>
          </div>

          <button
            onClick={handleSubmit}
            disabled={isSubmitting}
            className="bg-blue-600 text-white px-6 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition-colors flex items-center gap-2 shadow-sm"
          >
            {isSubmitting ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
            {isSubmitting ? t('common.save') + '...' : t('drawer.activity.log')}
          </button>
        </div>
      </div>

      {/* Timeline */}
      {isLoading ? (
        <div className="flex justify-center py-8">
          <Loader2 className="animate-spin text-blue-600" size={32} />
        </div>
      ) : (
        <div className="space-y-6 relative before:absolute before:inset-0 before:ml-4 before:-translate-x-px md:before:mx-auto md:before:translate-x-0 before:h-full before:w-0.5 before:bg-gradient-to-b before:from-transparent before:via-slate-300 before:to-transparent">
          {interactions.map((interaction) => (
            <div key={interaction.id} className="relative flex items-start justify-between md:justify-normal md:odd:flex-row-reverse group is-active">

              {/* Icon / Marker */}
              <div className="flex items-center justify-center w-8 h-8 rounded-full border-4 border-white bg-slate-200 shadow shrink-0 md:order-1 md:group-odd:-translate-x-1/2 md:group-even:translate-x-1/2 ml-0 md:ml-0 z-10">
                <span className={`w-3 h-3 rounded-full 
                    ${interaction.type === InteractionType.Call ? 'bg-green-500' :
                    interaction.type === InteractionType.Meeting ? 'bg-purple-500' :
                      interaction.type === InteractionType.Email ? 'bg-orange-500' : 'bg-blue-500'}`}>
                </span>
              </div>

              {/* Card */}
              <div className="w-[calc(100%-4rem)] md:w-[calc(50%-2.5rem)] bg-white p-5 rounded-xl border border-slate-100 shadow-sm hover:shadow-md transition-shadow">

                {/* Header */}
                <div className="flex justify-between items-start mb-2">
                  <div className="flex flex-col">
                    <span className="font-bold text-gray-800 text-sm">{interaction.summary}</span>
                    <time className="text-[10px] font-medium text-indigo-500 uppercase tracking-wide">
                      {interaction.date} • {interaction.type}
                    </time>
                  </div>
                  {interaction.sentiment && interaction.sentiment !== 'Neutral' && (
                    <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium
                            ${interaction.sentiment === 'Positive' ? 'bg-green-50 text-green-700 border-green-200' :
                        interaction.sentiment === 'Negative' ? 'bg-red-50 text-red-700 border-red-200' :
                          'bg-gray-50 text-gray-600 border-gray-200'}`}>
                      {interaction.sentiment}
                    </span>
                  )}
                </div>

                {/* Body (Rich Text) */}
                <div
                  className="text-sm text-gray-600 mb-3 prose prose-sm max-w-none prose-p:my-1 prose-ul:my-1 prose-img:rounded-lg prose-img:max-w-full"
                  dangerouslySetInnerHTML={{ __html: interaction.details }}
                />

                {/* Footer Metadata */}
                <div className="flex items-center justify-between pt-3 border-t border-slate-100 mt-2">
                  <div className="flex items-center gap-3 text-xs text-gray-500">
                    {interaction.createdBy && (
                      <span className="flex items-center gap-1 bg-slate-50 px-2 py-1 rounded">
                        <User size={10} /> {interaction.createdBy}
                      </span>
                    )}
                    {(interaction.contactName || interaction.contactId) && (
                      <span className="flex items-center gap-1 bg-blue-50 text-blue-700 px-2 py-1 rounded border border-blue-100">
                        <Users size={10} /> {interaction.contactName || getContactName(interaction.contactId) || 'Contact'}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
          {!isLoading && interactions.length === 0 && (
            <div className="text-center text-gray-400 text-sm py-10 bg-slate-50 rounded-xl border border-dashed border-slate-200">
              <p>No activity recorded yet.</p>
              <p className="text-xs mt-1">Start by logging a note, call, or email above.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default CustomerDetailActivity;
