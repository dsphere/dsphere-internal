const postProcessMarkdown = (markdown) => {
    const src = String(markdown || '');
    if (!src) return '';
    let out = src;
    let insideLink = 0;
    let next = '';
    for (let i = 0; i < out.length; i += 1) {
        const ch = out[i];
        if (ch === '[') insideLink += 1;
        else if (ch === ']') insideLink = Math.max(0, insideLink - 1);
        if (insideLink > 0 && ch === '\n') {
            next += '\\\n';
        } else {
            next += ch;
        }
    }
    out = next;
    out = out.replace(/\[Skip to Content\]\(#[^)]+\)/gi, '');
    out = out.replace(/\n{3,}/g, '\n\n');
    return out.trim();
};

/**
 * Node/Cheerio HTML -> markdown conversion aligned with extension planner cleaner.
 * @param {typeof import('cheerio')} cheerioMod
 * @param {string} htmlFragment
 */
export const segmentHtmlToLlmMarkdownTextCheerio = (cheerioMod, htmlFragment) => {
    const raw = String(htmlFragment || '').trim();
    if (!raw) return '';
    const $$ = cheerioMod.load(`<div class="planner-md-root">${raw}</div>`, { decodeEntities: false });
    const lines = [];
    const BLOCK_TAGS = new Set([
        'div', 'section', 'article', 'main', 'aside',
        'p', 'ul', 'ol', 'li', 'table', 'dl',
        'h1', 'h2', 'h3', 'h4', 'h5', 'h6'
    ]);
    const normalizeDenseSpacing = (text) => String(text || '')
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/([A-Za-z])(\d)/g, '$1 $2')
        .replace(/(\d)([A-Za-z])/g, '$1 $2');
    const splitDenseTextIntoLines = (text) => {
        let t = normalizeDenseSpacing(String(text || ''));
        t = t.replace(
            /\b(Featured|New Exhibitor|Brands|Categories|Stand|Website|Email|Phone|Products|Documents|Brochure|Add to Plan|Stand shared with)\b/g,
            '\n$1'
        );
        t = t.replace(/\n{2,}/g, '\n').trim();
        return t
            .split('\n')
            .map((x) => x.replace(/\s+/g, ' ').trim())
            .filter(Boolean);
    };
    const pushLine = (line = '') => {
        const normalized = String(line || '').replace(/\s+/g, ' ').trim();
        if (!normalized) return;
        // Some pages compress many field labels/values into one dense text node.
        // Split those long blobs into scan-friendly lines before markdown emission.
        if (normalized.length > 420) {
            const parts = splitDenseTextIntoLines(normalized);
            if (parts.length > 1) {
                for (const part of parts) lines.push(part);
                return;
            }
        }
        lines.push(normalized);
    };
    const normalizeEmail = (value) => {
        const t = String(value || '').trim();
        const m = t.match(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i);
        return m ? String(m[0] || '').trim() : '';
    };
    const normalizePhone = (value) => {
        const t = String(value || '').trim();
        const cleaned = t.replace(/[^\d+().\-\s]/g, '').trim();
        const digits = cleaned.replace(/\D/g, '');
        if (digits.length < 7 || digits.length > 15) return '';
        return cleaned;
    };
    const isLikelyLabel = (value) => {
        const t = String(value || '').trim();
        if (!t) return false;
        if (t.length > 60) return false;
        if (/[|]/.test(t)) return false;
        if (/[.!?]\s*$/.test(t)) return false;
        const wordCount = t.split(/\s+/).filter(Boolean).length;
        return wordCount <= 6;
    };
    const emitStructuredInlineChildren = ($container, { allowLooseLines = true, bullet = false } = {}) => {
        const directChildren = $container.children().toArray().filter((child) => child && child.type === 'tag');
        if (directChildren.length < 2) return false;
        const INLINE_STRUCT_TAGS = new Set(['span', 'strong', 'b', 'em', 'small', 'label', 'a', 'i', 'u']);
        const allInlineLike = directChildren.every((child) =>
            INLINE_STRUCT_TAGS.has(String(child.name || '').toLowerCase())
        );
        if (!allInlineLike) return false;
        const childItems = directChildren
            .map((child) => {
                const $child = $$(child);
                const $directAnchor = $child.is('a') ? $child : $child.find('a[href]').first();
                return {
                    tag: String(child.name || '').toLowerCase(),
                    href: String($directAnchor?.attr?.('href') || '').trim(),
                    text: getInlineText($child)
                };
            })
            .filter((item) => Boolean(item.text));
        const childTexts = childItems.map((item) => item.text);
        if (childTexts.length < 2) return false;
        // Preserve actionable anchors (Website / Email / Phone) before any label-value pairing.
        const anchorItems = childItems.filter((item) => Boolean(item.href));
        if (anchorItems.length > 0) {
            let emitted = false;
            for (const item of anchorItems) {
                const text = String(item.text || '').trim();
                const href = String(item.href || '').trim();
                if (!href) continue;
                if (/^\s*mailto:/i.test(href)) {
                    const email = normalizeEmail(href.replace(/^\s*mailto:\s*/i, '')) || normalizeEmail(text);
                    if (email) {
                        pushLine(bullet ? `- Email Address: ${email}` : `Email Address: ${email}`);
                        emitted = true;
                        continue;
                    }
                } else if (/^\s*tel:/i.test(href)) {
                    const phone = normalizePhone(href.replace(/^\s*tel:\s*/i, '')) || normalizePhone(text);
                    if (phone) {
                        pushLine(bullet ? `- Phone Number: ${phone}` : `Phone Number: ${phone}`);
                        emitted = true;
                        continue;
                    }
                } else if (/^https?:/i.test(href) && /website/i.test(text)) {
                    pushLine(bullet ? `- Website URL: ${href}` : `Website URL: ${href}`);
                    emitted = true;
                    continue;
                }
            }
            if (emitted) return true;
        }
        // Pairwise label/value for repeated inline siblings: Label Value Label Value ...
        const pairs = [];
        const pairableCount = childTexts.length - (childTexts.length % 2);
        for (let i = 0; i < pairableCount; i += 2) {
            const left = String(childTexts[i] || '').replace(/\s*:\s*$/, '');
            const right = String(childTexts[i + 1] || '');
            if (!left || !right) continue;
            if (!isLikelyLabel(left)) {
                pairs.length = 0;
                break;
            }
            pairs.push(`${left}: ${right}`);
        }
        if (pairs.length > 0) {
            for (const pair of pairs) pushLine(bullet ? `- ${pair}` : pair);
            if (childTexts.length % 2 === 1) {
                const tailItem = childItems[childItems.length - 1] || null;
                const tail = String(tailItem?.text || '').trim();
                const href = String(tailItem?.href || '').trim();
                if (/^\s*mailto:/i.test(href)) {
                    const email = normalizeEmail(href.replace(/^\s*mailto:\s*/i, '')) || normalizeEmail(tail);
                    if (email) {
                        pushLine(bullet ? `- Email Address: ${email}` : `Email Address: ${email}`);
                    } else if (tail) {
                        pushLine(bullet ? `- ${tail}` : tail);
                    }
                } else if (/^\s*tel:/i.test(href)) {
                    const phone = normalizePhone(href.replace(/^\s*tel:\s*/i, '')) || normalizePhone(tail);
                    if (phone) {
                        pushLine(bullet ? `- Phone Number: ${phone}` : `Phone Number: ${phone}`);
                    } else if (tail) {
                        pushLine(bullet ? `- ${tail}` : tail);
                    }
                } else if (tail) {
                    pushLine(bullet ? `- ${tail}` : tail);
                }
            }
            return true;
        }
        if (allowLooseLines) {
            // Otherwise keep structure by writing each direct child on its own line.
            for (const item of childItems) {
                const text = String(item.text || '').trim();
                const href = String(item.href || '').trim();
                if (!text) continue;
                if (/^\s*mailto:/i.test(href)) {
                    const email = normalizeEmail(href.replace(/^\s*mailto:\s*/i, '')) || normalizeEmail(text);
                    if (email) {
                        pushLine(bullet ? `- Email Address: ${email}` : `Email Address: ${email}`);
                        continue;
                    }
                } else if (/^\s*tel:/i.test(href)) {
                    const phone = normalizePhone(href.replace(/^\s*tel:\s*/i, '')) || normalizePhone(text);
                    if (phone) {
                        pushLine(bullet ? `- Phone Number: ${phone}` : `Phone Number: ${phone}`);
                        continue;
                    }
                }
                pushLine(bullet ? `- ${text}` : text);
            }
            return true;
        }
        return false;
    };
    const getInlineText = ($el) => String($el.text() || '').replace(/\s+/g, ' ').trim();
    const getDirectText = ($el) => {
        if (!$el || typeof $el.contents !== 'function') return '';
        const chunks = [];
        $el.contents().each((_, node) => {
            if (node && node.type === 'text') {
                const t = String(node.data || '').replace(/\s+/g, ' ').trim();
                if (t) chunks.push(t);
            }
        });
        return chunks.join(' ').trim();
    };
    const walk = (el, depth = 0) => {
        if (!el || el.type !== 'tag') return;
        const tag = String(el.name || '').toLowerCase();
        const $el = $$(el);
        if (['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(tag)) {
            const level = Math.min(6, Math.max(1, Number(tag.slice(1)) || 1));
            const text = getInlineText($el);
            if (text) pushLine(`${'#'.repeat(level)} ${text}`);
            return;
        }
        if (tag === 'p') {
            if (emitStructuredInlineChildren($el, { allowLooseLines: false, bullet: false })) return;
            const childCount = $el.children().length;
            if (childCount === 0) {
                const text = getInlineText($el);
                if (text) pushLine(text);
                return;
            }
            const direct = getDirectText($el);
            if (direct) pushLine(direct);
            $el.children().each((_, child) => walk(child, depth));
            return;
        }
        if (tag === 'li') {
            if (emitStructuredInlineChildren($el, { allowLooseLines: false, bullet: true })) return;
            const childCount = $el.children().length;
            if (childCount === 0) {
                const text = getInlineText($el);
                if (text) pushLine(`${'  '.repeat(Math.max(0, depth))}- ${text}`);
                return;
            }
            const direct = getDirectText($el);
            if (direct) pushLine(`${'  '.repeat(Math.max(0, depth))}- ${direct}`);
            $el.children().each((_, child) => walk(child, depth + 1));
            return;
        }
        if (tag === 'a') {
            const text = getInlineText($el);
            const href = String($el.attr('href') || '').trim();
            if (/^\s*mailto:/i.test(href)) {
                const email = normalizeEmail(href.replace(/^\s*mailto:\s*/i, '')) || normalizeEmail(text);
                if (email) {
                    pushLine(`Email Address: ${email}`);
                } else if (text) {
                    pushLine(text);
                }
                return;
            }
            if (/^\s*tel:/i.test(href)) {
                const phone = normalizePhone(href.replace(/^\s*tel:\s*/i, '')) || normalizePhone(text);
                if (phone) {
                    pushLine(`Phone Number: ${phone}`);
                } else if (text) {
                    pushLine(text);
                }
                return;
            }
            if (text && href && !/^\s*javascript:/i.test(href)) {
                pushLine(`[${text}](${href})`);
            } else if (text) {
                pushLine(text);
            }
            return;
        }
        if (tag === 'img') {
            const src = String($el.attr('src') || '').trim();
            const alt = String($el.attr('alt') || '').trim();
            if (src) pushLine(`![${alt}](${src})`);
            return;
        }
        if (tag === 'table') {
            const rows = [];
            $el.find('tr').each((_, tr) => {
                const cells = [];
                $$(tr).find('th,td').each((__, cell) => {
                    const cellText = String($$(cell).text() || '').replace(/\s+/g, ' ').trim();
                    if (cellText) cells.push(cellText);
                });
                if (cells.length > 0) rows.push(cells);
            });
            if (rows.length > 0) {
                const header = rows[0];
                lines.push(`| ${header.join(' | ')} |`);
                lines.push(`| ${header.map(() => '---').join(' | ')} |`);
                for (const row of rows.slice(1)) {
                    lines.push(`| ${row.join(' | ')} |`);
                    const pairs = [];
                    for (let i = 0; i < Math.min(header.length, row.length); i += 1) {
                        const h = String(header[i] || '').trim();
                        const v = String(row[i] || '').trim();
                        if (h && v) pairs.push(`${h}: ${v}`);
                    }
                    if (pairs.length > 0) {
                        pushLine(`- ${pairs.join(' | ')}`);
                    }
                }
            }
            return;
        }
        if (tag === 'dl') {
            const parts = [];
            let pendingKey = '';
            $el.children().each((_, child) => {
                const cTag = String(child?.name || '').toLowerCase();
                const cText = getInlineText($$(child));
                if (!cText) return;
                if (cTag === 'dt') {
                    pendingKey = cText.replace(/:\s*$/, '');
                    return;
                }
                if (cTag === 'dd') {
                    if (pendingKey) {
                        parts.push(`${pendingKey}: ${cText}`);
                        pendingKey = '';
                    } else {
                        parts.push(cText);
                    }
                }
            });
            for (const part of parts) pushLine(`- ${part}`);
            return;
        }
        if (tag === 'ul' || tag === 'ol') {
            $el.children().each((_, child) => walk(child, depth + 1));
            return;
        }
        if (['div', 'section', 'article', 'main'].includes(tag)) {
            const childTags = $el.children().toArray().filter((child) => child && child.type === 'tag');
            const divChildren = childTags.filter((child) => String(child.name || '').toLowerCase() === 'div');
            if (divChildren.length === 2 && childTags.length === 2) {
                const left = getInlineText($$(divChildren[0]));
                const right = getInlineText($$(divChildren[1]));
                if (left && right) {
                    const key = left.replace(/\s*:\s*$/, '');
                    pushLine(`${key}: ${right}`);
                    return;
                }
            }
            if (emitStructuredInlineChildren($el, { allowLooseLines: true, bullet: true })) {
                return;
            }
        }
        const hasBlockChildren = $el.children().toArray().some((child) =>
            child && child.type === 'tag' && BLOCK_TAGS.has(String(child.name || '').toLowerCase())
        );
        const text = getInlineText($el);
        const childCount = $el.children().length;
        if (text && childCount === 0) {
            pushLine(text);
            return;
        }
        $el.children().each((_, child) => walk(child, depth));
    };
    $$('.planner-md-root').children().each((_, child) => walk(child, 0));
    // Fallback: ensure contact anchors survive even when surrounding markup is dense/minified.
    const existingText = lines.join('\n');
    const existingEmails = new Set(
        Array.from(existingText.matchAll(/Email Address:\s*([^\s,;|)\]]+)/gi)).map((m) => String(m[1] || '').trim())
    );
    const existingPhones = new Set(
        Array.from(existingText.matchAll(/Phone Number:\s*([^\n\r]+)/gi)).map((m) => normalizePhone(String(m[1] || '')))
    );
    const fallbackEmails = new Set();
    const fallbackPhones = new Set();
    $$('.planner-md-root').find('a[href]').each((_, anchor) => {
        const $a = $$(anchor);
        const href = String($a.attr('href') || '').trim();
        const text = getInlineText($a);
        if (/^\s*mailto:/i.test(href)) {
            const email = normalizeEmail(href.replace(/^\s*mailto:\s*/i, '')) || normalizeEmail(text);
            if (email && !existingEmails.has(email)) fallbackEmails.add(email);
            return;
        }
        if (/^\s*tel:/i.test(href)) {
            const phone = normalizePhone(href.replace(/^\s*tel:\s*/i, '')) || normalizePhone(text);
            if (phone && !existingPhones.has(phone)) fallbackPhones.add(phone);
        }
    });
    for (const email of fallbackEmails) {
        pushLine(`Email Address: ${email}`);
    }
    for (const phone of fallbackPhones) {
        pushLine(`Phone Number: ${phone}`);
    }
    return postProcessMarkdown(lines.join('\n'));
};

/**
 * Node/Cheerio HTML -> compact structured text conversion.
 * @param {typeof import('cheerio')} cheerioMod
 * @param {string} htmlFrag
 */
export const segmentHtmlToLlmStructuredTextCheerio = (cheerioMod, htmlFrag) => {
    const raw = String(htmlFrag || '').trim();
    if (!raw) return '';
    const $$ = cheerioMod.load(`<div class="planner-llm-root">${raw}</div>`, { decodeEntities: false });
    const lines = [];
    const collectSrcsetUrls = (srcset) => {
        const rawSrcset = String(srcset || '').trim();
        if (!rawSrcset) return [];
        return rawSrcset
            .split(',')
            .map((part) => String(part || '').trim().split(/\s+/)[0] || '')
            .filter(Boolean);
    };
    const normalizePhone = (value) => {
        const t = String(value || '').trim();
        if (!t) return '';
        const digits = t.replace(/\D/g, '');
        if (digits.length < 7 || digits.length > 15) return '';
        return t;
    };
    const appendEntityLinesFromText = (text, seen) => {
        const src = String(text || '');
        if (!src) return;
        const urlMatches = src.match(/\bhttps?:\/\/[^\s<>"')]+/gi) || [];
        for (const m of urlMatches) {
            const v = String(m || '').trim();
            const key = `url|${v}`;
            if (v && !seen.has(key)) {
                seen.add(key);
                lines.push(`Website URL: ${v}`);
            }
        }
        const emailMatches = src.match(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi) || [];
        for (const m of emailMatches) {
            const v = String(m || '').trim();
            const key = `email|${v}`;
            if (v && !seen.has(key)) {
                seen.add(key);
                lines.push(`Email Address: ${v}`);
            }
        }
        const phoneMatches = src.match(/(?:\+?\d[\d\s().-]{6,}\d)/g) || [];
        for (const m of phoneMatches) {
            const v = normalizePhone(m);
            const key = `phone|${v}`;
            if (v && !seen.has(key)) {
                seen.add(key);
                lines.push(`Phone Number: ${v}`);
            }
        }
    };
    const appendContextEntityBlock = ($scope) => {
        if (!$scope || $scope.length === 0) return;
        const seen = new Set();
        appendEntityLinesFromText($scope.text(), seen);
        const rootNode = $scope.get(0);
        const selfTag = rootNode && rootNode.type === 'tag' ? String(rootNode.name || '').toLowerCase() : '';
        if (selfTag === 'a') {
            const href = String($scope.attr('href') ?? '').trim();
            if (href && !/^\s*javascript:/i.test(href)) {
                const key = `url|${href}`;
                if (!seen.has(key)) {
                    seen.add(key);
                    lines.push(`Website URL: ${href}`);
                }
            }
        } else if (selfTag === 'img') {
            const src = String($scope.attr('src') ?? '').trim();
            if (src) {
                const key = `img|${src}`;
                if (!seen.has(key)) {
                    seen.add(key);
                    lines.push(`Image URL: ${src}`);
                }
            }
            const srcset = String($scope.attr('srcset') ?? '').trim();
            collectSrcsetUrls(srcset).forEach((candidate) => {
                const key = `img|${candidate}`;
                if (!seen.has(key)) {
                    seen.add(key);
                    lines.push(`Image URL: ${candidate}`);
                }
            });
        }
        $scope.find('a[href]').each((_, a) => {
            const href = String($$(a).attr('href') ?? '').trim();
            if (!href || /^\s*javascript:/i.test(href)) return;
            const key = `url|${href}`;
            if (!seen.has(key)) {
                seen.add(key);
                lines.push(`Website URL: ${href}`);
            }
        });
        $scope.find('img').each((_, img) => {
            const src = String($$(img).attr('src') ?? '').trim();
            if (src) {
                const key = `img|${src}`;
                if (!seen.has(key)) {
                    seen.add(key);
                    lines.push(`Image URL: ${src}`);
                }
            }
            const srcset = String($$(img).attr('srcset') ?? '').trim();
            collectSrcsetUrls(srcset).forEach((candidate) => {
                const key = `img|${candidate}`;
                if (!seen.has(key)) {
                    seen.add(key);
                    lines.push(`Image URL: ${candidate}`);
                }
            });
        });
    };
    const walk = (el) => {
        if (!el || el.type !== 'tag') return;
        const tag = String(el.name || '').toLowerCase();
        const $el = $$(el);
        if (['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(tag)) {
            const t = $el.text().replace(/\s+/g, ' ').trim();
            if (t) {
                lines.push(`[${t}]`);
                appendContextEntityBlock($el);
            }
            return;
        }
        if (tag === 'p') {
            const t = $el.text().replace(/\s+/g, ' ').trim();
            if (t) {
                lines.push(t);
                appendContextEntityBlock($el);
            }
            return;
        }
        if (tag === 'li') {
            const t = $el.text().replace(/\s+/g, ' ').trim();
            if (t) {
                lines.push(`- ${t}`);
                appendContextEntityBlock($el);
            }
            return;
        }
        if (tag === 'table') {
            lines.push('Table:');
            $el.find('tr').each((__, tr) => {
                const cells = $$(tr).find('th,td')
                    .map((___, td) => $$(td).text().replace(/\s+/g, ' ').trim())
                    .get()
                    .filter(Boolean);
                if (cells.length > 0) {
                    const row = cells.join(' | ');
                    lines.push(row);
                    appendContextEntityBlock($$(tr));
                }
            });
            return;
        }
        if (tag === 'a') {
            const t = $el.text().replace(/\s+/g, ' ').trim();
            if (t) lines.push(t);
            appendContextEntityBlock($el);
            return;
        } else if (tag === 'img') {
            appendContextEntityBlock($el);
            return;
        }
        const directTextSeen = new Set();
        $el.contents().each((_, c) => {
            if (c && c.type === 'text') appendEntityLinesFromText(String(c.data || ''), directTextSeen);
        });
        $el.children().each((_, c) => walk(c));
    };
    $$('.planner-llm-root').children().each((_, c) => walk(c));
    return lines.join('\n').trim();
};
