import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

@Injectable()
export class DbHealthService {
  constructor(private readonly dataSource: DataSource) {}

  async checkDatabase() {
    await this.dataSource.query('select 1');
    return { connected: true };
  }
}
