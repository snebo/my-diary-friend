import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { StateGraph, START, END } from '@langchain/langgraph';
import { LlmService } from '../llm/llm.service';
import { redactKey } from '../llm/user-key';
import { PeopleService } from '../people/people.service';
import { MemoriesService } from '../memories/memories.service';
import { ConversationsService } from '../conversations/conversations.service';
import { EmbeddingsService } from '../embeddings/embeddings.service';
import { PipelineState, ExtractedData } from './pipeline.types';
import { MemoryCategory } from '../memories/dto/create-memory.dto';
import { performance } from 'perf_hooks';

@Injectable()
export class PipelineService implements OnModuleInit {
  private readonly logger = new Logger(PipelineService.name);
  private graph: any;

  constructor(
    private readonly llmService: LlmService,
    private readonly peopleService: PeopleService,
    private readonly memoriesService: MemoriesService,
    private readonly conversationsService: ConversationsService,
    private readonly embeddingsService: EmbeddingsService,
  ) {}

  onModuleInit() {
    this.graph = this.createGraph();
  }

  private createGraph() {
    const workflow = new StateGraph<PipelineState>({
      channels: {
        user_id: { value: (a, b) => b },
        conversation_id: { value: (a, b) => b },
        message_id: { value: (a, b) => b },
        text: { value: (a, b) => b },
        extracted: { value: (a, b) => b },
        embedOriginal: { value: (a, b) => b },
        errors: { value: (a, b) => a.concat(b), default: () => [] },
      },
    });

    workflow.addNode('extract', this.extractNode.bind(this));
    workflow.addNode('store', this.storeNode.bind(this));

    workflow.addEdge(START, 'extract' as any);
    workflow.addEdge('extract' as any, 'store' as any);
    workflow.addEdge('store' as any, END);

    return workflow.compile();
  }

  /**
   * Node: Extract structured data from text
   */
  private async extractNode(state: PipelineState) {
    const start = performance.now();
    this.logger.debug(`Starting extraction for user ${state.user_id}`);

    try {
      const known = this.llmService.isMock
        ? (await this.peopleService.findAllForUser(state.user_id)).map(
            (person) => person.name,
          )
        : [];
      const extracted = await this.llmService.extract(state.text, known);

      const duration = (performance.now() - start).toFixed(2);
      this.logger.debug(`Extraction node completed in ${duration}ms`);

      return { extracted };
    } catch (error: any) {
      const duration = (performance.now() - start).toFixed(2);
      this.logger.error(
        `Extraction node failed after ${duration}ms: ${redactKey(error.message)}`,
      );
      return {
        extracted: null,
        errors: [`Extraction failed: ${redactKey(error.message)}`],
      };
    }
  }

  /**
   * Node: Store extracted data and generate embeddings
   */
  private async storeNode(state: PipelineState) {
    if (!state.extracted) return {};

    const start = performance.now();
    this.logger.debug(`Starting storage node for user ${state.user_id}`);
    const { extracted, user_id, conversation_id, text, message_id } = state;

    try {
      // 1. Process People
      for (const p of extracted.people) {
        const existing = await this.peopleService.findByNameAndUser(
          p.name,
          user_id,
        );
        if (existing) {
          const mergedFacts = Array.from(
            new Set([...(existing.facts || []), ...p.facts]),
          );
          await this.peopleService.update(existing.id, user_id, {
            relationship: p.relationship || existing.relationship,
            facts: mergedFacts,
            last_mentioned_at: new Date(),
          });
        } else {
          await this.peopleService.create({
            user_id,
            name: p.name,
            relationship: p.relationship,
            facts: p.facts,
          });
        }
      }

      // 2. Process Memory Entries & Embeddings
      const memoriesToStore = [
        ...extracted.key_facts.map((f) => ({
          content: f,
          category: MemoryCategory.FACT,
        })),
        ...extracted.topics_discussed.map((t) => ({
          content: `Topic: ${t}`,
          category: MemoryCategory.FACT,
        })),
      ];

      for (const mem of memoriesToStore) {
        try {
          // The same fact or topic comes up again and again; keep one copy.
          if (await this.memoriesService.findByContent(user_id, mem.content)) {
            continue;
          }
          const embedding = await this.embeddingsService.embedQuery(
            mem.content,
          );

          const embRow = await this.conversationsService.insertEmbedding({
            user_id,
            conversation_id,
            content: mem.content,
            source: 'memory',
            embedding: `[${embedding.join(',')}]`,
            metadata: { category: mem.category },
          });

          const [about] = await this.peopleService.findMentionedPeople(
            user_id,
            mem.content,
          );

          await this.memoriesService.createMemoryEntry({
            user_id,
            content: mem.content,
            category: mem.category,
            embedding_id: embRow.id,
            ...(about && { entity_id: about.id }),
          });
        } catch (e: any) {
          this.logger.warn(`Failed to store memory embedding: ${e.message}`);
        }
      }

      // 3. Embed the original message (document chunks are already stored)
      try {
        if (state.embedOriginal === false) return {};
        const messageEmbedding = await this.embeddingsService.embedQuery(text);
        await this.conversationsService.insertEmbedding({
          user_id,
          conversation_id,
          message_id,
          content: text,
          source: 'message',
          embedding: `[${messageEmbedding.join(',')}]`,
          metadata: { requestId: (state as any).requestId },
        });
      } catch (e: any) {
        this.logger.warn(`Failed to store message embedding: ${e.message}`);
      }

      const duration = (performance.now() - start).toFixed(2);
      this.logger.debug(`Storage node completed in ${duration}ms`);
      return {};
    } catch (error: any) {
      const duration = (performance.now() - start).toFixed(2);
      this.logger.error(
        `Store node failed after ${duration}ms: ${error.message}`,
      );
      return { errors: [`Store failed: ${error.message}`] };
    }
  }

  /**
   * Public entry point for message processing
   */
  async processMessage(
    user_id: string,
    conversation_id: string,
    content: string,
    message_id?: string,
    options: { embedOriginal?: boolean } = {},
  ) {
    const start = performance.now();
    try {
      this.logger.log(`Starting graph execution for user ${user_id}`);

      await this.graph.invoke({
        user_id,
        conversation_id,
        message_id,
        text: content,
        extracted: null,
        errors: [],
        ...options,
      });

      const duration = (performance.now() - start).toFixed(2);
      this.logger.log(
        `Graph execution completed in ${duration}ms for user ${user_id}`,
      );
    } catch (error: any) {
      const duration = (performance.now() - start).toFixed(2);
      this.logger.error(
        `Graph execution failed after ${duration}ms for user ${user_id}: ${error.message}`,
      );
    }
  }
}
