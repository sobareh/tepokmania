import { dateLabel, money } from "@/lib/format";

export const ARREARS_IMAGE_SCALE = 3;
const width = 650;
const maxHeight = 1200;
const header = 146;
const footer = 76;
const lineHeight = 21;

export type ArrearsEntry = { name: string; amount: string };
type Row = { lines: string[]; amount: string; height: number };
type Layout = { pages: Row[][]; moneyWidth: number };

export function wrapName(name: string, available: number, measure: (line: string) => number) {
  const graphemes = new Intl.Segmenter("id", { granularity: "grapheme" });
  const lines: string[] = [];
  let line = "";
  for (const word of name.split(/\s+/u)) {
    if (!word) continue;
    const next = line ? `${line} ${word}` : word;
    if (measure(next) <= available) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const { segment } of graphemes.segment(word)) {
      if (line && measure(line + segment) > available) {
        lines.push(line);
        line = "";
      }
      line += segment;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function arrearsLayout(entries: ArrearsEntry[], measure: (line: string) => number): Layout {
  const moneyWidth = entries.reduce((largest, entry) => Math.max(largest, measure(money(entry.amount))), 126);
  const available = Math.max(140, width - 100 - moneyWidth);
  const pages: Row[][] = [];
  let page: Row[] = [];
  let y = header;
  for (const entry of entries) {
    const lines = wrapName(entry.name, available, measure);
    const height = Math.max(39, lines.length * lineHeight + 16);
    if (page.length && y + height + footer > maxHeight) {
      pages.push(page);
      y = header;
      page = [];
    }
    page.push({ lines, amount: entry.amount, height });
    y += height;
  }
  if (page.length) pages.push(page);
  return { pages, moneyWidth };
}

function canvasBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("PNG encoding failed.")), "image/png");
  });
}

export async function renderArrears(entries: ArrearsEntry[], date: string, total: string) {
  await document.fonts.ready;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable.");
  const font = '"Inter Variable", Arial, sans-serif';
  ctx.font = `bold 16px ${font}`;
  const { pages } = arrearsLayout(entries, (line) => ctx.measureText(line).width);
  const files: { name: string; blob: Blob }[] = [];
  for (const [index, page] of pages.entries()) {
    const height = header + page.reduce((total, row) => total + row.height, 0) + footer;
    canvas.width = width * ARREARS_IMAGE_SCALE;
    canvas.height = height * ARREARS_IMAGE_SCALE;
    ctx.scale(ARREARS_IMAGE_SCALE, ARREARS_IMAGE_SCALE);
    ctx.fillStyle = "#F6F8F5";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#15382D";
    ctx.fillRect(0, 0, width, 112);
    ctx.fillStyle = "#C5F451";
    ctx.font = `bold 14px ${font}`;
    ctx.fillText("TEPOKMANIA. BADMINTON CLUB", 28, 32);
    ctx.fillStyle = "#FFFFFF";
    ctx.font = `bold 29px ${font}`;
    ctx.fillText("Rekap tunggakan", 28, 67);
    ctx.font = `14px ${font}`;
    ctx.fillText(`${dateLabel(date)} · Halaman ${index + 1}/${pages.length}`, 28, 93);

    ctx.fillStyle = "#15382D";
    ctx.font = `bold 14px ${font}`;
    ctx.fillText("Nama pemain", 32, 135);
    ctx.textAlign = "right";
    ctx.fillText("Tunggakan", width - 32, 135);
    ctx.textBaseline = "top";
    let y = header;
    for (const [rowIndex, row] of page.entries()) {
      ctx.fillStyle = rowIndex % 2 ? "#E9EFE5" : "#FFFFFF";
      ctx.fillRect(20, y, width - 40, row.height);
      ctx.textAlign = "left";
      ctx.fillStyle = "#171F1B";
      ctx.font = `16px ${font}`;
      row.lines.forEach((line, lineIndex) => ctx.fillText(line, 32, y + 10 + lineIndex * lineHeight));
      ctx.textAlign = "right";
      ctx.fillStyle = "#B42318";
      ctx.font = `bold 16px ${font}`;
      ctx.fillText(money(row.amount), width - 32, y + 10);
      y += row.height;
    }
    ctx.fillStyle = "#15382D";
    ctx.fillRect(20, y + 13, width - 40, 48);
    ctx.font = `bold 16px ${font}`;
    ctx.textAlign = "left";
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText("Total seluruh tunggakan", 32, y + 30);
    ctx.textAlign = "right";
    ctx.fillStyle = "#C5F451";
    ctx.fillText(money(total), width - 32, y + 30);
    const suffix = pages.length > 1 ? `-${String(index + 1).padStart(3, "0")}` : "";
    files.push({ name: `tunggakan-tepokmania-${date}${suffix}.png`, blob: await canvasBlob(canvas) });
  }
  return files;
}
