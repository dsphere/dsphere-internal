export const mapPlannerActionToBridge = (nextAction) => {
    const type = String(nextAction?.type || '').trim().toLowerCase();
    const candidateId = String(nextAction?.candidateId || '').trim();
    switch (type) {
        case 'click': {
            const clickAction = { type: 'click', selector: nextAction.selector || '' };
            if (candidateId) clickAction.candidateId = candidateId;
            return clickAction;
        }
        case 'click_xy':
            return { type: 'click_xy', x: nextAction.x, y: nextAction.y };
        case 'type': {
            const typeAction = { type: 'type', selector: nextAction.selector || '', text: nextAction.text || '' };
            if (candidateId) typeAction.candidateId = candidateId;
            return typeAction;
        }
        case 'press': {
            const pressAction = { type: 'press', key: nextAction.key || 'Enter' };
            if (nextAction.selector) pressAction.selector = nextAction.selector;
            if (candidateId) pressAction.candidateId = candidateId;
            return pressAction;
        }
        case 'scroll':
            return { type: 'scroll', direction: nextAction.direction || 'down', amount: nextAction.amount || 600 };
        case 'wait':
            return { type: 'wait', seconds: nextAction.seconds || 2 };
        case 'goto':
        case 'navigate':
            return { type: 'goto', url: nextAction.url || nextAction.selector || '' };
        default:
            return { type: 'wait', seconds: 1 };
    }
};

