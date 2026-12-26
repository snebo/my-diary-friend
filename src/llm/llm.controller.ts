import {
  BadRequestException,
  Controller,
  Headers,
  HttpCode,
  Post,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { AuthGuard } from '../auth/auth.guard';
import { LlmService } from './llm.service';
import { cleanUserKey, USER_KEY_HEADER } from './user-key';

@Controller('llm')
export class LlmController {
  constructor(private readonly llmService: LlmService) {}

  /** Checks a visitor's key with Google without spending any tokens. */
  @Post('check-key')
  @HttpCode(200)
  @UseGuards(AuthGuard, ThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async checkKey(@Headers(USER_KEY_HEADER) header?: string) {
    const key = cleanUserKey(header);
    if (!key) {
      throw new BadRequestException("That doesn't look like a Gemini key.");
    }

    let status: number;
    try {
      status = await this.llmService.checkKey(key);
    } catch {
      throw new ServiceUnavailableException(
        'Could not reach Google to check the key. Try again.',
      );
    }
    if (status === 404) {
      throw new BadRequestException(
        `This key cannot use the model ${this.llmService.modelName}.`,
      );
    }
    if (status >= 500) {
      throw new ServiceUnavailableException(
        'Google could not check the key just now. Try again.',
      );
    }
    if (status !== 200 && status !== 429) {
      throw new BadRequestException('Google rejected that key.');
    }
    return { valid: true, model: this.llmService.modelName };
  }
}
