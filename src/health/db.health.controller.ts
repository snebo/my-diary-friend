import { Controller, Get } from '@nestjs/common';
import { DbHealthService } from './db.health.service';

@Controller('health')
export class HealthController {
  constructor(private readonly healthService: DbHealthService) {}

  @Get()
  async check() {
    return { database: await this.healthService.checkDatabase() };
  }
}
