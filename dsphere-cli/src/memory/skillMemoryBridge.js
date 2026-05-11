import fs from 'node:fs';
import path from 'node:path';
import { pushCacheEntry } from './memoryCacheSync.js';

const normalize = (value) => String(value || '').trim();

const resolveSkillMemoryDir = (workspaceDir = '') => {
    const base = normalize(workspaceDir) || path.join(process.cwd(), '.runner-workspace');
    const dir = path.join(base, 'memory-skill');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
};

export const writeSkillMemoryHint = ({
    workspaceDir = '',
    taskKind = '',
    goal = '',
    patternKey = '',
    hint = ''
} = {}) => {
    const dir = resolveSkillMemoryDir(workspaceDir);
    const key = normalize(patternKey) || 'default';
    const file = path.join(dir, `${key.replace(/[^a-z0-9._-]/gi, '_')}.json`);
    const prev = fs.existsSync(file)
        ? JSON.parse(fs.readFileSync(file, 'utf8') || '{}')
        : {};
    const next = {
        patternKey: key,
        taskKind: normalize(taskKind) || null,
        goal: normalize(goal).slice(0, 400),
        hint: normalize(hint).slice(0, 1000),
        updatedAt: new Date().toISOString(),
        hitCount: Math.max(0, Number(prev.hitCount || 0)) + 1
    };
    fs.writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
    void pushCacheEntry({
        cacheType: 'memory-skill',
        cacheKey: key,
        payloadJson: next,
        targetLabel: normalize(goal)?.slice(0, 512) || null
    }).catch(() => null);
    return file;
};

export const readSkillMemoryHint = ({ workspaceDir = '', patternKey = '' } = {}) => {
    const key = normalize(patternKey);
    if (!key) return null;
    const dir = resolveSkillMemoryDir(workspaceDir);
    const file = path.join(dir, `${key.replace(/[^a-z0-9._-]/gi, '_')}.json`);
    if (!fs.existsSync(file)) return null;
    try {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8') || '{}');
        return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
        return null;
    }
};
