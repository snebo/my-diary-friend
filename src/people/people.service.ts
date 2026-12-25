import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, Repository } from 'typeorm';
import { Person } from './entities/person.entity';

@Injectable()
export class PeopleService {
  constructor(
    @InjectRepository(Person)
    private readonly personRepo: Repository<Person>,
  ) {}

  async findByNameAndUser(
    name: string,
    user_id: string,
  ): Promise<Person | null> {
    return this.personRepo.findOne({
      where: { name: ILike(escapeLike(name)), user_id },
    });
  }

  async create(data: Partial<Person>): Promise<Person> {
    const person = this.personRepo.create(data);
    return this.personRepo.save(person);
  }

  async update(
    id: string,
    user_id: string,
    data: Partial<Person>,
  ): Promise<Person | null> {
    await this.personRepo.update({ id, user_id }, data);
    return this.personRepo.findOne({ where: { id, user_id } });
  }

  async findById(id: string, user_id: string): Promise<Person | null> {
    return this.personRepo.findOne({ where: { id, user_id } });
  }

  async findAllForUser(user_id: string, query?: string): Promise<Person[]> {
    const order = { last_mentioned_at: 'DESC' as const };
    if (!query?.trim()) {
      return this.personRepo.find({ where: { user_id }, order });
    }
    const like = ILike(`%${escapeLike(query.trim())}%`);
    return this.personRepo.find({
      where: [
        { user_id, name: like },
        { user_id, relationship: like },
      ],
      order,
    });
  }

  async remove(id: string, user_id: string) {
    const result = await this.personRepo.delete({ id, user_id });
    if (!result.affected) throw new NotFoundException('Person not found');
    return { deleted: true };
  }

  /**
   * Returns the user's people whose names appear as whole words in the text,
   * longest name first. "Al" does not match "also".
   */
  async findMentionedPeople(user_id: string, text: string): Promise<Person[]> {
    if (!(text || '').trim()) return [];

    const people = await this.personRepo.find({ where: { user_id } });
    return people
      .filter((person) => mentions(text, person.name))
      .sort((a, b) => b.name.length - a.name.length);
  }
}

export function mentions(text: string, name: string): boolean {
  const escaped = name.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (!escaped) return false;
  return new RegExp(
    `(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`,
    'iu',
  ).test(text);
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}
