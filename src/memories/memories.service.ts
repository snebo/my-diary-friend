import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { MemoryEntry } from './entities/memory-entry.entity';
import { PeopleService } from '../people/people.service';
import { MessageEmbedding } from '../conversations/entities/message-embedding.entity';

@Injectable()
export class MemoriesService {
  constructor(
    @InjectRepository(MemoryEntry)
    private readonly memoryRepo: Repository<MemoryEntry>,
    @InjectRepository(MessageEmbedding)
    private readonly embeddingRepo: Repository<MessageEmbedding>,
    private readonly peopleService: PeopleService,
  ) {}

  async createMemoryEntry(data: Partial<MemoryEntry>): Promise<MemoryEntry> {
    if (data.entity_id) {
      const person = await this.peopleService.findById(
        data.entity_id,
        data.user_id!,
      );
      if (!person) throw new BadRequestException('Unknown entity_id');
    }
    const memory = this.memoryRepo.create(data);
    return this.memoryRepo.save(memory);
  }

  async findByUser(user_id: string): Promise<MemoryEntry[]> {
    return this.memoryRepo.find({
      where: { user_id },
      order: { created_at: 'DESC' },
    });
  }

  async findByContent(
    user_id: string,
    content: string,
  ): Promise<MemoryEntry | null> {
    return this.memoryRepo.findOne({ where: { user_id, content } });
  }

  /** Forgets a memory, including the vector used to recall it. */
  async remove(id: string, user_id: string) {
    const memory = await this.memoryRepo.findOne({ where: { id, user_id } });
    if (!memory) throw new NotFoundException('Memory not found');
    await this.memoryRepo.delete({ id, user_id });
    if (memory.embedding_id) {
      await this.embeddingRepo.delete({ id: memory.embedding_id, user_id });
    }
    return { deleted: true };
  }

  async findByEntity(
    entity_id: string,
    user_id: string,
  ): Promise<MemoryEntry[]> {
    return this.memoryRepo.find({ where: { entity_id, user_id } });
  }
}
