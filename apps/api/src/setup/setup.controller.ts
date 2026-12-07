import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { SetupSuperAdminDto } from './setup.dto';
import { SetupService } from './setup.service';

@Controller('api/v1/setup')
export class SetupController {
  constructor(private readonly setupService: SetupService) {}

  @Get('status')
  status() {
    return this.setupService.status();
  }

  @Post('super-admin')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  createSuperAdmin(@Body() dto: SetupSuperAdminDto) {
    return this.setupService.createSuperAdmin({
      username: dto.username,
      password: dto.password,
    });
  }
}
