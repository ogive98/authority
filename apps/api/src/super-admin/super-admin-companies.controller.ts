import { Controller, Get, UseGuards } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SuperAdminSessionGuard } from './super-admin-session.guard';

@Controller('api/super-admin/v1/companies')
@UseGuards(SuperAdminSessionGuard)
export class SuperAdminCompaniesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list() {
    const rows = await this.prisma.orgCompany.findMany({
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        code: true,
        legalName: true,
        status: true,
        country: true,
        currency: true,
      },
    });
    return { items: rows };
  }
}
