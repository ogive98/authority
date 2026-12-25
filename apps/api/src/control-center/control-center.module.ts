import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { ControlCenterController } from './control-center.controller';
import { ControlCenterService } from './control-center.service';

@Module({
  imports: [IdentityModule, PermissionsModule],
  controllers: [ControlCenterController],
  providers: [ControlCenterService],
  exports: [ControlCenterService],
})
export class ControlCenterModule {}
