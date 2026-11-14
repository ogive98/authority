import {
  Body,
  Controller,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../identity/identity.decorators';
import { SessionGuard } from '../identity/session.guard';
import { CurrentTenancy } from '../organization/organization.decorators';
import { TenancyGuard } from '../organization/tenancy.guard';
import type { TenancyContext } from '../organization/organization.constants';
import { PERMISSION_KEYS } from '../permissions/permission.constants';
import { RequirePermission } from '../permissions/permission.decorators';
import { PermissionGuard } from '../permissions/permission.guard';
import {
  DispatchChannelsDto,
  DispatchSalubritaDto,
  DispatchStatementDto,
} from './dispatch.dto';
import { DispatchService } from './dispatch.service';

@Controller('api/v1/dispatch')
@UseGuards(SessionGuard, TenancyGuard, PermissionGuard)
export class DispatchController {
  constructor(private readonly dispatch: DispatchService) {}

  @Post('invoices/:id')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  invoice(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: { id: string; displayName: string },
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DispatchChannelsDto,
  ) {
    return this.dispatch.dispatchInvoice(tenancy.companyId, user, id, dto);
  }

  @Post('documents/:id')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.documentsWrite)
  document(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: { id: string; displayName: string },
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DispatchChannelsDto,
  ) {
    return this.dispatch.dispatchDocument(tenancy.companyId, user, id, dto);
  }

  /** D354 — avoir émis (PDF archivé GED lié à la facture source). */
  @Post('credit-notes/:id')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  creditNote(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: { id: string; displayName: string },
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DispatchChannelsDto,
  ) {
    return this.dispatch.dispatchCreditNote(tenancy.companyId, user, id, dto);
  }

  /** D349 — relevé de compte client (PDF généré puis envoyé). */
  @Post('customers/:id/statement')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.financeArWrite)
  statement(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: { id: string; displayName: string },
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DispatchStatementDto,
  ) {
    return this.dispatch.dispatchStatement(tenancy.companyId, user, id, dto);
  }

  @Post('salubrita')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.inventoryWrite)
  salubrita(
    @CurrentTenancy() tenancy: TenancyContext,
    @CurrentUser() user: { id: string; displayName: string },
    @Body() dto: DispatchSalubritaDto,
  ) {
    return this.dispatch.dispatchSalubrita(tenancy.companyId, user, dto);
  }
}
