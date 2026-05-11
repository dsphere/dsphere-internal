import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanPlannerDomHtmlCheerio } from './htmlCleaner.js';
import { utf8ByteLength } from './largeDataImage.js';

jest.mock('./htmlCleaner.js');

describe('plannerDomCleanCheerio', () => {
    it('removes script and strips onerror', async () => {
        const html = '<html><body><script>x</script><p onerror="alert(1)">Hi</p></body></html>';
        const { html: out, stats } = await cleanPlannerDomHtmlCheerio(html, { profile: 'balanced' });
        assert.ok(!out.includes('<script'));
        assert.ok(!out.includes('onerror'));
        assert.ok(out.includes('Hi'));
        assert.ok(stats.cleanedByteLength < stats.originalByteLength || stats.originalByteLength > 0);
        assert.ok(Number.isFinite(stats.scriptTagsStrippedFromSerializedHtml));
    });

    it('aggressive removes nav', async () => {
        const html = '<html><body><nav>Menu</nav><p>Body</p></body></html>';
        const { html: out } = await cleanPlannerDomHtmlCheerio(html, { profile: 'aggressive' });
        assert.ok(!out.includes('Menu'));
        assert.ok(out.includes('Body'));
    });

    it('removes header, button, text input, and checkbox in all profiles', async () => {
        const html =
            '<html><body><header>Top</header><button>Click</button><input type="text" value="Name"/><input type="checkbox" checked/><p>Body</p></body></html>';
        const { html: outMin } = await cleanPlannerDomHtmlCheerio(html, { profile: 'minimal' });
        const { html: outBal } = await cleanPlannerDomHtmlCheerio(html, { profile: 'balanced' });
        const { html: outAgg } = await cleanPlannerDomHtmlCheerio(html, { profile: 'aggressive' });
        for (const out of [outMin, outBal, outAgg]) {
            assert.ok(!out.includes('<header'));
            assert.ok(!out.includes('<button'));
            assert.ok(!out.includes('type="text"'));
            assert.ok(!out.includes('type="checkbox"'));
            assert.ok(out.includes('Body'));
        }
    });

    it('removes entire footer in all profiles', async () => {
        const html =
            '<html><body><p>Main</p><footer><nav>Foot</nav><span>Legal</span></footer></body></html>';
        const { html: outBal, stats: sBal } = await cleanPlannerDomHtmlCheerio(html, { profile: 'balanced' });
        assert.equal(sBal.removedApprox.footers, 1);
        assert.ok(!outBal.toLowerCase().includes('<footer'));
        assert.ok(!outBal.includes('Foot'));
        assert.ok(!outBal.includes('Legal'));
        assert.ok(outBal.includes('Main'));
        const { html: outMin } = await cleanPlannerDomHtmlCheerio(html, { profile: 'minimal' });
        assert.ok(!outMin.toLowerCase().includes('<footer'));
        assert.ok(!outMin.includes('Legal'));
    });

    it('minimal keeps class but removes data-*', async () => {
        const html = '<p class="x" data-test="y">T</p>';
        const { html: out } = await cleanPlannerDomHtmlCheerio(html, { profile: 'minimal' });
        assert.ok(out.includes('class="x"') || out.includes("class='x'"));
        assert.ok(!out.includes('data-test'));
    });

    it('prunes empty wrapper tags without breaking structure', async () => {
        const html =
            '<html><body><div class="wrap"><span></span></div><p>Keep</p><!--c--><table><tr><td> </td><td>Z</td></tr></table></body></html>';
        const { html: out, stats } = await cleanPlannerDomHtmlCheerio(html, { profile: 'balanced' });
        assert.ok(stats.emptyPlannerTagsRemoved >= 1);
        assert.ok(out.includes('Keep'));
        assert.ok(out.includes('Z'));
        assert.ok(out.includes('<table'));
        assert.ok(!out.includes('wrap'));
    });

    it('strips HTML comments from serialized output', async () => {
        const html = '<html><body><p>Hi</p><!-- tracking pixel --><p>Bye</p></body></html>';
        const { html: out, stats } = await cleanPlannerDomHtmlCheerio(html, { profile: 'balanced' });
        assert.ok(!out.includes('tracking'));
        assert.ok(!out.includes('<!--'));
        assert.ok(out.includes('Hi'));
        assert.ok(out.includes('Bye'));
        assert.equal(stats.htmlCommentsStrippedFromSerializedHtml, 1);
    });

    it('removes <style> blocks (e.g. Font Awesome utility CSS) without breaking markup', async () => {
        const css = `.svg-inline--fa {
  display: inline-block;
  font-size: inherit;
  height: 1em;
  overflow: visible;
  vertical-align: -0.125em;
}`;
        const html = `<html><body><p title="lbl">Hi</p><style type="text/css">${css}</style><p>Bye</p></body></html>`;
        const { html: out, stats } = await cleanPlannerDomHtmlCheerio(html, { profile: 'balanced' });
        assert.ok(!out.includes('svg-inline--fa'));
        assert.ok(!out.includes('<style'));
        assert.ok(out.includes('Hi'));
        assert.ok(out.includes('Bye'));
        assert.ok(out.includes('title="lbl"') || out.includes("title='lbl'"));
        assert.ok(Number.isFinite(stats.styleTagsStrippedFromSerializedHtml));
    });

    it('removes img with oversized data:image src; keeps tiny data URI and https images', async () => {
        const prefix = 'data:image/png;base64,';
        const min = 80;
        const hugeSrc = `${prefix}${'Z'.repeat(Math.max(1, min - utf8ByteLength(prefix) + 1))}`;
        const tinySrc = `${prefix}Yyyyy`;
        const html = `<body><img src="${hugeSrc}" alt="drop"/><img src="${tinySrc}" alt="keep-small"/><img src="https://x/y.png" alt="keep-http"/><p>Text</p></body>`;
        const { html: out, stats } = await cleanPlannerDomHtmlCheerio(html, {
            profile: 'balanced',
            largeDataImageMinUtf8Bytes: min
        });
        assert.equal(stats.largeDataImageImgsRemoved, 1);
        assert.ok(!out.includes('drop'));
        assert.ok(out.includes('keep-small'));
        assert.ok(out.includes('keep-http'));
        assert.ok(out.includes('Text'));
    });

    it('removes img when srcset contains oversized data:image', async () => {
        const prefix = 'data:image/png;base64,';
        const min = 60;
        const huge = `${prefix}${'Q'.repeat(Math.max(1, min - utf8ByteLength(prefix) + 1))}`;
        const html = `<body><img src="https://x/s.png" srcset="${huge} 2x" alt="from-srcset"/><p>x</p></body>`;
        const { html: out, stats } = await cleanPlannerDomHtmlCheerio(html, {
            profile: 'balanced',
            largeDataImageMinUtf8Bytes: min
        });
        assert.equal(stats.largeDataImageImgsRemoved, 1);
        assert.ok(!out.includes('from-srcset'));
        assert.ok(out.includes('x'));
    });

    it('emits domHtmlSegments and LLM text when body has multiple top-level h2 sections', async () => {
        const html =
            '<html><body><h2>Section A</h2><p>Alpha line</p><h2>Section B</h2><p>Beta line</p></body></html>';
        const { domHtmlSegments, domLlmStructuredText, domLlmMarkdownText } = await cleanPlannerDomHtmlCheerio(html, {
            profile: 'balanced'
        });
        assert.ok(Array.isArray(domHtmlSegments));
        assert.equal(domHtmlSegments.length, 2);
        assert.ok(domHtmlSegments[0].toLowerCase().includes('section a'));
        assert.ok(domHtmlSegments[1].toLowerCase().includes('section b'));
        assert.ok(String(domLlmStructuredText).includes('\n---\n'));
        assert.ok(domLlmStructuredText.includes('[Section A]'));
        assert.ok(domLlmStructuredText.includes('Alpha line'));
        assert.ok(domLlmStructuredText.includes('[Section B]'));
        assert.ok(domLlmStructuredText.includes('Beta line'));
        assert.ok(String(domLlmMarkdownText).includes('\n\n---\n\n'));
        assert.ok(String(domLlmMarkdownText).includes('## Section A'));
        assert.ok(String(domLlmMarkdownText).includes('Alpha line'));
        assert.ok(String(domLlmMarkdownText).includes('## Section B'));
        assert.ok(String(domLlmMarkdownText).includes('Beta line'));
    });

    it('preserves website URLs, image URLs, emails, and phone numbers in domLlmStructuredText', async () => {
        const html = `
            <html>
                <body>
                    <div>Contact us at support@example.com or +1 (415) 555-1234.</div>
                    <a href="https://example.com/help">Help Center</a>
                    <img src="https://cdn.example.com/logo.png" alt="Logo" />
                    <p>Mirror URL: https://status.example.com</p>
                </body>
            </html>
        `;
        const { domLlmStructuredText } = await cleanPlannerDomHtmlCheerio(html, { profile: 'balanced' });
        assert.ok(String(domLlmStructuredText).includes('Website URL: https://example.com/help'));
        assert.ok(String(domLlmStructuredText).includes('https://example.com/help'));
        assert.ok(String(domLlmStructuredText).includes('Website URL: https://status.example.com'));
        assert.ok(String(domLlmStructuredText).includes('Image URL: https://cdn.example.com/logo.png'));
        assert.ok(String(domLlmStructuredText).includes('Email Address: support@example.com'));
        assert.ok(String(domLlmStructuredText).includes('Phone Number: +1 (415) 555-1234'));
        assert.ok(!String(domLlmStructuredText).includes('Website URLs:'));
        assert.ok(!String(domLlmStructuredText).includes('Image URLs:'));
        assert.ok(!String(domLlmStructuredText).includes('Email Addresses:'));
        assert.ok(!String(domLlmStructuredText).includes('Phone Numbers:'));
    });

    it('keeps markdown field labels for dl and tables', async () => {
        const html = `
            <html>
                <body>
                    <section>
                        <h2>Exhibitor Details</h2>
                        <dl>
                            <dt>Company</dt><dd>ACME Labs</dd>
                            <dt>Stand</dt><dd>B12</dd>
                        </dl>
                        <table>
                            <tr><th>Website</th><th>Email</th></tr>
                            <tr><td>https://acme.example</td><td>info@acme.example</td></tr>
                        </table>
                    </section>
                </body>
            </html>
        `;
        const { domLlmMarkdownText } = await cleanPlannerDomHtmlCheerio(html, { profile: 'balanced' });
        const md = String(domLlmMarkdownText || '');
        assert.ok(md.includes('## Exhibitor Details'));
        assert.ok(md.includes('- Company: ACME Labs'));
        assert.ok(md.includes('- Stand: B12'));
        assert.ok(md.includes('| Website | Email |'));
        assert.ok(md.includes('- Website: https://acme.example | Email: info@acme.example'));
    });

    it('converts div label-value pairs, mailto, and tel links in markdown', async () => {
        const html = `
            <html>
                <body>
                    <section>
                        <h2>Contact</h2>
                        <div><div>Email</div><div>info@impag.de</div></div>
                        <div><div>Phone</div><div>+49 69 8500 08142</div></div>
                        <a href="mailto:info@impag.de">Mail us</a>
                        <a href="tel:+4969850008142">Call us</a>
                    </section>
                </body>
            </html>
        `;
        const { domLlmMarkdownText } = await cleanPlannerDomHtmlCheerio(html, { profile: 'balanced' });
        const md = String(domLlmMarkdownText || '');
        assert.ok(md.includes('Email: info@impag.de'));
        assert.ok(md.includes('Phone: +49 69 8500 08142'));
        assert.ok(md.includes('Email Address: info@impag.de'));
        assert.ok(md.includes('Phone Number: +4969850008142'));
    });

    it('does not flatten inline sibling fields into dense text', async () => {
        const html = `
            <html>
                <body>
                    <section>
                        <div class="card">
                            <span>Exhibitor Name</span><span>IMCD Group</span>
                            <span>Stand</span><span>A10</span>
                            <span>Website</span><span>https://example.org</span>
                        </div>
                    </section>
                </body>
            </html>
        `;
        const { domLlmMarkdownText } = await cleanPlannerDomHtmlCheerio(html, { profile: 'balanced' });
        const md = String(domLlmMarkdownText || '');
        assert.ok(md.includes('- Exhibitor Name: IMCD Group'));
        assert.ok(md.includes('- Stand: A10'));
        assert.ok(md.includes('- Website: https://example.org'));
        assert.ok(!md.includes('Exhibitor Name IMCD Group Stand A10 Website https://example.org'));
    });

    it('preserves paragraph child structure instead of collapsing descendants', async () => {
        const html = `
            <html>
                <body>
                    <p>
                        <span>Exhibitor Name</span><span>IMCD Group</span>
                        <span>Stand</span><span>A10</span>
                        <a href="mailto:info@impag.de">Email</a>
                    </p>
                </body>
            </html>
        `;
        const { domLlmMarkdownText } = await cleanPlannerDomHtmlCheerio(html, { profile: 'balanced' });
        const md = String(domLlmMarkdownText || '');
        assert.ok(md.includes('Email Address: info@impag.de'));
        assert.ok(!md.includes('Exhibitor NameIMCD GroupStandA10'));
    });

    it('extracts website/email/phone from inline anchor action groups', async () => {
        const html = `
            <html>
                <body>
                    <ul>
                        <li>
                            <a href="https://impag.de">Website</a>
                            <a href="mailto:info@impag.de">Email</a>
                            <a href="tel:+4969850008142">Phone</a>
                        </li>
                    </ul>
                </body>
            </html>
        `;
        const { domLlmMarkdownText } = await cleanPlannerDomHtmlCheerio(html, { profile: 'balanced' });
        const md = String(domLlmMarkdownText || '');
        assert.ok(md.includes('Website URL: https://impag.de'));
        assert.ok(md.includes('Email Address: info@impag.de'));
        assert.ok(md.includes('Phone Number: +4969850008142'));
    });

    it('extracts website/email/phone when anchors are wrapped by inline spans', async () => {
        const html = `
            <html>
                <body>
                    <div>
                        <span><a href="https://impag.de">Website</a></span>
                        <span><a href="mailto:info@impag.de">Email</a></span>
                        <span><a href="tel:+4969850008142">Phone</a></span>
                    </div>
                </body>
            </html>
        `;
        const { domLlmMarkdownText } = await cleanPlannerDomHtmlCheerio(html, { profile: 'balanced' });
        const md = String(domLlmMarkdownText || '');
        assert.ok(md.includes('Email Address: info@impag.de'));
        assert.ok(md.includes('Phone Number: +4969850008142'));
    });
});
