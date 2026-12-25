import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

/**
 * Export a multi-page contract container to an A4 portrait PDF.
 * Each `.contract-a4-page` element inside `element` is rasterized at scale 2
 * and placed onto its own A4 page so Thai typography (Sarabun) and signatures
 * render accurately without font corruption.
 */
export async function exportContractToPdf(element: HTMLElement, fileName: string): Promise<void> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await (document as Document & { fonts: FontFaceSet }).fonts.ready;
    } catch {
      // Proceed even if document.fonts is unavailable or rejects.
    }
  }

  const pageNodes = Array.from(element.querySelectorAll<HTMLElement>('.contract-a4-page'));
  const targets = pageNodes.length > 0 ? pageNodes : [element];

  const pdf = new jsPDF('p', 'mm', 'a4');
  const pageWidthMm = 210;
  const pageHeightMm = 297;

  for (let i = 0; i < targets.length; i += 1) {
    const target = targets[i];
    const canvas = await html2canvas(target, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false,
      windowWidth: Math.max(target.scrollWidth, 794),
    });

    const imgData = canvas.toDataURL('image/png');
    if (i > 0) {
      pdf.addPage('a4', 'p');
    }

    const imgAspect = canvas.height / canvas.width;
    let renderWidth = pageWidthMm;
    let renderHeight = renderWidth * imgAspect;

    if (renderHeight > pageHeightMm) {
      renderHeight = pageHeightMm;
      renderWidth = renderHeight / imgAspect;
    }

    const offsetX = (pageWidthMm - renderWidth) / 2;
    pdf.addImage(imgData, 'PNG', offsetX, 0, renderWidth, renderHeight, undefined, 'FAST');
  }

  const safeName = fileName.toLowerCase().endsWith('.pdf') ? fileName : `${fileName}.pdf`;
  pdf.save(safeName);
}
