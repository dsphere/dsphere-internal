import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface ImagePreviewOverlayProps {
    isOpen: boolean;
    imageUrl: string;
    imageAlt?: string;
    onClose: () => void;
}

const ImagePreviewOverlay: React.FC<ImagePreviewOverlayProps> = ({
    isOpen,
    imageUrl,
    imageAlt = 'Preview',
    onClose
}) => {
    const [zoom, setZoom] = useState(1);
    const [offset, setOffset] = useState({ x: 0, y: 0 });
    const [isDragging, setIsDragging] = useState(false);
    const dragStartRef = useRef({ x: 0, y: 0, offsetX: 0, offsetY: 0 });

    useEffect(() => {
        if (!isOpen) return;
        setZoom(1);
        setOffset({ x: 0, y: 0 });
        setIsDragging(false);
    }, [isOpen, imageUrl]);

    useEffect(() => {
        if (!isOpen) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isOpen, onClose]);

    useEffect(() => {
        if (!isOpen || !isDragging) return;

        const onMouseMove = (e: MouseEvent) => {
            const deltaX = e.clientX - dragStartRef.current.x;
            const deltaY = e.clientY - dragStartRef.current.y;
            setOffset({
                x: dragStartRef.current.offsetX + deltaX,
                y: dragStartRef.current.offsetY + deltaY
            });
        };

        const onMouseUp = () => setIsDragging(false);

        const onTouchMove = (e: TouchEvent) => {
            const touch = e.touches[0];
            if (!touch) return;
            e.preventDefault();
            const deltaX = touch.clientX - dragStartRef.current.x;
            const deltaY = touch.clientY - dragStartRef.current.y;
            setOffset({
                x: dragStartRef.current.offsetX + deltaX,
                y: dragStartRef.current.offsetY + deltaY
            });
        };

        const onTouchEnd = () => setIsDragging(false);

        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
        window.addEventListener('touchmove', onTouchMove, { passive: false });
        window.addEventListener('touchend', onTouchEnd);
        window.addEventListener('touchcancel', onTouchEnd);

        return () => {
            window.removeEventListener('mousemove', onMouseMove);
            window.removeEventListener('mouseup', onMouseUp);
            window.removeEventListener('touchmove', onTouchMove);
            window.removeEventListener('touchend', onTouchEnd);
            window.removeEventListener('touchcancel', onTouchEnd);
        };
    }, [isOpen, isDragging]);

    if (!isOpen) return null;

    const overlay = (
        <div className="fixed inset-0 z-[80] flex items-center justify-center">
            <div className="absolute inset-0 bg-black/70" onClick={onClose} />
            <div className="relative w-screen h-screen overflow-hidden">
                <div className="absolute top-4 right-4 z-10 flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                        className="px-3 py-1.5 rounded bg-white/90 text-gray-800 hover:bg-white text-sm"
                        title="Zoom out"
                    >
                        -
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setZoom(1);
                            setOffset({ x: 0, y: 0 });
                        }}
                        className="px-3 py-1.5 rounded bg-white/90 text-gray-800 hover:bg-white text-sm"
                        title="Reset zoom"
                    >
                        {Math.round(zoom * 100)}%
                    </button>
                    <button
                        type="button"
                        onClick={() => setZoom((z) => Math.min(4, Number((z + 0.25).toFixed(2))))}
                        className="px-3 py-1.5 rounded bg-white/90 text-gray-800 hover:bg-white text-sm"
                        title="Zoom in"
                    >
                        +
                    </button>
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-3 py-1.5 rounded bg-white/90 text-gray-800 hover:bg-white text-sm"
                        title="Close preview"
                    >
                        ×
                    </button>
                </div>
                <div
                    className="absolute inset-0 overflow-hidden touch-none flex items-center justify-center"
                    onWheel={(e) => {
                        e.preventDefault();
                        const delta = e.deltaY > 0 ? -0.1 : 0.1;
                        setZoom((z) => Math.min(4, Math.max(0.5, Number((z + delta).toFixed(2)))));
                    }}
                >
                    <img
                        src={imageUrl}
                        alt={imageAlt}
                        className={`max-w-none select-none ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
                        draggable={false}
                        onMouseDown={(e) => {
                            e.preventDefault();
                            setIsDragging(true);
                            dragStartRef.current = {
                                x: e.clientX,
                                y: e.clientY,
                                offsetX: offset.x,
                                offsetY: offset.y
                            };
                        }}
                        onTouchStart={(e) => {
                            const touch = e.touches[0];
                            if (!touch) return;
                            setIsDragging(true);
                            dragStartRef.current = {
                                x: touch.clientX,
                                y: touch.clientY,
                                offsetX: offset.x,
                                offsetY: offset.y
                            };
                        }}
                        style={{
                            transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})`,
                            transformOrigin: 'center center'
                        }}
                    />
                </div>
            </div>
        </div>
    );

    return typeof document !== 'undefined' ? createPortal(overlay, document.body) : overlay;
};

export default ImagePreviewOverlay;
