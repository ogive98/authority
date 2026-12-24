import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { SessionGuard } from '../identity/session.guard';
import { ModuleGuard } from '../modules-registry/module.guard';
import { RequireModule } from '../modules-registry/modules.decorators';
import { CurrentTenancy } from '../organization/organization.decorators';
import type { TenancyContext } from '../organization/organization.constants';
import { TenancyGuard } from '../organization/tenancy.guard';
import { PERMISSION_KEYS } from '../permissions/permission.constants';
import { RequirePermission } from '../permissions/permission.decorators';
import { PermissionGuard } from '../permissions/permission.guard';
import { PreviewDocTemplateDto, SaveDocTemplateDto } from './doc-template.dto';
import { DocTemplateService } from './doc-template.service';

@Controller('api/v1/doc-templates')
@UseGuards(SessionGuard, ModuleGuard, TenancyGuard, PermissionGuard)
@RequireModule('print')
export class DocTemplateController {
  constructor(private readonly templates: DocTemplateService) {}

  @Get()
  @RequirePermission(PERMISSION_KEYS.printTemplateManage)
  list(@CurrentTenancy() tenancy: TenancyContext) {
    return this.templates.list(tenancy.companyId);
  }

  @Get(':docType')
  @RequirePermission(PERMISSION_KEYS.printTemplateManage)
  getOne(
    @Param('docType') docType: string,
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    return this.templates.getOne(tenancy.companyId, docType);
  }

  @Put(':docType')
  @RequirePermission(PERMISSION_KEYS.printTemplateManage)
  save(
    @Param('docType') docType: string,
    @Body() dto: SaveDocTemplateDto,
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    return this.templates.save(tenancy.companyId, docType, dto);
  }

  @Delete(':docType')
  @RequirePermission(PERMISSION_KEYS.printTemplateManage)
  reset(
    @Param('docType') docType: string,
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    return this.templates.reset(tenancy.companyId, docType);
  }

  @Post(':docType/preview')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.printTemplateManage)
  preview(
    @Param('docType') docType: string,
    @Body() dto: PreviewDocTemplateDto,
  ) {
    const result = this.templates.preview(docType, dto.layoutJson);
    return {
      html: result.html,
      docType: result.meta.docType,
      label: result.meta.label,
    };
  }

  @Post(':docType/preview-pdf')
  @HttpCode(200)
  @RequirePermission(PERMISSION_KEYS.printTemplateManage)
  async previewPdf(
    @Param('docType') docType: string,
    @Body() dto: PreviewDocTemplateDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const buffer = await this.templates.previewPdf(docType, dto.layoutJson);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="apercu-${docType}.pdf"`,
    );
    res.setHeader('Cache-Control', 'no-store');
    return new StreamableFile(buffer);
  }
}
