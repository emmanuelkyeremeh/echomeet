import { jsPDF } from 'jspdf';

const sanitizeFilename = (value) => {
  if (!value) return 'echomeet-summary';
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'echomeet-summary';
};

const normalizeList = (value) => {
  if (!value) return [];
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (!item) return null;
        if (typeof item === 'string') return item.trim();
        if (typeof item === 'object') {
          return item.text || item.item || item.description || JSON.stringify(item);
        }
        return String(item).trim();
      })
      .filter(Boolean);
  }
  if (typeof value === 'string') {
    return value
      .split(/[\n;]+/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
};

// Convert HSL to RGB for jsPDF
const hslToRgb = (h, s, l) => {
  h /= 360;
  s /= 100;
  l /= 100;
  let r, g, b;
  if (s === 0) {
    r = g = b = l;
  } else {
    const hue2rgb = (p, q, t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1/6) return p + (q - p) * 6 * t;
      if (t < 1/2) return q;
      if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1/3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1/3);
  }
  return {
    r: Math.round(r * 255),
    g: Math.round(g * 255),
    b: Math.round(b * 255),
  };
};

const themePalettes = {
  light: {
    // Based on CSS variables from index.css
    background: hslToRgb(0, 0, 100), // --background: 0 0% 100%
    card: hslToRgb(0, 0, 100), // --card: 0 0% 100%
    text: hslToRgb(240, 10, 3.9), // --foreground: 240 10% 3.9%
    muted: hslToRgb(240, 3.8, 46.1), // --muted-foreground: 240 3.8% 46.1%
    accent: hslToRgb(262.1, 83.3, 57.8), // --primary: 262.1 83.3% 57.8%
    border: hslToRgb(240, 5.9, 90), // --border: 240 5.9% 90%
    watermark: hslToRgb(240, 3.8, 46.1), // muted-foreground
  },
  dark: {
    // Based on CSS variables from index.css
    background: hslToRgb(224, 71, 4), // --background: 224 71% 4%
    card: hslToRgb(224, 71, 4), // --card: 224 71% 4%
    text: hslToRgb(213, 31, 91), // --foreground: 213 31% 91%
    muted: hslToRgb(215, 20.2, 65.1), // --muted-foreground: 215 20.2% 65.1%
    accent: hslToRgb(263.4, 70, 50.4), // --primary: 263.4 70% 50.4%
    border: hslToRgb(216, 34, 17), // --border: 216 34% 17%
    watermark: hslToRgb(215, 20.2, 65.1), // muted-foreground
  },
};

const hexToRgb = (hex) => {
  const normalized = hex.replace('#', '');
  const bigint = parseInt(normalized, 16);
  return {
    r: (bigint >> 16) & 255,
    g: (bigint >> 8) & 255,
    b: bigint & 255,
  };
};

const applyPageTheme = (doc, palette) => {
  const { width, height } = doc.internal.pageSize;
  const bg = palette.background;
  doc.setFillColor(bg.r, bg.g, bg.b);
  doc.rect(0, 0, width, height, 'F');
  doc.setTextColor(palette.text.r, palette.text.g, palette.text.b);
};

const createFooter = (doc, palette, margin) => {
  const { width, height } = doc.internal.pageSize;
  const muted = palette.watermark;
  doc.setFont('Helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(muted.r, muted.g, muted.b);
  doc.text(
    'Generated with EchoMeet – your local AI meeting companion',
    width / 2,
    height - margin / 2,
    { align: 'center' }
  );
  doc.setFont('Helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(palette.text.r, palette.text.g, palette.text.b);
};

export const exportMeetingSummaryPDF = (meeting, { theme = 'light' } = {}) => {
  if (!meeting) throw new Error('Meeting details are required to export a PDF.');

  const palette = themePalettes[theme] ?? themePalettes.light;
  const doc = new jsPDF({
    unit: 'pt',
    format: 'letter',
  });

  const margin = 54; // Increased for better proportions
  const lineHeight = 20; // Increased for better readability
  const contentWidth = doc.internal.pageSize.getWidth() - margin * 2;
  let cursorY = margin;

  applyPageTheme(doc, palette);

  const ensureSpace = (lines = 1) => {
    if (cursorY + lineHeight * lines > doc.internal.pageSize.getHeight() - margin * 1.5) {
      createFooter(doc, palette, margin);
      doc.addPage();
      applyPageTheme(doc, palette);
      cursorY = margin;
    }
  };

  const addHeading = (text, size = 18, spacing = 16, isMainHeading = false) => {
    ensureSpace(2);
    doc.setFont('Helvetica', 'bold');
    doc.setFontSize(size);
    const accent = palette.accent;
    doc.setTextColor(accent.r, accent.g, accent.b);
    doc.text(text, margin, cursorY);
    cursorY += spacing;
    if (!isMainHeading) {
      doc.setFont('Helvetica', 'normal');
      doc.setFontSize(11);
      doc.setTextColor(palette.text.r, palette.text.g, palette.text.b);
    }
  };

  const addParagraph = (text, muted = false, fontSize = 11) => {
    if (!text) return;
    doc.setFontSize(fontSize);
    const lines = doc.splitTextToSize(text, contentWidth);
    const color = muted ? palette.muted : palette.text;
    doc.setTextColor(color.r, color.g, color.b);
    lines.forEach((line) => {
      ensureSpace();
      doc.text(line, margin, cursorY);
      cursorY += lineHeight;
    });
    cursorY += 8; // Increased spacing between paragraphs
    doc.setTextColor(palette.text.r, palette.text.g, palette.text.b);
  };

  const addList = (items, fontSize = 10.5) => {
    if (!items?.length) {
      addParagraph('No data available.', true, fontSize);
      return;
    }
    doc.setFontSize(fontSize);
    const textColor = palette.text;
    doc.setTextColor(textColor.r, textColor.g, textColor.b);
    items.forEach((item) => {
      ensureSpace();
      // Use bullet with proper indentation
      doc.text('•', margin + 8, cursorY);
      const itemLines = doc.splitTextToSize(item, contentWidth - 24);
      itemLines.forEach((line, idx) => {
        if (idx > 0) ensureSpace();
        doc.text(line, margin + 20, cursorY);
        if (idx < itemLines.length - 1) cursorY += lineHeight;
      });
      cursorY += lineHeight;
    });
    cursorY += 8;
  };

  const addSection = (title, bodyFn) => {
    const divider = palette.border;
    addHeading(title, 16, 18);
    doc.setDrawColor(divider.r, divider.g, divider.b);
    doc.setLineWidth(0.5);
    doc.line(margin, cursorY - 10, margin + contentWidth, cursorY - 10);
    cursorY += 8;
    bodyFn();
    cursorY += 12; // Extra spacing after sections
  };

  // Hero Header
  doc.setFont('Helvetica', 'bold');
  doc.setFontSize(28); // Larger, more prominent title
  const accent = palette.accent;
  doc.setTextColor(accent.r, accent.g, accent.b);
  doc.text(meeting.title || 'EchoMeet Summary', margin, cursorY);
  cursorY += 32;

  // Metadata with better styling
  doc.setFont('Helvetica', 'normal');
  doc.setFontSize(10);
  const mutedColor = palette.muted;
  doc.setTextColor(mutedColor.r, mutedColor.g, mutedColor.b);
  const recordedAt = meeting.created_at ? new Date(meeting.created_at).toLocaleString() : 'Date unknown';
  const duration = meeting.duration ? `${meeting.duration} minutes` : 'Duration unknown';
  doc.text(`Recorded on ${recordedAt} • ${duration}`, margin, cursorY);
  cursorY += 16;
  doc.text(`Export generated ${new Date().toLocaleString()}`, margin, cursorY);
  cursorY += 24; // Extra space before first section

  addSection('Meeting Overview', () => {
    addParagraph(meeting.summary || 'Summary not available.', false, 11);
  });

  const speakerEntries = Array.isArray(meeting.metadata?.speakers)
    ? meeting.metadata.speakers
    : [];
  if (speakerEntries.length) {
    addSection('Participants & Contributions', () => {
      speakerEntries.forEach((speaker, idx) => {
        // Speaker name with role
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(12);
        const accent = palette.accent;
        doc.setTextColor(accent.r, accent.g, accent.b);
        const nameLine = `${speaker.name || `Speaker ${idx + 1}`}${speaker.role ? ` • ${speaker.role}` : ''}`;
        ensureSpace();
        doc.text(nameLine, margin, cursorY);
        cursorY += 18;
        
        // Speaker summary
        addParagraph(speaker.summary || 'No summary provided.', true, 10.5);
        
        // Speaker action items
        const speakerItems = normalizeList(speaker.actionItems);
        if (speakerItems.length) {
          doc.setFont('Helvetica', 'bold');
          doc.setFontSize(10);
          doc.setTextColor(palette.text.r, palette.text.g, palette.text.b);
          ensureSpace();
          doc.text('Action Items:', margin + 8, cursorY);
          cursorY += 16;
          addList(speakerItems, 10);
        }
        cursorY += 16; // Extra spacing between speakers
      });
    });
  }

  addSection('General Action Items', () => {
    const actionItems = normalizeList(meeting.action_items);
    addList(actionItems);
  });

  addSection('Decisions', () => {
    const decisions = normalizeList(meeting.decisions);
    addList(decisions);
  });

  if (Array.isArray(meeting.metadata?.timeline) && meeting.metadata.timeline.length) {
    addSection('Highlights Timeline', () => {
      meeting.metadata.timeline.forEach((entry) => {
        const title = entry.label || entry.summary || 'Highlight';
        const time = entry.startTime || entry.start_time || entry.time || null;
        addParagraph(time ? `${title} — ${time}` : title);
        addParagraph(entry.summary || '', true);
        if (entry.speakers?.length) {
          addParagraph(`Speakers: ${entry.speakers.join(', ')}`, true);
        }
        if (entry.actionItems?.length) {
          addParagraph('Action items:');
          addList(entry.actionItems);
        }
        if (entry.decisions?.length) {
          addParagraph('Decisions:');
          addList(entry.decisions);
        }
      });
    });
  }

  if (Array.isArray(meeting.metadata?.keyQuestions) && meeting.metadata.keyQuestions.length) {
    addSection('Key Questions & Answers', () => {
      meeting.metadata.keyQuestions.forEach((item) => {
        const label = item.time ? `${item.time} — ${item.question}` : item.question;
        addParagraph(label);
        addParagraph(item.answer || 'No answer recorded.', true);
      });
    });
  }

  if (Array.isArray(meeting.metadata?.structuredTranscript) && meeting.metadata.structuredTranscript.length) {
    addSection('Structured Transcript Excerpts', () => {
      meeting.metadata.structuredTranscript.forEach((snippet) => {
        const speaker = snippet.speaker || 'Speaker';
        const time = snippet.startTime ? ` (${snippet.startTime})` : '';
        addParagraph(`${speaker}${time}`);
        addParagraph(snippet.text || '', true);
      });
    });
  }

  if (Array.isArray(meeting.metadata?.participation) && meeting.metadata.participation.length) {
    addSection('Participation Breakdown', () => {
      meeting.metadata.participation.forEach((person) => {
        addParagraph(`${person.name ?? 'Speaker'} — ${person.percent ?? 0}%`);
        if (person.insight) {
          addParagraph(person.insight, true);
        }
      });
    });
  }

  createFooter(doc, palette, margin);

  const filename = `${sanitizeFilename(meeting.title || 'echomeet-summary')}.pdf`;
  doc.save(filename);
};

