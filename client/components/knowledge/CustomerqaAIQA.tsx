import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Send, Bot, User, ThumbsUp, ThumbsDown, ExternalLink, Loader2,
  BookOpen, Sparkles, RefreshCw, Trash2
} from 'lucide-react';
import { api } from '../../services/api';
import { useLanguage } from '../../contexts/useLanguage';
import { useDialog } from '../../hooks/useDialog';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: { id: number; title: string }[];
  feedback?: 'helpful' | 'not_helpful';
  isLoading?: boolean;
}

const CustomerqaAIQA: React.FC = () => {
  const { t } = useLanguage();
  const { showError, showSuccess } = useDialog();
  const navigate = useNavigate();

  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [activeModel, setActiveModel] = useState<{ provider: string } | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Suggested questions
  const suggestedQuestions = [
    t('knowledge.suggestedQ1') || 'How to solve database connection issues?',
    t('knowledge.suggestedQ2') || 'What are the common deployment problems?',
    t('knowledge.suggestedQ3') || 'How to handle customer complaints?',
  ];

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  useEffect(() => {
    // Load active AI model on mount
    const loadActiveModel = async () => {
      try {
        const model = await api.getActiveAiModel();
        if (model && model.provider) {
          setActiveModel(model);
        }
      } catch (error) {
        console.error('Failed to load active AI model:', error);
      }
    };
    loadActiveModel();
  }, []);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleSend = async (question?: string) => {
    const query = question || input.trim();
    if (!query || isLoading) return;

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: query,
    };

    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setIsLoading(true);

    // Add loading message
    const loadingId = (Date.now() + 1).toString();
    setMessages(prev => [...prev, {
      id: loadingId,
      role: 'assistant',
      content: '',
      isLoading: true,
    }]);

    try {
      // First, search the knowledge base
      const searchResult = await api.searchKnowledge(query, { limit: 5 });
      const relevantEntries = searchResult.data || [];

      // Check if we have an active AI model
      if (!activeModel) {
        setMessages(prev => prev.map(m =>
          m.id === loadingId
            ? { ...m, isLoading: false, content: t('knowledge.aiError') || 'No AI model configured. Please activate a model in Settings.' }
            : m
        ));
        setIsLoading(false);
        return;
      }

      // Get AI response using active model
      const aiResponse = await api.sendAiChat(activeModel.provider, [
        {
          role: 'system',
          content: `You are a helpful customer support assistant. Use the following knowledge base entries to answer the user's question. If the knowledge base doesn't have relevant information, say so honestly.

Knowledge Base Entries:
${relevantEntries.map((e: any) => `
Title: ${e.title}
Problem: ${e.problemDescription || 'N/A'}
Solution: ${e.solution || 'N/A'}
`).join('\n---\n')}

Provide a clear, helpful answer using HTML formatting (e.g. <b>, <ul>, <li>, <p>). Do not use Markdown. If you reference specific knowledge entries, mention them.`
        },
        {
          role: 'user',
          content: query
        }
      ]);

      const assistantMessage: Message = {
        id: loadingId,
        role: 'assistant',
        content: aiResponse.response || aiResponse.message || t('knowledge.noAnswer') || 'I could not find a relevant answer.',
        sources: relevantEntries.slice(0, 3).map((e: any) => ({
          id: e.id,
          title: e.title,
        })),
      };

      setMessages(prev => prev.map(m => m.id === loadingId ? assistantMessage : m));
    } catch (error) {
      console.error('Error getting AI response:', error);
      setMessages(prev => prev.map(m =>
        m.id === loadingId
          ? { ...m, isLoading: false, content: t('knowledge.aiError') || 'Sorry, I encountered an error. Please try again.' }
          : m
      ));
    } finally {
      setIsLoading(false);
    }
  };

  const handleFeedback = async (messageId: string, helpful: boolean) => {
    const message = messages.find(m => m.id === messageId);
    if (!message) return;

    try {
      // Record feedback
      await api.submitKnowledgeAIFeedback({
        question: messages.find(m => m.id === messageId)?.content || '',
        answer: message.content,
        wasHelpful: helpful,
      });

      setMessages(prev => prev.map(m =>
        m.id === messageId
          ? { ...m, feedback: helpful ? 'helpful' : 'not_helpful' }
          : m
      ));

      showSuccess(t('knowledge.feedbackRecorded') || 'Thank you for your feedback!');
    } catch (error) {
      console.error('Error recording feedback:', error);
    }
  };

  const handleClearChat = () => {
    setMessages([]);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleSourceClick = (entryId: number) => {
    navigate(`/knowledge/${entryId}`);
  };

  return (
    <div className="h-[calc(100vh-120px)] flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-purple-500 to-indigo-600 flex items-center justify-center text-white">
            <Sparkles size={20} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-gray-900">
              {t('knowledge.aiQA') || 'AI Q&A Assistant'}
            </h1>
            <p className="text-sm text-gray-500">
              {t('knowledge.aiQASubtitle') || 'Ask questions and get answers from the knowledge base'}
            </p>
          </div>
        </div>
        {messages.length > 0 && (
          <button
            onClick={handleClearChat}
            className="flex items-center gap-2 px-3 py-1.5 text-sm text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
          >
            <Trash2 size={16} />
            {t('common.clearChat') || 'Clear chat'}
          </button>
        )}
      </div>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto bg-white rounded-xl border border-gray-200 p-4 space-y-4">
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-purple-500 to-indigo-600 flex items-center justify-center text-white mb-4">
              <Bot size={32} />
            </div>
            <h2 className="text-lg font-semibold text-gray-900 mb-2">
              {t('knowledge.aiWelcome') || 'How can I help you today?'}
            </h2>
            <p className="text-gray-500 mb-6 max-w-md">
              {t('knowledge.aiWelcomeDesc') || 'Ask any question about customer issues and solutions. I\'ll search the knowledge base and provide helpful answers.'}
            </p>
            
            {/* Suggested Questions */}
            <div className="space-y-2 w-full max-w-md">
              <p className="text-sm text-gray-500 mb-2">{t('knowledge.tryAsking') || 'Try asking:'}</p>
              {suggestedQuestions.map((q, idx) => (
                <button
                  key={idx}
                  onClick={() => handleSend(q)}
                  className="w-full text-left px-4 py-3 bg-gray-50 hover:bg-gray-100 rounded-lg text-sm text-gray-700 transition-colors flex items-center gap-2"
                >
                  <Sparkles size={14} className="text-purple-500" />
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {messages.map((message) => (
              <div
                key={message.id}
                className={`flex gap-3 ${message.role === 'user' ? 'justify-end' : ''}`}
              >
                {message.role === 'assistant' && (
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-purple-500 to-indigo-600 flex items-center justify-center text-white shrink-0">
                    <Bot size={16} />
                  </div>
                )}
                
                <div className={`max-w-[80%] ${message.role === 'user' ? 'order-first' : ''}`}>
                  <div
                    className={`rounded-2xl px-4 py-3 ${
                      message.role === 'user'
                        ? 'bg-blue-600 text-white'
                        : 'bg-gray-100 text-gray-900'
                    }`}
                  >
                    {message.isLoading ? (
                      <div className="flex items-center gap-2">
                        <Loader2 size={16} className="animate-spin" />
                        <span className="text-gray-500">{t('knowledge.thinking') || 'Thinking...'}</span>
                      </div>
                    ) : message.role === 'user' ? (
                      <div className="whitespace-pre-wrap">{message.content}</div>
                    ) : (
                      <div className="prose prose-sm max-w-none text-gray-800" dangerouslySetInnerHTML={{ __html: message.content }} />
                    )}
                  </div>

                  {/* Sources */}
                  {message.sources && message.sources.length > 0 && (
                    <div className="mt-2 space-y-1">
                      <p className="text-xs text-gray-500">
                        {t('knowledge.sources') || 'Sources:'}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {message.sources.map((source) => (
                          <button
                            key={source.id}
                            onClick={() => handleSourceClick(source.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 bg-white border border-gray-200 rounded text-xs text-blue-600 hover:bg-blue-50"
                          >
                            <BookOpen size={12} />
                            {source.title}
                            <ExternalLink size={10} />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Feedback */}
                  {message.role === 'assistant' && !message.isLoading && (
                    <div className="mt-2 flex items-center gap-2">
                      {message.feedback ? (
                        <span className="text-xs text-gray-400">
                          {message.feedback === 'helpful'
                            ? (t('knowledge.markedHelpful') || 'Marked as helpful')
                            : (t('knowledge.markedNotHelpful') || 'Marked as not helpful')
                          }
                        </span>
                      ) : (
                        <>
                          <button
                            onClick={() => handleFeedback(message.id, true)}
                            className="flex items-center gap-1 px-2 py-1 text-xs text-gray-500 hover:text-green-600 hover:bg-green-50 rounded"
                          >
                            <ThumbsUp size={12} />
                            {t('knowledge.helpful') || 'Helpful'}
                          </button>
                          <button
                            onClick={() => handleFeedback(message.id, false)}
                            className="flex items-center gap-1 px-2 py-1 text-xs text-gray-500 hover:text-red-600 hover:bg-red-50 rounded"
                          >
                            <ThumbsDown size={12} />
                            {t('knowledge.notHelpful') || 'Not helpful'}
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {message.role === 'user' && (
                  <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white shrink-0">
                    <User size={16} />
                  </div>
                )}
              </div>
            ))}
            <div ref={messagesEndRef} />
          </>
        )}
      </div>

      {/* Input Area */}
      <div className="mt-4 flex gap-2">
        <div className="relative flex-1">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={t('knowledge.askPlaceholder') || 'Type your question...'}
            rows={1}
            className="w-full px-4 py-3 pr-12 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 resize-none"
            disabled={isLoading}
          />
        </div>
        <button
          onClick={() => handleSend()}
          disabled={isLoading || !input.trim()}
          className="px-4 py-3 bg-gradient-to-r from-purple-600 to-indigo-600 text-white rounded-xl hover:from-purple-700 hover:to-indigo-700 transition-colors disabled:opacity-50"
        >
          {isLoading ? <Loader2 size={20} className="animate-spin" /> : <Send size={20} />}
        </button>
      </div>
    </div>
  );
};

export default CustomerqaAIQA;
