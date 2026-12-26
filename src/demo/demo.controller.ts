import { Controller, Get, Post, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { isDemoMode } from '../config/settings';
import { LlmService } from '../llm/llm.service';
import { DemoService } from './demo.service';

@Controller('demo')
export class DemoController {
  constructor(
    private readonly demoService: DemoService,
    private readonly llmService: LlmService,
  ) {}

  /** Lets the frontend decide whether to offer the demo. */
  @Get('config')
  config() {
    return {
      demo: isDemoMode(),
      simulatedReplies: this.llmService.serverIsMock,
    };
  }

  @Post('session')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  createSession() {
    return this.demoService.createSession();
  }
}
