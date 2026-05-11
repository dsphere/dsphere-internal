import { useEffect, useRef, useState } from 'react';

const BUBBLE_POSITION_STORAGE_KEY = 'dsphere_ai_bubble_position';
const CHAT_WINDOW_POSITION_STORAGE_KEY = 'dsphere_ai_chat_window_position';

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

export function useChatBubbleDrag() {
  // Phase 3: Persist chat window position for desktop habit formation
  const [chatPos, setChatPos] = useState(() => {
    try {
      const saved = localStorage.getItem(CHAT_WINDOW_POSITION_STORAGE_KEY);
      if (!saved) return { right: 24, bottom: 96 };
      const parsed = JSON.parse(saved);
      if (typeof parsed?.right === 'number' && typeof parsed?.bottom === 'number') {
        return { right: parsed.right, bottom: parsed.bottom };
      }
    } catch {
      // ignore bad localStorage payload
    }
    return { right: 24, bottom: 96 };
  });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, right: 0, bottom: 0 });
  const [bubblePos, setBubblePos] = useState(() => {
    try {
      const saved = localStorage.getItem(BUBBLE_POSITION_STORAGE_KEY);
      if (!saved) return { right: 24, bottom: 24 };
      const parsed = JSON.parse(saved);
      if (typeof parsed?.right === 'number' && typeof parsed?.bottom === 'number') {
        return { right: parsed.right, bottom: parsed.bottom };
      }
    } catch {
      // ignore bad localStorage payload
    }
    return { right: 24, bottom: 24 };
  });
  const [isBubbleDragging, setIsBubbleDragging] = useState(false);
  const [didBubbleDrag, setDidBubbleDrag] = useState(false);
  const bubbleDragStartRef = useRef({ x: 0, y: 0, right: 0, bottom: 0 });

  const handleDragStart = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      right: chatPos.right,
      bottom: chatPos.bottom
    };
  };

  const handleBubbleDragStart = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsBubbleDragging(true);
    setDidBubbleDrag(false);
    bubbleDragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      right: bubblePos.right,
      bottom: bubblePos.bottom
    };
  };

  const handleBubbleTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    if (!touch) return;
    setIsBubbleDragging(true);
    setDidBubbleDrag(false);
    bubbleDragStartRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      right: bubblePos.right,
      bottom: bubblePos.bottom
    };
  };

  useEffect(() => {
    const handleDragMove = (e: MouseEvent) => {
      if (!isDragging) return;
      const deltaX = e.clientX - dragStartRef.current.x;
      const deltaY = e.clientY - dragStartRef.current.y;

      setChatPos({
        right: dragStartRef.current.right - deltaX,
        bottom: dragStartRef.current.bottom - deltaY
      });
    };

    const handleDragEnd = () => {
      setIsDragging(false);
    };

    if (isDragging) {
      window.addEventListener('mousemove', handleDragMove);
      window.addEventListener('mouseup', handleDragEnd);
    }
    return () => {
      window.removeEventListener('mousemove', handleDragMove);
      window.removeEventListener('mouseup', handleDragEnd);
    };
  }, [isDragging]);

  useEffect(() => {
    const handleBubbleDragMove = (e: MouseEvent) => {
      if (!isBubbleDragging) return;
      const deltaX = e.clientX - bubbleDragStartRef.current.x;
      const deltaY = e.clientY - bubbleDragStartRef.current.y;

      if (!didBubbleDrag && (Math.abs(deltaX) > 3 || Math.abs(deltaY) > 3)) {
        setDidBubbleDrag(true);
      }

      const bubbleSize = 56;
      const margin = 8;
      const maxRight = Math.max(margin, window.innerWidth - bubbleSize - margin);
      const maxBottom = Math.max(margin, window.innerHeight - bubbleSize - margin);

      setBubblePos({
        right: clamp(bubbleDragStartRef.current.right - deltaX, margin, maxRight),
        bottom: clamp(bubbleDragStartRef.current.bottom - deltaY, margin, maxBottom)
      });
    };

    const handleBubbleTouchMove = (e: TouchEvent) => {
      if (!isBubbleDragging) return;
      const touch = e.touches[0];
      if (!touch) return;
      e.preventDefault();
      const deltaX = touch.clientX - bubbleDragStartRef.current.x;
      const deltaY = touch.clientY - bubbleDragStartRef.current.y;

      if (!didBubbleDrag && (Math.abs(deltaX) > 3 || Math.abs(deltaY) > 3)) {
        setDidBubbleDrag(true);
      }

      const bubbleSize = 56;
      const margin = 8;
      const maxRight = Math.max(margin, window.innerWidth - bubbleSize - margin);
      const maxBottom = Math.max(margin, window.innerHeight - bubbleSize - margin);

      setBubblePos({
        right: clamp(bubbleDragStartRef.current.right - deltaX, margin, maxRight),
        bottom: clamp(bubbleDragStartRef.current.bottom - deltaY, margin, maxBottom)
      });
    };

    const handleBubbleDragEnd = () => {
      if (!isBubbleDragging) return;
      setIsBubbleDragging(false);
      if (didBubbleDrag) {
        window.setTimeout(() => setDidBubbleDrag(false), 0);
      }
    };

    if (isBubbleDragging) {
      window.addEventListener('mousemove', handleBubbleDragMove);
      window.addEventListener('mouseup', handleBubbleDragEnd);
      window.addEventListener('touchmove', handleBubbleTouchMove, { passive: false });
      window.addEventListener('touchend', handleBubbleDragEnd);
      window.addEventListener('touchcancel', handleBubbleDragEnd);
    }
    return () => {
      window.removeEventListener('mousemove', handleBubbleDragMove);
      window.removeEventListener('mouseup', handleBubbleDragEnd);
      window.removeEventListener('touchmove', handleBubbleTouchMove);
      window.removeEventListener('touchend', handleBubbleDragEnd);
      window.removeEventListener('touchcancel', handleBubbleDragEnd);
    };
  }, [didBubbleDrag, isBubbleDragging]);

  useEffect(() => {
    try {
      localStorage.setItem(BUBBLE_POSITION_STORAGE_KEY, JSON.stringify(bubblePos));
    } catch {
      // ignore localStorage write issues
    }
  }, [bubblePos]);

  // Phase 3: Persist chat window position
  useEffect(() => {
    try {
      localStorage.setItem(CHAT_WINDOW_POSITION_STORAGE_KEY, JSON.stringify(chatPos));
    } catch {
      // ignore localStorage write issues
    }
  }, [chatPos]);

  useEffect(() => {
    const clampBubbleToViewport = () => {
      const bubbleSize = 56;
      const margin = 8;
      const maxRight = Math.max(margin, window.innerWidth - bubbleSize - margin);
      const maxBottom = Math.max(margin, window.innerHeight - bubbleSize - margin);
      setBubblePos((prev) => ({
        right: clamp(prev.right, margin, maxRight),
        bottom: clamp(prev.bottom, margin, maxBottom)
      }));
    };

    clampBubbleToViewport();
    window.addEventListener('resize', clampBubbleToViewport);
    return () => window.removeEventListener('resize', clampBubbleToViewport);
  }, []);

  return {
    chatPos,
    bubblePos,
    isBubbleDragging,
    didBubbleDrag,
    handleDragStart,
    handleBubbleDragStart,
    handleBubbleTouchStart,
  };
}
