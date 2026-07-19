import type { IAIProvider } from '../../interfaces';
import type { ChatMessage, AIReport } from '../../types';

export abstract class BaseAIProvider implements IAIProvider {
  abstract initialize(): Promise<void>;
  abstract healthCheck(): Promise<boolean>;

  abstract summarize(markdown: string): Promise<AIReport>;
  abstract chat(messages: ChatMessage[], context: string): Promise<string>;
  abstract chatStream(
    messages: ChatMessage[],
    context: string,
    onToken: (token: string) => void,
  ): Promise<string>;
  abstract cancel(): void;

  protected getAnalysisPrompt(): string {
    return `You are an expert researcher and discussion analyst.

Read the entire Markdown document carefully.
Preserve the relationships between comments and replies.
Identify the most important information.
Ignore repetitive content.

Produce a structured report containing:

* Executive Summary
* Main Topic
* Key Insights
* Consensus
* Disagreements
* Technical Details
* Actionable Advice
* Frequently Mentioned Topics
* Best Comments
* Important Quotes
* Risks
* Opportunities
* Overall Sentiment (as percentages for positive, neutral, negative)
* Suggested Follow-up Questions
* Final Conclusion

Do not rewrite the discussion.
Extract knowledge.
Focus on value.

Format your response as Markdown with clear section headings.`;
  }

  protected parseAIReport(text: string): AIReport {
    const extractSection = (section: string): string => {
      const regex = new RegExp(`(?:##|\\*\\*)\\s*${section}[\\s\\S]*?(?=\\n(?:##|\\*\\*)|$)`, 'i');
      const match = text.match(regex);
      if (!match) return '';
      return match[0]
        .replace(/^##\s*.*$/m, '')
        .replace(/^\*\*.*\*\*$/m, '')
        .replace(/^[-*]\s/gm, '')
        .trim();
    };

    const extractList = (section: string): string[] => {
      const sectionText = extractSection(section);
      return sectionText
        .split('\n')
        .map(l => l.replace(/^[-*\d.]\s*/, '').trim())
        .filter(l => l.length > 0);
    };

    const extractSentiment = (): { positive: number; neutral: number; negative: number } => {
      const sentimentText = extractSection('Overall Sentiment|Sentiment Analysis');
      const posMatch = sentimentText.match(/positive[:\s]*(\d+)/i);
      const neuMatch = sentimentText.match(/neutral[:\s]*(\d+)/i);
      const negMatch = sentimentText.match(/negative[:\s]*(\d+)/i);
      return {
        positive: posMatch ? parseInt(posMatch[1]) : 33,
        neutral: neuMatch ? parseInt(neuMatch[1]) : 34,
        negative: negMatch ? parseInt(negMatch[1]) : 33,
      };
    };

    return {
      executiveSummary: extractSection('Executive Summary'),
      mainTopic: extractSection('Main Topic'),
      keyInsights: extractList('Key Insights'),
      consensus: extractList('Consensus'),
      disagreements: extractList('Disagreements'),
      technicalDetails: extractList('Technical Details'),
      actionableAdvice: extractList('Actionable Advice'),
      frequentlyMentionedTopics: extractList('Frequently Mentioned Topics'),
      bestComments: extractList('Best Comments'),
      importantQuotes: extractList('Important Quotes'),
      risks: extractList('Risks'),
      opportunities: extractList('Opportunities'),
      sentimentAnalysis: extractSentiment(),
      followUpQuestions: extractList('Follow-up Questions'),
      finalConclusion: extractSection('Final Conclusion'),
    };
  }
}
