import React, { useEffect, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Icon } from '../../components/Icon';
import { LinkPropertiesPopover } from '../../components/LinkPropertiesPopover';
import { detectTextLinksOnPage } from '../../engine/linkDetector';
import { mupdfClient } from '../../engine/mupdfClient';
import { extractPageTextAndBarriers } from '../../engine/pdfjsClient';
import { groupTextItemsIntoBlocks } from '../../engine/textGrouper';
import { useAppStore } from '../../store/useAppStore';
import type { PdfLinkInfo } from '../../types/papelle';

interface PageLinksOverlayProps {
  doc: PDFDocumentProxy;
  pageIndex: number;
  widthPt: number;
  heightPt: number;
  scale: number;
  totalPages: number;
  inView: boolean;
}

export const PageLinksOverlay: React.FC<PageLinksOverlayProps> = ({
  doc,
  pageIndex,
  widthPt,
  heightPt,
  scale,
  totalPages,
  inView,
}) => {
  const pdfBytes = useAppStore((s) => s.pdfBytes);
  const activeTool = useAppStore((s) => s.activeTool);
  const subTool = useAppStore((s) => s.annotateSubTool);
  const customFonts = useAppStore((s) => s.customFonts);
  const pendingLinkRect = useAppStore((s) =>
    s.pendingLinkRect?.pageIndex === pageIndex ? s.pendingLinkRect : null
  );
  const clearPendingLinkRect = useAppStore((s) => s.clearPendingLinkRect);
  const applyDocumentEdit = useAppStore((s) => s.applyDocumentEdit);
  const showToast = useAppStore((s) => s.showToast);

  const [links, setLinks] = useState<PdfLinkInfo[]>([]);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [activeLink, setActiveLink] = useState<PdfLinkInfo | null>(null);
  const [dismissedKeys, setDismissedKeys] = useState<Set<string>>(() => new Set());

  const showLinks = activeTool === 'edit-text' || (activeTool === 'annotate' && subTool === 'link');

  useEffect(() => {
    if (!inView || !showLinks || !pdfBytes) return;
    let cancelled = false;

    void Promise.all([
      mupdfClient.getPageLinks(pdfBytes, pageIndex).catch(() => []),
      extractPageTextAndBarriers(doc, pageIndex).catch(() => ({ items: [], barriers: [] })),
    ]).then(([embRaw, { items, barriers }]) => {
      if (cancelled) return;
      const embedded: PdfLinkInfo[] = embRaw.map((l) => ({
        id: `emb-link-p${pageIndex}-${l.index}`,
        pageIndex,
        rect: l.rect,
        uri: l.uri,
        source: 'embedded',
        linkIndex: l.index,
      }));
      const blocks = groupTextItemsIntoBlocks(
        items,
        pageIndex,
        widthPt,
        heightPt,
        customFonts,
        'line',
        barriers
      );
      const combined = detectTextLinksOnPage(blocks, pageIndex, embedded);
      setLinks(combined);
    });

    return () => {
      cancelled = true;
    };
  }, [doc, pdfBytes, pageIndex, widthPt, heightPt, customFonts, inView, showLinks]);

  useEffect(() => {
    if (!pendingLinkRect) return;
    const newInfo: PdfLinkInfo = {
      id: `new-link-p${pageIndex}-${Date.now()}`,
      pageIndex,
      rect: pendingLinkRect.rect,
      uri: 'https://',
      source: 'detected',
    };
    setActiveLink(newInfo);
    clearPendingLinkRect();
  }, [pendingLinkRect, pageIndex, clearPendingLinkRect]);

  useEffect(() => {
    if (!activeLink) return;
    const onDocDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[role="dialog"][aria-label="Link properties"]')) return;
      if (target.closest('[data-pdf-link-box="true"], [data-pdf-link-badge="true"]')) return;
      setActiveLink(null);
    };
    document.addEventListener('pointerdown', onDocDown);
    return () => document.removeEventListener('pointerdown', onDocDown);
  }, [activeLink]);

  if (!showLinks) return null;

  const visibleLinks = links.filter(
    (lnk) =>
      lnk.source === 'embedded' ||
      !dismissedKeys.has(`${lnk.uri}|${Math.round(lnk.rect[0])}|${Math.round(lnk.rect[1])}`)
  );

  if (visibleLinks.length === 0 && !activeLink) return null;

  const handleSaveLink = async (link: PdfLinkInfo, nextUri: string) => {
    if (!pdfBytes) return;
    const nextBytes =
      link.source === 'embedded' && typeof link.linkIndex === 'number'
        ? await mupdfClient.updatePageLink(pdfBytes, pageIndex, link.linkIndex, link.rect, nextUri)
        : await mupdfClient.createAnnotation({
            bytes: pdfBytes,
            pageIndex,
            annotType: 'Link',
            rect: link.rect,
            color: [0, 0.48, 1],
            uri: nextUri,
          });
    await applyDocumentEdit(link.source === 'embedded' ? 'Update link' : 'Add link', nextBytes);
    showToast(link.source === 'embedded' ? 'Link updated' : 'Link added');
    setActiveLink(null);
  };

  const handleDeleteLink = async (link: PdfLinkInfo) => {
    if (link.source === 'embedded' && typeof link.linkIndex === 'number' && pdfBytes) {
      const nextBytes = await mupdfClient.deletePageLink(pdfBytes, pageIndex, link.linkIndex);
      await applyDocumentEdit('Delete link', nextBytes);
      showToast('Link deleted');
    } else {
      const key = `${link.uri}|${Math.round(link.rect[0])}|${Math.round(link.rect[1])}`;
      setDismissedKeys((prev) => new Set(prev).add(key));
      showToast('Link dismissed');
    }
    setActiveLink(null);
  };

  const popoverLink = activeLink;
  let popoverLeftPx = 0;
  let popoverTopPx = 0;
  if (popoverLink) {
    const [lx0, ly0, , ly1] = popoverLink.rect;
    const pageWpx = widthPt * scale;
    const pageHpx = heightPt * scale;
    popoverLeftPx = Math.max(8, Math.min(pageWpx - 294, lx0 * scale));
    const belowTop = ly1 * scale + 10;
    const aboveTop = ly0 * scale - 290;
    popoverTopPx = belowTop + 280 > pageHpx && aboveTop > 8 ? aboveTop : belowTop;
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-30">
      {visibleLinks.map((lnk) => {
        const [x0, y0, x1, y1] = lnk.rect;
        const leftPx = x0 * scale;
        const topPx = y0 * scale;
        const wPx = Math.max(12, (x1 - x0) * scale);
        const hPx = Math.max(12, (y1 - y0) * scale);
        const isSelected = activeLink?.id === lnk.id;
        const isHovered = hoveredId === lnk.id;
        const badgeLeft = Math.max(-22, -20);

        return (
          <div
            key={lnk.id}
            style={{
              position: 'absolute',
              left: leftPx,
              top: topPx,
              width: wPx,
              height: hPx,
              pointerEvents: 'none',
            }}
          >
            {/* Dashed selection / hover box */}
            <div
              data-pdf-link-box="true"
              onMouseEnter={() => setHoveredId(lnk.id)}
              onMouseLeave={() => setHoveredId((prev) => (prev === lnk.id ? null : prev))}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                setActiveLink(lnk);
              }}
              title={lnk.uri}
              className="pointer-events-auto h-full w-full cursor-pointer transition-colors"
              style={{
                border: isSelected
                  ? '1.5px dashed #1D8FE1'
                  : isHovered
                    ? '1px dashed rgba(29, 143, 225, 0.85)'
                    : '1px dashed transparent',
                backgroundColor: isSelected
                  ? 'rgba(29, 143, 225, 0.09)'
                  : isHovered
                    ? 'rgba(29, 143, 225, 0.05)'
                    : 'transparent',
              }}
            >
              {isSelected && (
                <>
                  <span className="absolute -top-1 -left-1 h-2 w-2 bg-white border border-[#1D8FE1]" />
                  <span className="absolute -top-1 -right-1 h-2 w-2 bg-white border border-[#1D8FE1]" />
                  <span className="absolute -bottom-1 -left-1 h-2 w-2 bg-white border border-[#1D8FE1]" />
                  <span className="absolute -bottom-1 -right-1 h-2 w-2 bg-white border border-[#1D8FE1]" />
                </>
              )}
            </div>

            {/* Link badge icon matching reference design */}
            <button
              type="button"
              data-pdf-link-badge="true"
              aria-label={`Link properties for ${lnk.uri}`}
              title={`Edit link: ${lnk.uri}`}
              onMouseEnter={() => setHoveredId(lnk.id)}
              onMouseLeave={() => setHoveredId((prev) => (prev === lnk.id ? null : prev))}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                setActiveLink(lnk);
              }}
              className="pointer-events-auto absolute flex h-[18px] w-[18px] items-center justify-center rounded bg-white/95 shadow-xs transition-transform hover:scale-110 cursor-pointer"
              style={{
                left: badgeLeft,
                top: Math.max(-2, (hPx - 18) / 2),
                color: '#1D8FE1',
                border: isSelected ? '1px solid #1D8FE1' : '1px solid rgba(29, 143, 225, 0.35)',
              }}
            >
              <Icon name="link" size={11} />
            </button>
          </div>
        );
      })}

      {popoverLink && (
        <LinkPropertiesPopover
          initialUri={popoverLink.uri}
          totalPages={totalPages}
          leftPx={popoverLeftPx}
          topPx={popoverTopPx}
          canDelete={
            popoverLink.source === 'embedded' ||
            visibleLinks.some((v) => v.id === popoverLink.id)
          }
          onSave={(nextUri) => handleSaveLink(popoverLink, nextUri)}
          onDelete={() => handleDeleteLink(popoverLink)}
          onClose={() => setActiveLink(null)}
        />
      )}
    </div>
  );
};
