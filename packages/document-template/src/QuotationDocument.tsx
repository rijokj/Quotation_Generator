import React from 'react';
import { parseRichTextNodes, type RichTextNode } from './richText.js';
import type {
  ParagraphLocation,
  ParagraphStyleConfig,
  QuotationDocumentData,
} from './types.js';

export interface QuotationDocumentProps {
  data: QuotationDocumentData;
}

const bidiStyle: React.CSSProperties = {
  unicodeBidi: 'plaintext',
};

const borderStyle = '1px solid var(--color-black)';

function renderRichNodes(nodes: RichTextNode[], keyPrefix = 'rt'): React.ReactNode[] {
  return nodes.map((node, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (node.type === 'text') {
      return <React.Fragment key={key}>{node.text}</React.Fragment>;
    }
    if (node.type === 'br') {
      return <br key={key} />;
    }
    const children = renderRichNodes(node.children, key);
    if (node.type === 'color') {
      return (
        <span key={key} style={{ color: node.color }}>
          {children}
        </span>
      );
    }
    if (node.tag === 'strong') return <strong key={key}>{children}</strong>;
    if (node.tag === 'em') return <em key={key}>{children}</em>;
    if (node.tag === 'u') return <u key={key}>{children}</u>;
    if (node.tag === 's') return <s key={key}>{children}</s>;
    if (node.tag === 'ul') {
      return (
        <ul key={key} style={{ margin: '2pt 0 2pt 18pt', padding: 0 }}>
          {children}
        </ul>
      );
    }
    if (node.tag === 'ol') {
      return (
        <ol key={key} style={{ margin: '2pt 0 2pt 18pt', padding: 0 }}>
          {children}
        </ol>
      );
    }
    return (
      <li key={key} dir="auto" style={bidiStyle}>
        {children}
      </li>
    );
  });
}

function buildParagraphBlockStyle(
  cfg: ParagraphStyleConfig | undefined,
  defaults: {
    align?: ParagraphStyleConfig['align'];
    bold?: boolean;
    marginTop?: string;
    marginBottom?: string;
  },
  scale: number,
): React.CSSProperties {
  const align = cfg?.align ?? defaults.align ?? 'left';
  const isBold = cfg?.bold ?? defaults.bold ?? false;
  const boxStyle = cfg?.boxStyle ?? 'none';

  const base: React.CSSProperties = {
    ...bidiStyle,
    textAlign: align,
    fontFamily: cfg?.fontFamily === 'strong' ? 'var(--font-strong)' : 'var(--font-body)',
    fontSize: cfg?.fontSizePt ? `${(cfg.fontSizePt * scale).toFixed(2)}pt` : undefined,
    lineHeight: cfg?.lineHeight ?? 1.32,
    fontWeight: isBold ? 700 : undefined,
    fontStyle: cfg?.italic ? 'italic' : undefined,
    textDecoration: cfg?.underline ? 'underline' : undefined,
    paddingLeft: cfg?.indentLeftPt ? `${cfg.indentLeftPt}pt` : undefined,
    marginTop:
      typeof cfg?.marginTopPt === 'number'
        ? `${cfg.marginTopPt}pt`
        : defaults.marginTop ?? '0',
    marginBottom:
      typeof cfg?.marginBottomPt === 'number'
        ? `${cfg.marginBottomPt}pt`
        : defaults.marginBottom ?? 'var(--doc-para-gap)',
    whiteSpace: 'pre-wrap',
  };

  if (boxStyle === 'tint') {
    base.backgroundColor = 'rgba(189, 215, 238, 0.28)';
    base.padding = '5pt 8pt';
    base.borderRadius = '2pt';
  } else if (boxStyle === 'accent_left') {
    base.borderLeft = '3px solid var(--color-navy)';
    base.backgroundColor = 'rgba(23, 54, 93, 0.04)';
    base.padding = '4pt 8pt';
  } else if (boxStyle === 'bordered') {
    base.border = '1px solid var(--color-black)';
    base.padding = '5pt 8pt';
  }

  return base;
}

function renderRichText(input: string, keyPrefix = 'rt'): React.ReactNode {
  const nodes = parseRichTextNodes(input);
  const rendered = renderRichNodes(nodes, keyPrefix);
  // Prevent HTML/Chromium from collapsing a trailing line break inside a block element
  if (nodes.length > 0 && nodes[nodes.length - 1].type === 'br') {
    rendered.push(<React.Fragment key={`${keyPrefix}-zwsp`}>{'\u200B'}</React.Fragment>);
  }
  return rendered;
}

export const QuotationDocument: React.FC<QuotationDocumentProps> = ({ data }) => {
  const visibleFeatures = [...data.features]
    .filter((row) => row.isVisible)
    .sort((a, b) => a.order - b.order);

  const scale = data.layout.fontScale || 1;
  const revSuffix =
    data.revision > 0 ? ` (Rev. ${String(data.revision).padStart(2, '0')})` : '';

  interface RenderableSlotBlock {
    key: string;
    location: ParagraphLocation;
    order: number;
    element: React.ReactNode;
  }

  const slotBlocks: RenderableSlotBlock[] = [];
  const locs = data.paragraphs.locations ?? {};
  const ords = data.paragraphs.orders ?? {};
  const stylesCfg = data.paragraphs.styles ?? {};

  if (data.paragraphs.utilities && stylesCfg.utilities?.visible !== false) {
    slotBlocks.push({
      key: 'utilities',
      location: locs.utilities ?? 'after_table2',
      order: ords.utilities ?? 10,
      element: (
        <div
          dir="auto"
          style={buildParagraphBlockStyle(
            stylesCfg.utilities,
            { align: 'left', marginTop: '0', marginBottom: 'var(--doc-para-gap)' },
            scale,
          )}
        >
          {renderRichText(data.paragraphs.utilities, 'utilities')}
        </div>
      ),
    });
  }

  if (
    stylesCfg.amenities?.visible !== false &&
    (data.paragraphs.amenitiesTitle ||
      (data.paragraphs.amenitySubsections && data.paragraphs.amenitySubsections.length > 0))
  ) {
    slotBlocks.push({
      key: 'amenities',
      location: locs.amenities ?? 'after_table2',
      order: ords.amenities ?? 20,
      element: (
        <div
          style={buildParagraphBlockStyle(
            stylesCfg.amenities,
            { align: 'left', marginTop: '0', marginBottom: 'var(--doc-para-gap)' },
            scale,
          )}
        >
          {data.paragraphs.amenitiesTitle ? (
            <div style={{ fontWeight: 700, marginBottom: '4pt' }}>
              {renderRichText(data.paragraphs.amenitiesTitle, 'amenities-title')}
            </div>
          ) : null}

          {data.paragraphs.amenitySubsections && data.paragraphs.amenitySubsections.length > 0
            ? data.paragraphs.amenitySubsections.map((sub, i) => (
                <div key={`${sub.heading}-${i}`} style={{ marginBottom: '4pt' }}>
                  <div style={{ fontWeight: 700 }}>{renderRichText(sub.heading, `sub-h-${i}`)}</div>
                  <ul style={{ margin: '2pt 0 4pt 18pt', padding: 0 }}>
                    {sub.items.map((item, j) => (
                      <li key={j} dir="auto" style={bidiStyle}>
                        {renderRichText(item, `sub-i-${i}-${j}`)}
                      </li>
                    ))}
                  </ul>
                </div>
              ))
            : null}
        </div>
      ),
    });
  }

  if (data.paragraphs.availabilityLine && stylesCfg.availabilityLine?.visible !== false) {
    slotBlocks.push({
      key: 'availability',
      location: locs.availabilityLine ?? 'after_table2',
      order: ords.availabilityLine ?? 30,
      element: (
        <div
          dir="auto"
          style={buildParagraphBlockStyle(
            stylesCfg.availabilityLine,
            {
              align: 'center',
              bold: true,
              marginTop: 'var(--doc-para-gap)',
              marginBottom: 'var(--doc-para-gap)',
            },
            scale,
          )}
        >
          {renderRichText(data.paragraphs.availabilityLine, 'availability')}
        </div>
      ),
    });
  }

  if (data.paragraphs.closing && stylesCfg.closing?.visible !== false) {
    slotBlocks.push({
      key: 'closing',
      location: locs.closing ?? 'after_table2',
      order: ords.closing ?? 40,
      element: (
        <div
          dir="auto"
          style={buildParagraphBlockStyle(
            stylesCfg.closing,
            { align: 'left', marginTop: '0', marginBottom: 'var(--doc-para-gap)' },
            scale,
          )}
        >
          {renderRichText(data.paragraphs.closing, 'closing')}
        </div>
      ),
    });
  }

  if (data.paragraphs.customParagraphs && data.paragraphs.customParagraphs.length > 0) {
    data.paragraphs.customParagraphs.forEach((cp, idx) => {
      if (cp.style?.visible === false) return;
      if (!cp.content?.trim() && !cp.title?.trim()) return;
      const mergedStyle: ParagraphStyleConfig = {
        ...cp.style,
        align: cp.style?.align ?? cp.align ?? 'left',
      };
      slotBlocks.push({
        key: `custom-${cp.id || idx}`,
        location: cp.location ?? 'after_table2',
        order: typeof cp.order === 'number' ? cp.order : 50 + idx,
        element: (
          <div
            style={buildParagraphBlockStyle(
              mergedStyle,
              { align: 'left', marginTop: '0', marginBottom: 'var(--doc-para-gap)' },
              scale,
            )}
          >
            {cp.title ? (
              <div style={{ fontWeight: 700, marginBottom: cp.content ? '2pt' : 0 }}>
                {renderRichText(cp.title, `cp-title-${idx}`)}
              </div>
            ) : null}
            {cp.content ? (
              <div dir="auto" style={{ ...bidiStyle, margin: 0, whiteSpace: 'pre-wrap' }}>
                {renderRichText(cp.content, `cp-body-${idx}`)}
              </div>
            ) : null}
          </div>
        ),
      });
    });
  }

  const renderSlot = (slot: ParagraphLocation, extraStyle?: React.CSSProperties) => {
    const matching = slotBlocks
      .filter((b) => b.location === slot)
      .sort((a, b) => a.order - b.order);
    if (matching.length === 0) return null;
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          fontFamily: 'var(--font-body)',
          fontSize: `calc(var(--doc-paragraph-size) * ${scale})`,
          marginBottom: 'var(--doc-para-gap)',
          color: 'var(--color-black)',
          ...extraStyle,
        }}
      >
        {matching.map((b) => (
          <React.Fragment key={b.key}>{b.element}</React.Fragment>
        ))}
      </div>
    );
  };

  return (
    <div
      className={`pa-document-root pa-layout-${data.layout.layoutMode}`}
      style={{
        position: 'relative',
        width: '210mm',
        minHeight: '297mm',
        backgroundColor: 'var(--color-white)',
        color: 'var(--color-black)',
        fontFamily: 'var(--font-body)',
        fontSize: `calc(var(--doc-table-body-size) * ${scale})`,
        lineHeight: 1.32,
      }}
    >
      {data.assets.letterheadSrc ? (
        <img
          src={data.assets.letterheadSrc}
          alt="Phoenix Aura Letterhead"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'fill',
            zIndex: 0,
            pointerEvents: 'none',
          }}
        />
      ) : null}

      <div
        style={{
          position: 'relative',
          zIndex: 1,
          paddingTop: 'var(--doc-margin-top)',
          paddingBottom: 'var(--doc-margin-bottom)',
          paddingLeft: 'var(--doc-margin-x)',
          paddingRight: 'var(--doc-margin-x)',
        }}
      >
        {/* Table 1: Fixed 4-column Client & Proposal Header */}
        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            tableLayout: 'fixed',
            marginBottom: 'var(--doc-para-gap)',
          }}
        >
          <colgroup>
            <col style={{ width: '16.5%' }} />
            <col style={{ width: '45.0%' }} />
            <col style={{ width: '13.9%' }} />
            <col style={{ width: '24.6%' }} />
          </colgroup>
          <thead>
            <tr>
              <th
                colSpan={4}
                style={{
                  backgroundColor: 'var(--color-navy)',
                  color: 'var(--color-white)',
                  fontFamily: 'var(--font-strong)',
                  fontWeight: 700,
                  fontSize: `calc(var(--doc-title-size) * ${scale})`,
                  textAlign: 'center',
                  padding: 'var(--doc-cell-py) var(--doc-cell-px)',
                  border: borderStyle,
                }}
                dir="auto"
              >
                {data.titleBanner}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td
                rowSpan={2}
                style={{
                  backgroundColor: 'var(--color-label)',
                  color: 'var(--color-black)',
                  fontFamily: 'var(--font-strong)',
                  fontWeight: 700,
                  padding: 'var(--doc-cell-py) var(--doc-cell-px)',
                  border: borderStyle,
                  verticalAlign: 'top',
                }}
              >
                Client Name
              </td>
              <td
                rowSpan={2}
                dir="auto"
                style={{
                  ...bidiStyle,
                  backgroundColor: 'transparent',
                  color: 'var(--color-black)',
                  fontFamily: 'var(--font-strong)',
                  fontWeight: 700,
                  padding: 'var(--doc-cell-py) var(--doc-cell-px)',
                  border: borderStyle,
                  verticalAlign: 'top',
                }}
              >
                {data.client.name}
              </td>
              <td
                style={{
                  backgroundColor: 'var(--color-label)',
                  color: 'var(--color-black)',
                  fontFamily: 'var(--font-strong)',
                  fontWeight: 700,
                  padding: 'var(--doc-cell-py) var(--doc-cell-px)',
                  border: borderStyle,
                  verticalAlign: 'top',
                }}
              >
                Ref No
              </td>
              <td
                style={{
                  backgroundColor: 'transparent',
                  color: 'var(--color-black)',
                  fontFamily: 'var(--font-strong)',
                  fontWeight: 700,
                  padding: 'var(--doc-cell-py) var(--doc-cell-px)',
                  border: borderStyle,
                  verticalAlign: 'top',
                }}
              >
                {data.referenceNumber}
                {revSuffix}
              </td>
            </tr>
            <tr>
              <td
                style={{
                  backgroundColor: 'var(--color-label)',
                  color: 'var(--color-black)',
                  fontFamily: 'var(--font-strong)',
                  fontWeight: 700,
                  padding: 'var(--doc-cell-py) var(--doc-cell-px)',
                  border: borderStyle,
                  verticalAlign: 'top',
                }}
              >
                Date
              </td>
              <td
                style={{
                  backgroundColor: 'transparent',
                  color: 'var(--color-black)',
                  fontFamily: 'var(--font-strong)',
                  fontWeight: 700,
                  padding: 'var(--doc-cell-py) var(--doc-cell-px)',
                  border: borderStyle,
                  verticalAlign: 'top',
                }}
              >
                {data.dateFormatted}
              </td>
            </tr>
            <tr>
              <td
                style={{
                  backgroundColor: 'var(--color-label)',
                  color: 'var(--color-black)',
                  fontFamily: 'var(--font-strong)',
                  fontWeight: 700,
                  padding: 'var(--doc-cell-py) var(--doc-cell-px)',
                  border: borderStyle,
                  verticalAlign: 'top',
                }}
              >
                Property Location
              </td>
              <td
                dir="auto"
                style={{
                  ...bidiStyle,
                  backgroundColor: 'transparent',
                  color: 'var(--color-black)',
                  fontFamily: 'var(--font-strong)',
                  fontWeight: 700,
                  padding: 'var(--doc-cell-py) var(--doc-cell-px)',
                  border: borderStyle,
                  verticalAlign: 'top',
                }}
              >
                {data.property.location}
              </td>
              <td
                style={{
                  backgroundColor: 'var(--color-label)',
                  color: 'var(--color-black)',
                  fontFamily: 'var(--font-strong)',
                  fontWeight: 700,
                  padding: 'var(--doc-cell-py) var(--doc-cell-px)',
                  border: borderStyle,
                  verticalAlign: 'top',
                }}
              >
                Attention
              </td>
              <td
                dir="auto"
                style={{
                  ...bidiStyle,
                  backgroundColor: 'transparent',
                  color: 'var(--color-black)',
                  fontFamily: 'var(--font-strong)',
                  fontWeight: 700,
                  padding: 'var(--doc-cell-py) var(--doc-cell-px)',
                  border: borderStyle,
                  verticalAlign: 'top',
                }}
              >
                {data.client.attention}
              </td>
            </tr>
            <tr>
              <td
                style={{
                  backgroundColor: 'var(--color-label)',
                  color: 'var(--color-black)',
                  fontFamily: 'var(--font-strong)',
                  fontWeight: 700,
                  padding: 'var(--doc-cell-py) var(--doc-cell-px)',
                  border: borderStyle,
                }}
              >
                Subject
              </td>
              <td
                colSpan={3}
                dir="auto"
                style={{
                  ...bidiStyle,
                  backgroundColor: 'transparent',
                  color: 'var(--color-black)',
                  fontFamily: 'var(--font-strong)',
                  fontWeight: 700,
                  padding: 'var(--doc-cell-py) var(--doc-cell-px)',
                  border: borderStyle,
                }}
              >
                {data.subject}
              </td>
            </tr>
          </tbody>
        </table>

        {renderSlot('after_table1')}

        {data.table2Title ? (
          <div
            style={{
              fontFamily: 'var(--font-body)',
              fontWeight: 700,
              fontSize: `calc(var(--doc-table-heading-size) * ${scale})`,
              marginBottom: '4pt',
              color: 'var(--color-black)',
            }}
          >
            {data.table2Title}
          </div>
        ) : null}

        {/* Table 2: Fully Dynamic Property & Commercial Details */}
        <table
          style={{
            width: '100%',
            borderCollapse: 'collapse',
            tableLayout: 'fixed',
            marginBottom: 'var(--doc-para-gap)',
          }}
        >
          <colgroup>
            <col style={{ width: 'var(--doc-col-label-width)' }} />
            <col style={{ width: 'var(--doc-col-value-width)' }} />
          </colgroup>
          <thead>
            <tr>
              <th
                style={{
                  backgroundColor: 'var(--color-navy)',
                  color: 'var(--color-white)',
                  fontFamily: 'var(--font-strong)',
                  fontWeight: 700,
                  fontSize: `calc(var(--doc-table-heading-size) * ${scale})`,
                  textAlign: 'left',
                  padding: 'var(--doc-cell-py) var(--doc-cell-px)',
                  border: borderStyle,
                }}
              >
                {data.table2Headers[0]}
              </th>
              <th
                style={{
                  backgroundColor: 'var(--color-navy)',
                  color: 'var(--color-white)',
                  fontFamily: 'var(--font-strong)',
                  fontWeight: 700,
                  fontSize: `calc(var(--doc-table-heading-size) * ${scale})`,
                  textAlign: 'left',
                  padding: 'var(--doc-cell-py) var(--doc-cell-px)',
                  border: borderStyle,
                }}
              >
                {data.table2Headers[1]}
              </th>
            </tr>
          </thead>
          <tbody>
            {visibleFeatures.map((row, idx) => (
              <tr key={row.id ?? `${row.label}-${idx}`}>
                <td
                  dir="auto"
                  style={{
                    ...bidiStyle,
                    backgroundColor: 'var(--color-label)',
                    color: 'var(--color-black)',
                    fontFamily: 'var(--font-body)',
                    fontWeight: 700,
                    padding: 'var(--doc-cell-py) var(--doc-cell-px)',
                    border: borderStyle,
                    verticalAlign: 'top',
                    overflowWrap: 'break-word',
                  }}
                >
                  {row.label}
                </td>
                <td
                  dir="auto"
                  style={{
                    ...bidiStyle,
                    backgroundColor: 'transparent',
                    color: 'var(--color-black)',
                    fontFamily: 'var(--font-body)',
                    fontWeight: 400,
                    padding: 'var(--doc-cell-py) var(--doc-cell-px)',
                    border: borderStyle,
                    verticalAlign: 'top',
                    whiteSpace: 'pre-wrap',
                    overflowWrap: 'break-word',
                  }}
                >
                  {row.value}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {renderSlot('after_table2')}
        {renderSlot('before_signature')}

        {/* Sign-off & Inline Company Seal */}
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '24pt',
            marginTop: 'var(--doc-sig-gap)',
            fontFamily: 'var(--font-body)',
            fontSize: `calc(var(--doc-signature-size) * ${scale})`,
            color: 'var(--color-black)',
          }}
        >
          <div>
            <div>Best regards,</div>
            {data.senders.map((sender, idx) => (
              <div key={`${sender.name}-${idx}`} style={{ marginTop: idx === 0 ? '2pt' : '4pt' }}>
                <div style={{ fontWeight: 700 }}>{sender.name}</div>
                <div>Mobile: {sender.mobile}</div>
              </div>
            ))}
            <div style={{ fontWeight: 700, marginTop: '4pt' }}>
              {data.closingCompanyName ?? 'Phoenix Aura Properties LLC'}
            </div>
          </div>

          {data.assets.sealSrc ? (
            <img
              src={data.assets.sealSrc}
              alt="Phoenix Aura Company Seal"
              style={{
                width: '34mm',
                aspectRatio: String(data.assets.sealAspectRatio ?? 1.4492),
                height: 'auto',
                objectFit: 'contain',
                mixBlendMode: 'multiply',
                flexShrink: 0,
              }}
            />
          ) : null}
        </div>

        {renderSlot('after_signature', { marginTop: 'var(--doc-para-gap)', marginBottom: 0 })}
      </div>
    </div>
  );
};
