import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permissions } from '@/common/decorators/access.decorator';
import { CurrentUser, TenantId } from '@/common/decorators/current-user.decorator';
import { CurrenciesService } from './currencies.service';
import {
  ConvertQueryDto,
  CreateCurrencyDto,
  CreateExchangeRateDto,
  CurrencyQueryDto,
  ExchangeRateQueryDto,
  UpdateCurrencyDto,
} from './dto/currencies.dto';

@ApiTags('Currencies')
@Controller('currencies')
export class CurrenciesController {
  constructor(private readonly currenciesService: CurrenciesService) {}

  @Get('convert')
  @Permissions('currencies:read')
  @ApiOperation({ summary: 'Convert an amount between two currencies at the latest rate' })
  convert(@TenantId() tenantId: string, @Query() query: ConvertQueryDto) {
    return this.currenciesService.convert(tenantId, query);
  }

  @Get('exchange-rates')
  @Permissions('currencies:read')
  @ApiOperation({ summary: 'List exchange rates' })
  listRates(@TenantId() tenantId: string, @Query() query: ExchangeRateQueryDto) {
    return this.currenciesService.listExchangeRates(tenantId, query);
  }

  @Post('exchange-rates')
  @Permissions('currencies:write')
  @ApiOperation({ summary: 'Create an exchange rate' })
  createRate(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateExchangeRateDto,
  ) {
    return this.currenciesService.createExchangeRate(tenantId, actorId, dto);
  }

  @Delete('exchange-rates/:id')
  @Permissions('currencies:delete')
  @ApiOperation({ summary: 'Delete an exchange rate' })
  removeRate(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.currenciesService.removeExchangeRate(tenantId, actorId, id);
  }

  @Get()
  @Permissions('currencies:read')
  @ApiOperation({ summary: 'List currencies' })
  findAll(@TenantId() tenantId: string, @Query() query: CurrencyQueryDto) {
    return this.currenciesService.findAll(tenantId, query);
  }

  @Get(':id')
  @Permissions('currencies:read')
  @ApiOperation({ summary: 'Get a currency by id' })
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.currenciesService.findOne(tenantId, id);
  }

  @Post()
  @Permissions('currencies:write')
  @ApiOperation({ summary: 'Create a currency' })
  create(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateCurrencyDto,
  ) {
    return this.currenciesService.create(tenantId, actorId, dto);
  }

  @Patch(':id')
  @Permissions('currencies:write')
  @ApiOperation({ summary: 'Update a currency' })
  update(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
    @Body() dto: UpdateCurrencyDto,
  ) {
    return this.currenciesService.update(tenantId, actorId, id, dto);
  }

  @Delete(':id')
  @Permissions('currencies:delete')
  @ApiOperation({ summary: 'Delete a currency' })
  remove(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.currenciesService.remove(tenantId, actorId, id);
  }
}
