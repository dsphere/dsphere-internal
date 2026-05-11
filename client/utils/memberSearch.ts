import { match } from 'pinyin-pro';

type MemberSearchable = {
    name?: string;
    email?: string;
    title?: string;
    department?: string;
    teamName?: string;
};

const normalize = (value: string | undefined | null) => String(value || '').trim().toLowerCase();

const includesNormalized = (value: string | undefined, query: string) => normalize(value).includes(query);

const matchesPinyin = (name: string | undefined, query: string) => {
    if (!name || !query) return false;
    try {
        return Boolean(
            match(name, query, { precision: 'start', lastPrecision: 'start', insensitive: true, space: 'ignore', v: true }) ||
            match(name, query, { precision: 'first', insensitive: true, space: 'ignore', v: true })
        );
    } catch {
        return false;
    }
};

export const memberMatchesQuery = (member: MemberSearchable, rawQuery: string) => {
    const query = normalize(rawQuery);
    if (!query) return true;

    if (
        includesNormalized(member.name, query) ||
        includesNormalized(member.email, query) ||
        includesNormalized(member.title, query) ||
        includesNormalized(member.department, query) ||
        includesNormalized(member.teamName, query)
    ) {
        return true;
    }

    if (/[a-z]/i.test(query)) {
        return matchesPinyin(member.name, query);
    }

    return false;
};
