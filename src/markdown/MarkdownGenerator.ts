import type { IMarkdownGenerator } from '../interfaces';
import type { Discussion, Comment, AIReport } from '../types';

export class MarkdownGenerator implements IMarkdownGenerator {
  generate(discussion: Discussion): string {
    const lines: string[] = [];

    lines.push(`# ${this.escape(discussion.title)}`);
    lines.push('');
    lines.push('---');
    lines.push('');

    this.addMetadata(lines, discussion);
    this.addOriginalPost(lines, discussion);
    this.addDiscussion(lines, discussion.comments);
    this.addStatistics(lines, discussion);

    return lines.join('\n');
  }

  generateReport(report: AIReport): string {
    const lines: string[] = [];

    lines.push('# AI Analysis Report');
    lines.push('');
    lines.push('---');
    lines.push('');

    this.addSection(lines, 'Executive Summary', report.executiveSummary);
    this.addSection(lines, 'Main Topic', report.mainTopic);
    this.addListSection(lines, 'Key Insights', report.keyInsights);
    this.addListSection(lines, 'Technical Details', report.technicalDetails);
    this.addListSection(lines, 'Consensus', report.consensus);
    this.addListSection(lines, 'Disagreements', report.disagreements);
    this.addListSection(lines, 'Actionable Advice', report.actionableAdvice);
    this.addListSection(lines, 'Frequently Mentioned Topics', report.frequentlyMentionedTopics);
    this.addListSection(lines, 'Best Comments', report.bestComments);
    this.addQuoteSection(lines, 'Important Quotes', report.importantQuotes);
    this.addListSection(lines, 'Risks', report.risks);
    this.addListSection(lines, 'Opportunities', report.opportunities);

    lines.push('## Sentiment Analysis');
    lines.push('');
    lines.push(`- Positive: ${report.sentimentAnalysis.positive}%`);
    lines.push(`- Neutral: ${report.sentimentAnalysis.neutral}%`);
    lines.push(`- Negative: ${report.sentimentAnalysis.negative}%`);
    lines.push('');

    this.addListSection(lines, 'Suggested Follow-up Questions', report.followUpQuestions);
    this.addSection(lines, 'Final Conclusion', report.finalConclusion);

    return lines.join('\n');
  }

  private addMetadata(lines: string[], d: Discussion): void {
    lines.push('## Metadata');
    lines.push('');
    lines.push('| Property | Value |');
    lines.push('| --- | --- |');
    lines.push(`| Website | ${d.website} |`);
    lines.push(`| Author | ${this.escape(d.author?.name || 'unknown')} |`);
    if (d.subreddit) lines.push(`| Subreddit | ${d.subreddit} |`);
    lines.push(`| Comments | ${d.totalComments} |`);
    lines.push(`| Extraction Time | ${d.extractionTime} |`);
    lines.push('');
    lines.push('---');
    lines.push('');
  }

  private addOriginalPost(lines: string[], d: Discussion): void {
    lines.push('## Original Post');
    lines.push('');
    const md = d.content ? this.htmlToText(d.content) : '*No content*';
    lines.push(md);
    lines.push('');
    lines.push('---');
    lines.push('');
  }

  private addDiscussion(lines: string[], comments: Comment[], depth = 0): void {
    if (depth === 0) {
      lines.push('## Discussion');
      lines.push('');
    }

    for (const comment of comments) {
      const indent = '  '.repeat(comment.depth);
      const author = comment.author?.name ? `**${this.escape(comment.author.name)}**` : '*unknown*';
      lines.push(`${indent}### ${author}`);
      lines.push('');

      if (comment.content) {
        const cleanContent = this.htmlToText(comment.content);
        const indented = cleanContent.split('\n').map(l => `${indent}  ${l}`).join('\n');
        lines.push(indented);
        lines.push('');
      }

      if (comment.children && comment.children.length > 0) {
        this.addDiscussion(lines, comment.children, depth + 1);
      }
    }
  }

  private addStatistics(lines: string[], d: Discussion): void {
    lines.push('---');
    lines.push('');
    lines.push('## Statistics');
    lines.push('');
    lines.push('| Metric | Value |');
    lines.push('| --- | --- |');
    lines.push(`| Total Comments | ${d.totalComments} |`);
    lines.push(`| Unique Authors | ${d.uniqueAuthors} |`);
    lines.push(`| Average Depth | ${d.averageDepth.toFixed(2)} |`);
    lines.push('');
  }

  private htmlToText(html: string): string {
    if (!html) return '';
    if (!html.includes('<')) return html;

    let text = html;

    // Strip all HTML tag attributes first (keep only tag names)
    text = text.replace(/<(\/?)(\w+)[^>]*>/gi, '<$1$2>');

    // Convert headings
    text = text.replace(/<h([1-6])>(.*?)<\/h\1>/gi, (_, level: string, content: string) =>
      `${'#'.repeat(parseInt(level))} ${this.stripTags(content)}`);

    // Convert bold/strong
    text = text.replace(/<(?:strong|b)>(.*?)<\/(?:strong|b)>/gi, '**$1**');
    text = text.replace(/<(?:em|i)>(.*?)<\/(?:em|i)>/gi, '*$1*');
    text = text.replace(/<u>(.*?)<\/u>/gi, '__$1__');

    // Convert code blocks and inline code
    text = text.replace(/<pre>(.*?)<\/pre>/gis, (_, content: string) =>
      `\n\`\`\`\n${this.stripTags(content).trim()}\n\`\`\`\n`);
    text = text.replace(/<code>(.*?)<\/code>/gi, '`$1`');

    // Convert links
    text = text.replace(/<a>(.*?)<\/a>/gi, '$1');

    // Convert blockquotes
    text = text.replace(/<blockquote>(.*?)<\/blockquote>/gis, (_, content: string) => {
      const inner = this.htmlToText(content);
      return inner.split('\n').map(l => l.trim() ? `> ${l}` : '').join('\n');
    });

    // Convert lists
    text = text.replace(/<ul>(.*?)<\/ul>/gis, (_, content: string) => {
      return content.replace(/<li>(.*?)<\/li>/gi, '- $1\n');
    });

    text = text.replace(/<ol>(.*?)<\/ol>/gis, (_, content: string) => {
      let idx = 0;
      return content.replace(/<li>(.*?)<\/li>/gi, (_m: string, item: string) => {
        idx++;
        return `${idx}. ${item}\n`;
      });
    });

    // Convert tables
    text = text.replace(/<table>(.*?)<\/table>/gis, (_, content: string) => {
      const rows: string[][] = [];
      const rowMatches = content.matchAll(/<tr>(.*?)<\/tr>/gi);
      for (const rowMatch of rowMatches) {
        const cells: string[] = [];
        const cellMatches = rowMatch[1].matchAll(/<t[dh]>(.*?)<\/t[dh]>/gi);
        for (const cellMatch of cellMatches) {
          cells.push(this.stripTags(cellMatch[1]));
        }
        if (cells.length > 0) rows.push(cells);
      }
      if (rows.length === 0) return '';
      const mdRows = rows.map(r => `| ${r.join(' | ')} |`);
      const sep = `| ${rows[0].map(() => '---').join(' | ')} |`;
      mdRows.splice(1, 0, sep);
      return mdRows.join('\n') + '\n';
    });

    // Convert paragraphs and line breaks
    text = text.replace(/<p>(.*?)<\/p>/gi, '$1\n\n');
    text = text.replace(/<br\s*\/?>/gi, '\n');
    text = text.replace(/<hr\s*\/?>/gi, '\n---\n');

    // Remove remaining HTML tags (div, span, section, etc)
    text = text.replace(/<\/?div>/gi, '\n');
    text = text.replace(/<\/?span>/gi, '');
    text = text.replace(/<\/?section>/gi, '\n');
    text = text.replace(/<\/?article>/gi, '\n');
    text = text.replace(/<[^>]+>/g, '');

    // Clean up whitespace
    text = text.replace(/\n{4,}/g, '\n\n\n');
    text = text.replace(/[ \t]+/g, ' ');
    text = text.replace(/^ +/gm, '');
    text = text.trim();

    return text;
  }

  private stripTags(html: string): string {
    return html.replace(/<[^>]+>/g, '').trim();
  }

  private escape(text: string): string {
    if (!text) return '';
    return text
      .replace(/\|/g, '\\|')
      .replace(/\*/g, '\\*')
      .replace(/`/g, '\\`')
      .replace(/_/g, '\\_')
      .replace(/{/g, '\\{')
      .replace(/}/g, '\\}')
      .replace(/\[/g, '\\[')
      .replace(/\]/g, '\\]')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)')
      .replace(/#/g, '\\#');
  }

  private addSection(lines: string[], title: string, content: string): void {
    if (!content) return;
    lines.push(`## ${title}`);
    lines.push('');
    lines.push(content);
    lines.push('');
  }

  private addListSection(lines: string[], title: string, items: string[]): void {
    if (!items || items.length === 0) return;
    lines.push(`## ${title}`);
    lines.push('');
    items.forEach(i => lines.push(`- ${this.escape(i)}`));
    lines.push('');
  }

  private addQuoteSection(lines: string[], title: string, items: string[]): void {
    if (!items || items.length === 0) return;
    lines.push(`## ${title}`);
    lines.push('');
    items.forEach(q => lines.push(`> ${this.escape(q)}`));
    lines.push('');
  }
}
