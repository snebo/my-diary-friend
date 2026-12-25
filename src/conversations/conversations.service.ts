import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Conversation } from './entities/conversation.entity';
import { ConversationMessage } from './entities/conversation-message.entity';
import { MessageEmbedding } from './entities/message-embedding.entity';

@Injectable()
export class ConversationsService {
  constructor(
    @InjectRepository(Conversation)
    private readonly conversationRepo: Repository<Conversation>,
    @InjectRepository(ConversationMessage)
    private readonly messageRepo: Repository<ConversationMessage>,
    @InjectRepository(MessageEmbedding)
    private readonly embeddingRepo: Repository<MessageEmbedding>,
  ) {}

  async createConversation(
    user_id: string,
    title?: string,
  ): Promise<Conversation> {
    const conversation = this.conversationRepo.create({
      user_id,
      title,
      status: 'active',
    });
    return this.conversationRepo.save(conversation);
  }

  async getConversationById(id: string): Promise<Conversation | null> {
    return this.conversationRepo.findOne({
      where: { id },
      relations: ['messages'],
    });
  }

  async getAllConversations(user_id: string): Promise<Conversation[] | null> {
    return this.conversationRepo.find({
      where: { user_id },
      order: { updated_at: 'DESC' },
    });
  }

  /**
   * Returns the conversation only if it belongs to the user. Someone else's
   * conversation is reported as missing so that ids cannot be probed.
   */
  async getOwned(id: string, user_id: string): Promise<Conversation> {
    const conversation = await this.conversationRepo.findOne({
      where: { id, user_id },
    });
    if (!conversation) throw new NotFoundException('Conversation not found');
    return conversation;
  }

  /** Deletes the conversation; messages and embeddings cascade. */
  async deleteConversation(id: string, user_id: string) {
    await this.getOwned(id, user_id);
    await this.conversationRepo.delete({ id, user_id });
    return { deleted: true };
  }

  async addMessage(
    conversation_id: string,
    user_id: string,
    role: string,
    content: string,
    metadata: any = {},
  ): Promise<ConversationMessage> {
    const message = this.messageRepo.create({
      conversation_id,
      user_id,
      role,
      content,
      metadata,
    });
    const saved = await this.messageRepo.save(message);
    await this.conversationRepo.update(
      { id: conversation_id },
      { updated_at: new Date() },
    );
    return saved;
  }

  async listMessages(conversation_id: string): Promise<ConversationMessage[]> {
    return this.messageRepo.find({
      where: { conversation_id },
      order: { created_at: 'ASC' },
    });
  }

  async insertEmbedding(
    data: Partial<MessageEmbedding>,
  ): Promise<MessageEmbedding> {
    const embedding = this.embeddingRepo.create(data);
    return this.embeddingRepo.save(embedding);
  }
}
