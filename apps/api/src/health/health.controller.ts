import { Controller, Get } from '@nestjs/common';
import type { HealthResponse } from '@notion/shared';
import { Public } from '../auth/decorators/public.decorator.js';

@Public()
@Controller('health')
export class HealthController {
  @Get()
  check(): HealthResponse {
    return { status: 'ok' };
  }
}
