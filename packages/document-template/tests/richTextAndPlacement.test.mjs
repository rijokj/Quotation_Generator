import assert from 'node:assert/strict';
import test from 'node:test';
import { sanitizeRichTextHtml } from '../dist/index.js';
import { renderQuotationHtml } from '../dist/server.js';

test('sanitizeRichTextHtml keeps B/I/U/S, lists, safe hex colors and strips unsafe scripts/attributes', () => {
  const dirty =
    '<p><b>Bold</b> <span style="font-style: italic; text-decoration: underline; color: #17365D;">Styled</span> <s>Old</s></p><ul><li>DEWA</li><li>Gas</li></ul><script>alert(1)</script><img src="x" onerror="alert(2)"><u>Safe</u>';
  const clean = sanitizeRichTextHtml(dirty);
  assert.ok(clean.includes('<strong>Bold</strong>'));
  assert.ok(clean.includes('<span style="color:#17365D"><em><u>Styled</u></em></span>'));
  assert.ok(clean.includes('<s>Old</s>'));
  assert.ok(clean.includes('<ul><li>DEWA</li><li>Gas</li></ul>'));
  assert.ok(clean.includes('<u>Safe</u>'));
  assert.equal(clean.includes('script'), false);
  assert.equal(clean.includes('onerror'), false);
  assert.equal(clean.includes('<img'), false);
});

test('renderQuotationHtml renders custom paragraphs in chosen locations (after_table1, after_signature)', () => {
  const html = renderQuotationHtml({
    fontsDir: new URL('../../../assets/fonts', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'),
    data: {
      referenceNumber: 'PA-2026-12-201',
      revision: 0,
      type: 'rental',
      titleBanner: 'Rental Proposal',
      dateFormatted: 'December 15, 2026',
      client: { name: 'Test Client', attention: 'Mr. Test' },
      property: { location: 'Jebel Ali' },
      subject: 'Rental Proposal | Staff Accommodation',
      table2Headers: ['Feature', 'Details'],
      features: [{ label: 'Rooms', value: '100', order: 1, isVisible: true }],
      paragraphs: {
        utilities: '<strong>DEWA</strong> borne by landlord.',
        availabilityLine: 'Subject to availability.',
        closing: '<i>Thank you.</i>',
        styles: {
          utilities: {
            boxStyle: 'accent_left',
            fontSizePt: 10.5,
            indentLeftPt: 8,
            visible: true,
          },
          availabilityLine: {
            visible: false,
          },
        },
        customParagraphs: [
          {
            id: 'top-intro',
            title: 'Introductory Note',
            content: '<u>Priority</u> proposal for your team.',
            location: 'after_table1',
            align: 'left',
            order: 1,
          },
          {
            id: 'footer-note',
            title: 'Validity',
            content: 'Valid for <strong>14 days</strong>.',
            location: 'after_signature',
            align: 'center',
            order: 1,
          },
        ],
      },
      senders: [{ name: 'Nowshad Ahamed', mobile: '+971 50 651 2164' }],
      layout: {
        paperSize: 'A4',
        orientation: 'portrait',
        smartFit: true,
        layoutMode: 'standard',
        fontScale: 1,
      },
      assets: {},
    },
  });

  const table1End = html.indexOf('Subject</td>');
  const table2Header = html.indexOf('<th>Details</th>') !== -1 ? html.indexOf('<th>Details</th>') : html.indexOf('>Details</th>');
  const introPos = html.indexOf('Introductory Note');
  const sigPos = html.indexOf('Best regards,');
  const validityPos = html.indexOf('Valid for <strong>14 days</strong>');

  assert.ok(introPos > table1End && introPos < table2Header, 'after_table1 block must render between Table 1 and Table 2');
  assert.ok(validityPos > sigPos, 'after_signature block must render after Best regards signature block');
  assert.ok(html.includes('<strong>DEWA</strong>'));
  assert.ok(html.includes('<em>Thank you.</em>'));
  assert.ok(html.includes('<u>Priority</u>'));
  assert.ok(html.includes('10.50pt'));
  assert.ok(html.includes('padding-left:8pt') || html.includes('padding-left: 8pt'));
  assert.equal(html.includes('Subject to availability.'), false, 'Hidden paragraph must not render');
  // Client Name value cell in Table 1 must be top-aligned (never vertically centered)
  assert.ok(html.includes('vertical-align:top') || html.includes('vertical-align: top'));
  assert.equal(html.includes('vertical-align:middle') || html.includes('vertical-align: middle'), false);
});

test('sanitizeRichTextHtml collapses empty <br> boxes to empty string while keeping multi-paragraph breaks', () => {
  assert.equal(sanitizeRichTextHtml('<br>'), '');
  assert.equal(sanitizeRichTextHtml('<div><br></div>'), '');
  assert.equal(
    sanitizeRichTextHtml('Line one<div><br></div><div>Line two</div>'),
    'Line one\n\nLine two',
  );
});
