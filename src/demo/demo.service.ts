import { Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import * as bcrypt from 'bcrypt';
import { DataSource } from 'typeorm';
import { AuthService } from '../auth/auth.service';
import { isDemoMode } from '../config/settings';
import { Conversation } from '../conversations/entities/conversation.entity';
import { ConversationMessage } from '../conversations/entities/conversation-message.entity';
import { MessageEmbedding } from '../conversations/entities/message-embedding.entity';
import { EmbeddingsService } from '../embeddings/embeddings.service';
import { MemoryEntry } from '../memories/entities/memory-entry.entity';
import { Person } from '../people/entities/person.entity';
import { User } from '../users/entities/user.entity';
import { DEMO_CONVERSATIONS, DEMO_MEMORIES, DEMO_PEOPLE } from './demo-data';

const GUEST_DOMAIN = 'demo.example.com';

@Injectable()
export class DemoService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly embeddingsService: EmbeddingsService,
    private readonly authService: AuthService,
  ) {}

  /**
   * Creates a private guest diary with sample data and signs the visitor in.
   * Every visitor gets their own, so nobody sees what another one typed.
   */
  async createSession() {
    if (!isDemoMode()) throw new NotFoundException();

    // Guest diaries live for a day. Deleting the user cascades to their data.
    await this.dataSource.query(
      "DELETE FROM users WHERE email LIKE $1 AND created_at < now() - interval '24 hours'",
      [`guest-%@${GUEST_DOMAIN}`],
    );

    const password = await bcrypt.hash(randomUUID(), 10);

    const user = await this.dataSource.transaction(async (db) => {
      const guest = await db.save(
        db.create(User, {
          email: `guest-${randomUUID()}@${GUEST_DOMAIN}`,
          name: 'Demo guest',
          password,
        }),
      );
      const user_id = guest.id;
      const ago = (days: number, minutes = 0) =>
        new Date(Date.now() - days * 86_400_000 + minutes * 60_000);
      const embed = async (content: string) =>
        `[${(await this.embeddingsService.embedQuery(content)).join(',')}]`;

      for (const { daysAgo, ...person } of DEMO_PEOPLE) {
        const date = ago(daysAgo);
        await db.save(
          db.create(Person, {
            ...person,
            user_id,
            first_mentioned_at: date,
            last_mentioned_at: date,
          }),
        );
      }

      let lastConversationId = '';
      for (const sample of DEMO_CONVERSATIONS) {
        const conversation = await db.save(
          db.create(Conversation, {
            user_id,
            title: sample.title,
            status: 'active',
            created_at: ago(sample.daysAgo),
            updated_at: ago(sample.daysAgo, sample.messages.length),
          }),
        );
        lastConversationId = conversation.id;

        for (const [index, [role, content]] of sample.messages.entries()) {
          const message = await db.save(
            db.create(ConversationMessage, {
              conversation_id: conversation.id,
              user_id,
              role,
              content,
              metadata: {},
              created_at: ago(sample.daysAgo, index),
            }),
          );
          if (role !== 'user') continue;
          await db.save(
            db.create(MessageEmbedding, {
              user_id,
              conversation_id: conversation.id,
              message_id: message.id,
              content,
              source: 'message',
              embedding: await embed(content),
              metadata: {},
            }),
          );
        }
      }

      for (const { daysAgo, content, category } of DEMO_MEMORIES) {
        const embedding = await db.save(
          db.create(MessageEmbedding, {
            user_id,
            conversation_id: lastConversationId,
            content,
            source: 'memory',
            embedding: await embed(content),
            metadata: { category },
          }),
        );
        await db.save(
          db.create(MemoryEntry, {
            user_id,
            content,
            category,
            embedding_id: embedding.id,
            created_at: ago(daysAgo),
          }),
        );
      }

      return guest;
    });

    return this.authService.issueToken(user);
  }
}
