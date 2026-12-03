import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permissions } from '@/common/decorators/access.decorator';
import { CurrentUser, TenantId } from '@/common/decorators/current-user.decorator';
import { CompaniesService } from './companies.service';
import { CompanyQueryDto, CreateCompanyDto, UpdateCompanyDto } from './dto/companies.dto';

@ApiTags('Companies')
@Controller('companies')
export class CompaniesController {
  constructor(private readonly companiesService: CompaniesService) {}

  @Get()
  @Permissions('companies:read')
  @ApiOperation({ summary: 'List companies (multi-entity) for the tenant' })
  findAll(@TenantId() tenantId: string, @Query() query: CompanyQueryDto) {
    return this.companiesService.findAll(tenantId, query);
  }

  @Get(':id')
  @Permissions('companies:read')
  @ApiOperation({ summary: 'Get a company by id' })
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.companiesService.findOne(tenantId, id);
  }

  @Post()
  @Permissions('companies:write')
  @ApiOperation({ summary: 'Create a company' })
  create(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateCompanyDto,
  ) {
    return this.companiesService.create(tenantId, actorId, dto);
  }

  @Patch(':id')
  @Permissions('companies:write')
  @ApiOperation({ summary: 'Update a company' })
  update(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
    @Body() dto: UpdateCompanyDto,
  ) {
    return this.companiesService.update(tenantId, actorId, id, dto);
  }

  @Post(':id/default')
  @Permissions('companies:write')
  @ApiOperation({ summary: 'Promote a company to the tenant default' })
  setDefault(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.companiesService.setDefault(tenantId, actorId, id);
  }

  @Delete(':id')
  @Permissions('companies:delete')
  @ApiOperation({ summary: 'Delete a company' })
  remove(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.companiesService.remove(tenantId, actorId, id);
  }
}
