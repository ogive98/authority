import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { CurrentTenancy } from '../organization/organization.decorators';
import type { TenancyContext } from '../organization/organization.constants';
import { TenancyGuard } from '../organization/tenancy.guard';
import { SessionGuard } from '../identity/session.guard';
import { ModuleGuard } from '../modules-registry/module.guard';
import { RequireModule } from '../modules-registry/modules.decorators';
import { PermissionGuard } from '../permissions/permission.guard';
import { RequirePermission } from '../permissions/permission.decorators';
import { PERMISSION_KEYS } from '../permissions/permission.constants';
import {
  CreatePrintJobDto,
  InstallPresetDto,
  ListJobsQueryDto,
  OrderJobsDto,
  ReprintJobDto,
  UpdatePrintAgentDto,
} from './print.dto';
import { PrintService } from './print.service';
import {
  BindProductTemplateDto,
  CreatePrintTemplateDto,
  CreateTemplateVariantDto,
  UpdatePrintTemplateDto,
} from './print-templates.dto';

@Controller('api/v1/print')
@UseGuards(SessionGuard, ModuleGuard, TenancyGuard, PermissionGuard)
@RequireModule('print')
export class PrintController {
  constructor(private readonly printService: PrintService) {}

  @Get('presets')
  @RequirePermission(PERMISSION_KEYS.printTemplateManage)
  listPresets(@CurrentTenancy() tenancy: TenancyContext) {
    return this.printService.listPresets(tenancy.companyId);
  }

  @Post('presets/:code/install')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.printTemplateManage)
  installPreset(
    @Param('code') code: string,
    @Body() dto: InstallPresetDto,
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    return this.printService.installPreset(tenancy.companyId, code, dto.force);
  }

  @Get('templates')
  @RequirePermission(PERMISSION_KEYS.printTemplateManage)
  listTemplates(@CurrentTenancy() tenancy: TenancyContext) {
    return this.printService.listTemplates(tenancy.companyId);
  }

  @Post('templates')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.printTemplateManage)
  createTemplate(
    @Body() dto: CreatePrintTemplateDto,
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    return this.printService.createTemplate(tenancy.companyId, dto);
  }

  @Patch('templates/:id')
  @RequirePermission(PERMISSION_KEYS.printTemplateManage)
  updateTemplate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePrintTemplateDto,
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    return this.printService.updateTemplate(tenancy.companyId, id, dto);
  }

  /** Saves a client variant (same artwork, bound to one customer). */
  @Post('templates/:id/variant')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.printTemplateManage)
  createTemplateVariant(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateTemplateVariantDto,
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    return this.printService.createTemplateVariant(
      tenancy.companyId,
      id,
      dto.customerId,
    );
  }

  /** Preprinted artwork used as an alignment guide in the visual editor. */
  @Post('templates/:id/background')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.printTemplateManage)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 8 * 1024 * 1024 } }),
  )
  uploadBackground(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: { buffer: Buffer; mimetype: string } | undefined,
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    if (!file?.buffer?.length) {
      return this.printService.clearTemplateBackground(tenancy.companyId, id);
    }
    return this.printService.setTemplateBackground(tenancy.companyId, id, file);
  }

  @Get('templates/:id/background')
  @RequirePermission(PERMISSION_KEYS.printTemplateManage)
  async getBackground(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentTenancy() tenancy: TenancyContext,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { buffer, mime } = await this.printService.getTemplateBackground(
      tenancy.companyId,
      id,
    );
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'no-store');
    return new StreamableFile(buffer);
  }

  @Delete('templates/:id/background')
  @RequirePermission(PERMISSION_KEYS.printTemplateManage)
  clearBackground(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    return this.printService.clearTemplateBackground(tenancy.companyId, id);
  }

  /** Embedded images referenced by image elements of the layout. */
  @Post('templates/:id/assets')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.printTemplateManage)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 4 * 1024 * 1024 } }),
  )
  uploadAsset(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: { buffer: Buffer; mimetype: string } | undefined,
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    if (!file?.buffer?.length) {
      throw new BadRequestException('No image file provided.');
    }
    return this.printService.addTemplateAsset(tenancy.companyId, id, file);
  }

  @Get('templates/:id/assets/:assetId')
  @RequirePermission(PERMISSION_KEYS.printTemplateManage)
  async getAsset(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('assetId', ParseUUIDPipe) assetId: string,
    @CurrentTenancy() tenancy: TenancyContext,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { buffer, mime } = await this.printService.getTemplateAsset(
      tenancy.companyId,
      id,
      assetId,
    );
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    return new StreamableFile(buffer);
  }

  @Delete('templates/:id/assets/:assetId')
  @RequirePermission(PERMISSION_KEYS.printTemplateManage)
  deleteAsset(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('assetId', ParseUUIDPipe) assetId: string,
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    return this.printService.deleteTemplateAsset(
      tenancy.companyId,
      id,
      assetId,
    );
  }

  /** Line-level model choice: binds (or clones) the template to the product. */
  @Put('products/:productId/label-template')
  @RequirePermission(PERMISSION_KEYS.printTemplateManage)
  bindProductTemplate(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: BindProductTemplateDto,
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    return this.printService.bindProductTemplate(
      tenancy.companyId,
      productId,
      dto.templateId,
    );
  }

  @Get('print-jobs/pending-count')
  @RequirePermission(PERMISSION_KEYS.printJobCreate)
  pendingCount(@CurrentTenancy() tenancy: TenancyContext) {
    return this.printService.pendingCount(tenancy.companyId);
  }

  @Get('print-jobs/export.zip')
  @RequirePermission(PERMISSION_KEYS.printJobCreate)
  async exportZip(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: ListJobsQueryDto & { orderIds?: string; typeKeys?: string },
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { buffer, filename } = await this.printService.exportJobsZip(
      tenancy.companyId,
      query,
    );
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return new StreamableFile(buffer);
  }

  @Get('print-jobs')
  @RequirePermission(PERMISSION_KEYS.printJobCreate)
  listJobs(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query() query: ListJobsQueryDto,
  ) {
    return this.printService.listJobs(tenancy.companyId, query);
  }

  @Post('print-jobs')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.printJobCreate)
  createJob(
    @Body() dto: CreatePrintJobDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    return this.printService.createJob(tenancy.companyId, dto, idempotencyKey);
  }

  @Get('print-jobs/:id/pdf')
  @RequirePermission(PERMISSION_KEYS.printJobCreate)
  async jobPdf(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentTenancy() tenancy: TenancyContext,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { pdf } = await this.printService.jobPdf(tenancy.companyId, id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="etiquette-${id}.pdf"`,
    );
    return new StreamableFile(pdf);
  }

  @Get('print-jobs/:id')
  @RequirePermission(PERMISSION_KEYS.printJobCreate)
  getJob(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    return this.printService.getJob(tenancy.companyId, id);
  }

  @Delete('print-jobs/:id')
  @RequirePermission(PERMISSION_KEYS.printJobCreate)
  cancelJob(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    return this.printService.cancelJob(tenancy.companyId, id);
  }

  @Post('print-jobs/:id/reprint')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.printJobReprint)
  reprint(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReprintJobDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    return this.printService.reprint(
      tenancy.companyId,
      id,
      dto,
      idempotencyKey,
    );
  }

  /** Manual requeue of a FAILED job — attempts reset, same HTML snapshot. */
  @Post('print-jobs/:id/retry')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.printJobReprint)
  retryJob(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    return this.printService.retryJob(tenancy.companyId, id);
  }

  @Get('order-demand')
  @RequirePermission(PERMISSION_KEYS.printJobCreate)
  orderDemand(@CurrentTenancy() tenancy: TenancyContext) {
    return this.printService.orderDemand(tenancy.companyId);
  }

  @Post('order-jobs')
  @HttpCode(201)
  @RequirePermission(PERMISSION_KEYS.printJobCreate)
  createOrderJobs(
    @Body() dto: OrderJobsDto,
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    return this.printService.createOrderJobs(tenancy.companyId, dto);
  }

  @Get('agents')
  @RequirePermission(PERMISSION_KEYS.printAgentManage)
  listAgents(@CurrentTenancy() tenancy: TenancyContext) {
    return this.printService.listAgents(tenancy.companyId);
  }

  /** Station name, default printer and per-template routing. */
  @Patch('print-agents/:id')
  @RequirePermission(PERMISSION_KEYS.printAgentManage)
  updateAgent(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePrintAgentDto,
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    return this.printService.updateAgent(tenancy.companyId, id, dto);
  }
}
