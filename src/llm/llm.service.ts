import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChatGoogle } from '@langchain/google';
import {
  ChatPromptTemplate,
  MessagesPlaceholder,
} from '@langchain/core/prompts';
import { Observable } from 'rxjs';
import { z } from 'zod';
import type { ExtractedData } from '../pipeline/pipeline.types';
import type { RetrievalContextResult } from '../retrieval/retrieval.service';
import { mockExtract, mockReply, mockSummary } from './mock-llm';

import {
  compactContext,
  DailyCallLimit,
  HistoryMessage,
  trimHistory,
  worthExtracting,
} from './token-budget';

const extractionSchema = z.object({
  people: z
    .array(
      z.object({
        name: z.string().min(1).max(100),
        relationship: z.string().optional(),
        facts: z.array(z.string()).default([]),
      }),
    )
    .default([]),
  emotional_tone: z.array(z.string()).default([]),
  topics_discussed: z.array(z.string()).default([]),
  key_facts: z.array(z.string()).default([]),
});

@Injectable()
export class LlmService implements OnModuleInit {
  private readonly logger = new Logger(LlmService.name);
  private model?: ChatGoogle;
  private extractionModel?: ChatGoogle;
  private chatPrompt!: ChatPromptTemplate;
  private dailyLimit!: DailyCallLimit;

  constructor(private readonly configService: ConfigService) {}

  get isMock(): boolean {
    return this.configService.get<string>('LLM_PROVIDER') === 'mock';
  }

  onModuleInit() {
    if (this.isMock) return;

    this.dailyLimit = new DailyCallLimit(
      Number(this.configService.get('LLM_DAILY_CALL_LIMIT') ?? 500),
    );
    this.model = this.createModel(700);
    this.extractionModel = this.createModel(4096);

    // Define the prompt template with system and user messages
    this.chatPrompt = ChatPromptTemplate.fromMessages([
      [
        'system',
        'You are a helpful and empathetic diary assistant.\n\n' +
          'GUIDELINES:\n' +
          '1. Use the provided context (RELEVANT MEMORIES and KNOWN PEOPLE FACTS) to personalize your response.\n' +
          '2. Reference earlier facts when appropriate to show you remember the user.\n' +
          '3. STATED TRUTH: Only state facts provided in the context. If you are asked about something not in the context or conversation history, honestly admit that you do not know or do not have that information yet.\n' +
          '4. AVOID FABRICATION: Do not make up facts about people or past events.\n' +
          '5. Keep your responses conversational, supportive, and concise.\n\n' +
          '--- CONTEXT ---\n' +
          '{retrieval_context}',
      ],
      new MessagesPlaceholder('history'),
      ['user', '{input}'],
    ]);
  }

  private createModel(maxOutputTokens: number): ChatGoogle {
    const model =
      this.configService.get<string>('GOOGLE_MODEL_NAME') ||
      'gemini-2.5-flash-lite';
    return new ChatGoogle({
      apiKey: this.configService.getOrThrow<string>('GOOGLE_API_KEY'),
      model,
      maxOutputTokens,
      // Every retry uses quota, so allow at most one.
      maxRetries: 1,
      // Thinking tokens are billed and are not needed for a diary chat.
      ...(model.startsWith('gemini-2.5-flash') && { thinkingBudget: 0 }),
      callbacks: [
        {
          handleLLMEnd: (output: any) => {
            const usage = output.generations?.[0]?.[0]?.message?.usage_metadata;
            if (usage) {
              this.logger.log(
                `Tokens: ${usage.input_tokens} in, ${usage.output_tokens} out`,
              );
            }
          },
        },
      ],
    });
  }

  /** Streams the reply to a diary entry, a few words at a time. */
  streamChat(
    input: string,
    retrieval: RetrievalContextResult,
    history: HistoryMessage[] = [],
  ): Observable<string> {
    return new Observable<string>((subscriber) => {
      void (async () => {
        try {
          if (this.isMock) {
            const reply = mockReply(input, retrieval);
            for (const word of reply.split(/(?<=\s)/)) {
              subscriber.next(word);
              await new Promise((resolve) => setTimeout(resolve, 15));
            }
          } else {
            this.dailyLimit.take();
            const recent = trimHistory(history);
            const chain = this.chatPrompt.pipe(this.model!);
            const stream = await chain.stream({
              input,
              retrieval_context: compactContext(input, retrieval, recent),
              history: recent.map(
                (message) =>
                  [
                    message.role === 'assistant' ? 'ai' : 'human',
                    message.content,
                  ] as [string, string],
              ),
            });
            for await (const chunk of stream) {
              const content = chunk.content as string;
              if (content) subscriber.next(content);
            }
          }
          subscriber.complete();
        } catch (error) {
          subscriber.error(error);
        }
      })();
    });
  }

  /** Generates a single completion (used for document summaries). */
  async generateCompletion(input: string): Promise<string> {
    if (this.isMock) return mockSummary(input);

    this.dailyLimit.take();
    const response = await this.model!.invoke(input);
    return response.content as string;
  }

  /** Pulls people, facts and topics out of a diary entry. */
  async extract(
    text: string,
    knownNames: string[] = [],
  ): Promise<ExtractedData> {
    if (this.isMock) return mockExtract(text, knownNames);
    if (!worthExtracting(text)) {
      return {
        people: [],
        emotional_tone: [],
        topics_discussed: [],
        key_facts: [],
      };
    }
    this.dailyLimit.take();

    const prompt = ChatPromptTemplate.fromMessages([
      [
        'system',
        'Extract structured information from the user diary entry. Be concise and accurate.',
      ],
      ['user', '{input}'],
    ]);
    const chain = prompt.pipe(
      this.extractionModel!.withStructuredOutput(extractionSchema),
    );
    return (await chain.invoke({ input: text })) as ExtractedData;
  }
}
