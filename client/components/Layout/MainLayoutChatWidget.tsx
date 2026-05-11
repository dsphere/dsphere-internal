import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Bot } from 'lucide-react';
import AiChatbot from '../aichat/AiChatbot';

const AI_CHAT_HALF_SCREEN_KEY = 'dsphere_ai_chat_half_screen';

// Phase 3: Check if an input element is focused (skip hotkey in that case)
const isInputFocused = () => {
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return (el as HTMLElement).isContentEditable === true;
};
const AI_CHAT_FLOATING_SIZE_KEY = 'dsphere_ai_chat_floating_size';
const DEFAULT_FLOATING_CHAT_WIDTH = 440;
const DEFAULT_FLOATING_CHAT_HEIGHT = 640;
const MIN_FLOATING_CHAT_WIDTH = 360;
const MIN_FLOATING_CHAT_HEIGHT = 520;

interface MainLayoutChatWidgetProps {
  enabled: boolean;
  t: (key: string) => string;
  showChatWidget: boolean;
  setShowChatWidget: (visible: boolean) => void;
  chatPrefillRequest: { text: string; token: number } | null;
  chatPos: { right: number; bottom: number };
  bubblePos: { right: number; bottom: number };
  isBubbleDragging: boolean;
  didBubbleDrag: boolean;
  onChatDragStart: (e: React.MouseEvent) => void;
  onBubbleDragStart: (e: React.MouseEvent) => void;
  onBubbleTouchStart: (e: React.TouchEvent) => void;
}

const MainLayoutChatWidget: React.FC<MainLayoutChatWidgetProps> = ({
  enabled,
  t,
  showChatWidget,
  setShowChatWidget,
  chatPrefillRequest,
  chatPos,
  bubblePos,
  isBubbleDragging,
  didBubbleDrag,
  onChatDragStart,
  onBubbleDragStart,
  onBubbleTouchStart,
}) => {
  const [isHalfScreen, setIsHalfScreen] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem(AI_CHAT_HALF_SCREEN_KEY) === '1';
  });
  const [chatSize, setChatSize] = useState(() => {
    if (typeof window === 'undefined') {
      return { width: DEFAULT_FLOATING_CHAT_WIDTH, height: DEFAULT_FLOATING_CHAT_HEIGHT };
    }
    try {
      const saved = window.localStorage.getItem(AI_CHAT_FLOATING_SIZE_KEY);
      if (!saved) {
        return { width: DEFAULT_FLOATING_CHAT_WIDTH, height: DEFAULT_FLOATING_CHAT_HEIGHT };
      }
      const parsed = JSON.parse(saved);
      const width = Number(parsed?.width);
      const height = Number(parsed?.height);
      if (!Number.isFinite(width) || !Number.isFinite(height)) {
        return { width: DEFAULT_FLOATING_CHAT_WIDTH, height: DEFAULT_FLOATING_CHAT_HEIGHT };
      }
      return {
        width: Math.max(MIN_FLOATING_CHAT_WIDTH, Math.round(width)),
        height: Math.max(MIN_FLOATING_CHAT_HEIGHT, Math.round(height)),
      };
    } catch {
      return { width: DEFAULT_FLOATING_CHAT_WIDTH, height: DEFAULT_FLOATING_CHAT_HEIGHT };
    }
  });
  const resizeRef = useRef<{
    direction: 'horizontal' | 'vertical' | 'both';
    startX: number;
    startY: number;
    startWidth: number;
    startHeight: number;
  } | null>(null);
  const [isResizing, setIsResizing] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(AI_CHAT_HALF_SCREEN_KEY, isHalfScreen ? '1' : '0');
    } catch {
      /* ignore quota / private mode */
    }
  }, [isHalfScreen]);

  useEffect(() => {
    try {
      window.localStorage.setItem(AI_CHAT_FLOATING_SIZE_KEY, JSON.stringify(chatSize));
    } catch {
      /* ignore quota / private mode */
    }
  }, [chatSize]);

  useEffect(() => {
    const clampToViewport = () => {
      const maxWidth = Math.max(MIN_FLOATING_CHAT_WIDTH, window.innerWidth - 16);
      const maxHeight = Math.max(MIN_FLOATING_CHAT_HEIGHT, window.innerHeight - 16);
      setChatSize((prev) => ({
        width: Math.min(Math.max(prev.width, MIN_FLOATING_CHAT_WIDTH), maxWidth),
        height: Math.min(Math.max(prev.height, MIN_FLOATING_CHAT_HEIGHT), maxHeight),
      }));
    };
    clampToViewport();
    window.addEventListener('resize', clampToViewport);
    return () => window.removeEventListener('resize', clampToViewport);
  }, []);

  // Phase 3: Keyboard shortcut for opening/closing AI chat (Cmd/Ctrl+Shift+A)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Skip if input focused or not enabled
      if (!enabled || isInputFocused()) return;
      
      // Cmd/Ctrl + Shift + A to toggle AI chat
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setShowChatWidget(!showChatWidget);
        return;
      }
      
      // Escape to close chat (when chat is open)
      if (e.key === 'Escape' && showChatWidget) {
        e.preventDefault();
        setShowChatWidget(false);
      }
    };
    
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, showChatWidget, setShowChatWidget]);

  useEffect(() => {
    if (!isResizing) return;
    const handleMouseMove = (e: MouseEvent) => {
      const state = resizeRef.current;
      if (!state) return;
      const maxWidth = Math.max(MIN_FLOATING_CHAT_WIDTH, window.innerWidth - 16);
      const maxHeight = Math.max(MIN_FLOATING_CHAT_HEIGHT, window.innerHeight - 16);
      const deltaX = e.clientX - state.startX;
      const deltaY = e.clientY - state.startY;
      let nextWidth = state.startWidth;
      let nextHeight = state.startHeight;
      if (state.direction === 'horizontal' || state.direction === 'both') {
        nextWidth = Math.min(Math.max(state.startWidth - deltaX, MIN_FLOATING_CHAT_WIDTH), maxWidth);
      }
      if (state.direction === 'vertical' || state.direction === 'both') {
        nextHeight = Math.min(Math.max(state.startHeight - deltaY, MIN_FLOATING_CHAT_HEIGHT), maxHeight);
      }
      setChatSize({ width: nextWidth, height: nextHeight });
    };
    const handleMouseUp = () => {
      resizeRef.current = null;
      setIsResizing(false);
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing]);

  const startResize = (e: React.MouseEvent, direction: 'horizontal' | 'vertical' | 'both') => {
    e.preventDefault();
    e.stopPropagation();
    resizeRef.current = {
      direction,
      startX: e.clientX,
      startY: e.clientY,
      startWidth: chatSize.width,
      startHeight: chatSize.height,
    };
    setIsResizing(true);
  };

  return (
    <>
      {enabled && showChatWidget && (
        <div
          className={
            isHalfScreen
              ? 'fixed z-[55] top-0 bottom-0 right-0 flex flex-col bg-white border-l border-gray-200 shadow-2xl w-full sm:w-[65%] min-h-0'
              : 'fixed z-50 bg-transparent rounded-xl shadow-2xl flex flex-col border-0 min-h-0'
          }
          style={
            isHalfScreen
              ? undefined
              : {
                  right: `${chatPos.right}px`,
                  bottom: `${chatPos.bottom}px`,
                  width: `${chatSize.width}px`,
                  height: `${chatSize.height}px`,
                }
          }
        >
          {/* Phase 4: Resize handles with accessibility labels and keyboard skip */}
          {!isHalfScreen && (
            <>
              <div
                className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize z-[60] hidden sm:block"
                onMouseDown={(e) => startResize(e, 'horizontal')}
                role="separator"
                aria-label="Resize chat width"
                tabIndex={-1}
              />
              <div
                className="absolute left-0 top-0 right-0 h-2 cursor-ns-resize z-[60] hidden sm:block"
                onMouseDown={(e) => startResize(e, 'vertical')}
                role="separator"
                aria-label="Resize chat height"
                tabIndex={-1}
              />
              <div
                className="absolute left-0 top-0 w-4 h-4 cursor-nwse-resize z-[61] hidden sm:block"
                onMouseDown={(e) => startResize(e, 'both')}
                role="separator"
                aria-label="Resize chat window"
                tabIndex={-1}
              />
            </>
          )}
          <div className="flex-1 min-h-0 overflow-hidden relative flex flex-col">
            <AiChatbot
              variant={isHalfScreen ? 'docked' : 'floating'}
              onCollapsePanel={isHalfScreen ? () => setIsHalfScreen(false) : undefined}
              onExpand={!isHalfScreen ? () => setIsHalfScreen(true) : undefined}
              onClose={() => setShowChatWidget(false)}
              onDragStart={!isHalfScreen ? onChatDragStart : undefined}
              prefillRequest={chatPrefillRequest}
            />
          </div>
        </div>
      )}

      {/* Phase 4: AI chat bubble with improved mobile touch ergonomics */}
      {!showChatWidget && enabled && (
        <button
          onMouseDown={onBubbleDragStart}
          onTouchStart={onBubbleTouchStart}
          onClick={() => {
            if (didBubbleDrag) return;
            setShowChatWidget(true);
          }}
          className={`fixed z-40 h-14 w-14 rounded-full bg-blue-600 text-white shadow-xl hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-400 focus:ring-offset-2 transition-colors flex items-center justify-center sm:touch-none ${isBubbleDragging ? 'cursor-grabbing' : 'cursor-grab sm:cursor-pointer'}`}
          style={{ right: `${bubblePos.right}px`, bottom: `${bubblePos.bottom}px` }}
          title={t('app.aiAssistant')}
          aria-label={t('app.aiAssistant')}
        >
          <Bot size={24} aria-hidden />
        </button>
      )}
    </>
  );
};

export default MainLayoutChatWidget;
