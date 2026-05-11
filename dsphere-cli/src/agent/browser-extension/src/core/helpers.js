import { ui } from './dom.js';

export const esc = (text) => {
    const el = document.createElement('span');
    el.textContent = String(text || '');
    return el.innerHTML;
};

export const scrollToBottom = () => {
    requestAnimationFrame(() => {
        ui.mainScroll.scrollTop = ui.mainScroll.scrollHeight;
    });
};
