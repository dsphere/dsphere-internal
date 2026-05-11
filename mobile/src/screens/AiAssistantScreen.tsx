import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { mobileModuleApi } from '../lib/api';
import { colors, spacing, radii, typography, shadows, isIOS } from '../theme';
import { BrainIcon, MenuIcon, PlusIcon, ChevronRightIcon, SparklesIcon } from '../theme/icons';
import { MessageBubble, TypingIndicator, type ChatMessage } from '../components/MessageBubble';
import { ChatComposer } from '../components/ChatComposer';
import { SessionDrawer } from '../components/SessionDrawer';
import type { AiChatMessage, AiModelConfig, AiSessionItem } from '../types';

type RunWithAccessToken = <T>(work: (accessToken: string) => Promise<T>) => Promise<T>;

type Props = {
  runWithAccessToken: RunWithAccessToken;
};

const buildSessionId = () => `mobile-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const SUGGESTED_PROMPTS = [
  { icon: '📊', text: 'Summarize my priority tickets' },
  { icon: '✉️', text: 'Draft a customer follow-up email' },
  { icon: '📋', text: 'Create a weekly status report' },
  { icon: '💡', text: 'Suggest improvements for our workflow' },
];

interface ModelOption {
  id: string;
  provider: string;
  modelName: string;
  displayName: string;
  hasKey: boolean;
}

const formatProviderName = (provider: string) => {
  const map: Record<string, string> = {
    openai: 'OpenAI',
    chatgpt: 'ChatGPT',
    azure: 'Azure',
    anthropic: 'Anthropic',
    claude: 'Claude',
    google: 'Google',
    gemini: 'Gemini',
    deepseek: 'DeepSeek',
    ollama: 'Ollama',
  };
  return map[provider.toLowerCase()] || provider;
};

const buildModelOptions = (configs: AiModelConfig[]): ModelOption[] => {
  return configs
    .filter((c) => c.hasKey && c.is_active)
    .map((c) => ({
      id: `${c.provider}:${c.model_name}`,
      provider: c.provider,
      modelName: c.model_name,
      displayName: c.model_alias || c.model_name || `${formatProviderName(c.provider)} Model`,
      hasKey: c.hasKey,
    }));
};

export function AiAssistantScreen({ runWithAccessToken }: Props) {
  const flatListRef = useRef<FlatList>(null);
  const [sessions, setSessions] = useState<AiSessionItem[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [error, setError] = useState('');
  const [showSessionDrawer, setShowSessionDrawer] = useState(false);
  const [showModelPicker, setShowModelPicker] = useState(false);
  const [modelOptions, setModelOptions] = useState<ModelOption[]>([]);
  const [selectedModel, setSelectedModel] = useState<ModelOption | null>(null);
  const [modelsLoading, setModelsLoading] = useState(true);

  const loadModels = useCallback(async () => {
    setModelsLoading(true);
    try {
      const configs = await runWithAccessToken((token) => mobileModuleApi.getAiModelDirectory(token));
      const options = buildModelOptions(configs);
      setModelOptions(options);
      if (options.length > 0 && !selectedModel) {
        setSelectedModel(options[0]);
      }
    } catch (e: any) {
      console.warn('Failed to load AI models:', e?.message);
    } finally {
      setModelsLoading(false);
    }
  }, [runWithAccessToken, selectedModel]);

  const loadSessions = useCallback(async () => {
    try {
      const rows = await runWithAccessToken((token) => mobileModuleApi.listAiSessions(token));
      setSessions(rows);
      if (!selectedSessionId && rows.length > 0) {
        setSelectedSessionId(rows[0].session_id);
      }
    } catch (e: any) {
      setError(e?.message || 'Failed to load sessions');
    }
  }, [runWithAccessToken, selectedSessionId]);

  const loadHistory = useCallback(async (sessionId: string) => {
    if (!sessionId) {
      setMessages([]);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const rows = await runWithAccessToken((token) => mobileModuleApi.getAiHistory(token, sessionId));
      const formattedMessages: ChatMessage[] = rows.map((msg: AiChatMessage) => ({
        role: msg.role as 'user' | 'assistant',
        content: msg.content,
      }));
      setMessages(formattedMessages);
    } catch (e: any) {
      setError(e?.message || 'Failed to load history');
    } finally {
      setLoading(false);
    }
  }, [runWithAccessToken]);

  useEffect(() => {
    void loadModels();
    void loadSessions();
  }, [loadModels, loadSessions]);

  useEffect(() => {
    if (selectedSessionId) {
      void loadHistory(selectedSessionId);
    }
  }, [selectedSessionId, loadHistory]);

  const scrollToBottom = () => {
    setTimeout(() => {
      flatListRef.current?.scrollToEnd({ animated: true });
    }, 100);
  };

  const onCreateSession = () => {
    const next = buildSessionId();
    setSelectedSessionId(next);
    setMessages([]);
  };

  const onSendPrompt = async (promptText?: string) => {
    const text = promptText || prompt.trim();
    if (!text) return;

    const sessionId = selectedSessionId || buildSessionId();
    if (!selectedSessionId) setSelectedSessionId(sessionId);

    const userMessage: ChatMessage = { role: 'user', content: text };
    setMessages((prev) => [...prev, userMessage]);
    setPrompt('');
    scrollToBottom();

    setIsTyping(true);
    setError('');
    
    try {
      const response = await runWithAccessToken((token) => 
        mobileModuleApi.sendAiMessage(
          token,
          text,
          sessionId,
          selectedModel?.provider,
          selectedModel?.modelName
        )
      );
      const assistantMessage: ChatMessage = {
        role: 'assistant',
        content: String(response?.content || ''),
      };
      setMessages((prev) => [...prev, assistantMessage]);
      scrollToBottom();
      await loadSessions();
    } catch (e: any) {
      setError(e?.message || 'Failed to send message');
      const errorMessage: ChatMessage = {
        role: 'assistant',
        content: 'Sorry, I encountered an error. Please try again.',
      };
      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setIsTyping(false);
    }
  };

  const onStopGeneration = () => {
    setIsTyping(false);
  };

  const renderMessage = ({ item, index }: { item: ChatMessage; index: number }) => {
    const prevMessage = index > 0 ? messages[index - 1] : null;
    const isConsecutive = prevMessage?.role === item.role;
    
    return <MessageBubble message={item} isConsecutive={isConsecutive} />;
  };

  const renderEmptyState = () => (
    <View style={styles.emptyState}>
      <View style={styles.emptyIconContainer}>
        <SparklesIcon size={32} color={colors.primary} />
      </View>
      <Text style={styles.emptyTitle}>How can I help you?</Text>
      <Text style={styles.emptySubtitle}>
        Ask me anything about your work, tickets, or customers
      </Text>
      
      <View style={styles.suggestionsContainer}>
        {SUGGESTED_PROMPTS.map((suggestion, idx) => (
          <TouchableOpacity
            key={idx}
            style={styles.suggestionChip}
            onPress={() => onSendPrompt(suggestion.text)}
            activeOpacity={0.7}
          >
            <Text style={styles.suggestionIcon}>{suggestion.icon}</Text>
            <Text style={styles.suggestionText}>{suggestion.text}</Text>
            <ChevronRightIcon size={16} color={colors.textMuted} />
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );

  const renderHeader = () => (
    <View style={styles.header}>
      <TouchableOpacity
        style={styles.headerButton}
        onPress={() => setShowSessionDrawer(true)}
      >
        <MenuIcon size={22} color={colors.textPrimary} />
      </TouchableOpacity>
      
      <TouchableOpacity
        style={[styles.modelSelector, modelOptions.length === 0 && styles.modelSelectorDisabled]}
        onPress={() => modelOptions.length > 0 && setShowModelPicker(!showModelPicker)}
        disabled={modelOptions.length === 0}
      >
        {modelsLoading ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : (
          <>
            <BrainIcon size={18} color={modelOptions.length > 0 ? colors.primary : colors.textMuted} />
            <Text style={[styles.modelSelectorText, modelOptions.length === 0 && styles.modelSelectorTextDisabled]}>
              {selectedModel?.displayName || (modelOptions.length === 0 ? 'No models' : 'Select model')}
            </Text>
            {modelOptions.length > 0 && <Text style={styles.modelSelectorArrow}>▼</Text>}
          </>
        )}
      </TouchableOpacity>
      
      <TouchableOpacity
        style={styles.headerButton}
        onPress={onCreateSession}
      >
        <PlusIcon size={22} color={colors.primary} />
      </TouchableOpacity>
    </View>
  );

  const renderModelPicker = () => {
    if (!showModelPicker || modelOptions.length === 0) return null;
    
    return (
      <Pressable style={styles.modelPickerOverlay} onPress={() => setShowModelPicker(false)}>
        <View style={styles.modelPickerContainer}>
          {modelOptions.map((model) => (
            <TouchableOpacity
              key={model.id}
              style={[
                styles.modelOption,
                selectedModel?.id === model.id && styles.modelOptionSelected,
              ]}
              onPress={() => {
                setSelectedModel(model);
                setShowModelPicker(false);
              }}
            >
              <View style={styles.modelOptionInfo}>
                <Text style={[
                  styles.modelOptionName,
                  selectedModel?.id === model.id && styles.modelOptionNameSelected,
                ]}>
                  {model.displayName}
                </Text>
                <Text style={styles.modelOptionDesc}>
                  {formatProviderName(model.provider)} · {model.modelName}
                </Text>
              </View>
              {selectedModel?.id === model.id && (
                <Text style={styles.modelOptionCheck}>✓</Text>
              )}
            </TouchableOpacity>
          ))}
        </View>
      </Pressable>
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
    >
      {renderHeader()}
      {renderModelPicker()}
      
      {/* Error Banner */}
      {error ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={() => setError('')}>
            <Text style={styles.errorDismiss}>Dismiss</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      
      {/* Messages or Empty State */}
      <View style={styles.messagesContainer}>
        {messages.length === 0 && !loading ? (
          renderEmptyState()
        ) : (
          <FlatList
            ref={flatListRef}
            data={messages}
            keyExtractor={(_, index) => `msg-${index}`}
            renderItem={renderMessage}
            contentContainerStyle={styles.messagesList}
            showsVerticalScrollIndicator={false}
            onContentSizeChange={scrollToBottom}
            ListFooterComponent={isTyping ? <TypingIndicator /> : null}
          />
        )}
      </View>
      
      {/* Composer */}
      <ChatComposer
        value={prompt}
        onChangeText={setPrompt}
        onSend={() => onSendPrompt()}
        onStop={isTyping ? onStopGeneration : undefined}
        isLoading={isTyping}
        placeholder="Ask AI anything..."
      />
      
      {/* Session Drawer */}
      <SessionDrawer
        visible={showSessionDrawer}
        sessions={sessions}
        selectedSessionId={selectedSessionId}
        onSelectSession={setSelectedSessionId}
        onNewSession={onCreateSession}
        onClose={() => setShowSessionDrawer(false)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  
  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  headerButton: {
    width: 40,
    height: 40,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceHover,
  },
  modelSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.primaryLight,
    borderRadius: radii.full,
    minWidth: 120,
    justifyContent: 'center',
  },
  modelSelectorDisabled: {
    backgroundColor: colors.surfaceHover,
  },
  modelSelectorText: {
    fontSize: typography.sm,
    fontWeight: typography.semibold,
    color: colors.primary,
    maxWidth: 150,
  },
  modelSelectorTextDisabled: {
    color: colors.textMuted,
  },
  modelSelectorArrow: {
    fontSize: 8,
    color: colors.primary,
  },
  
  // Model Picker
  modelPickerOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 100,
  },
  modelPickerContainer: {
    position: 'absolute',
    top: 56,
    left: spacing.xl,
    right: spacing.xl,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.sm,
    ...shadows.xl,
  },
  modelOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
    borderRadius: radii.md,
  },
  modelOptionSelected: {
    backgroundColor: colors.primaryLight,
  },
  modelOptionInfo: {
    gap: 2,
  },
  modelOptionName: {
    fontSize: typography.base,
    fontWeight: typography.medium,
    color: colors.textPrimary,
  },
  modelOptionNameSelected: {
    color: colors.primary,
    fontWeight: typography.semibold,
  },
  modelOptionDesc: {
    fontSize: typography.sm,
    color: colors.textSecondary,
  },
  modelOptionCheck: {
    fontSize: typography.lg,
    color: colors.primary,
    fontWeight: typography.bold,
  },
  
  // Error Banner
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.errorLight,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  errorText: {
    fontSize: typography.sm,
    color: colors.error,
    flex: 1,
  },
  errorDismiss: {
    fontSize: typography.sm,
    fontWeight: typography.semibold,
    color: colors.error,
    paddingLeft: spacing.md,
  },
  
  // Messages
  messagesContainer: {
    flex: 1,
  },
  messagesList: {
    paddingVertical: spacing.lg,
  },
  
  // Empty State
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xxxl,
  },
  emptyIconContainer: {
    width: 72,
    height: 72,
    borderRadius: radii.xl,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  emptyTitle: {
    fontSize: typography.xxl,
    fontWeight: typography.bold,
    color: colors.textPrimary,
    marginBottom: spacing.sm,
  },
  emptySubtitle: {
    fontSize: typography.base,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.xxl,
  },
  suggestionsContainer: {
    width: '100%',
    gap: spacing.sm,
  },
  suggestionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.md,
  },
  suggestionIcon: {
    fontSize: typography.lg,
  },
  suggestionText: {
    flex: 1,
    fontSize: typography.base,
    color: colors.textPrimary,
  },
});
