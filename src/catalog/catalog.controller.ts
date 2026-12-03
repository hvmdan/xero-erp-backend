import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permissions } from '@/common/decorators/access.decorator';
import { CurrentUser, TenantId } from '@/common/decorators/current-user.decorator';
import { CatalogService } from './catalog.service';
import {
  CategoryQueryDto,
  CreateCategoryDto,
  CreateProductDto,
  CreateUnitDto,
  ProductQueryDto,
  UnitQueryDto,
  UpdateCategoryDto,
  UpdateProductDto,
  UpdateUnitDto,
} from './dto/catalog.dto';

@ApiTags('Categories')
@Controller('categories')
export class CategoriesController {
  constructor(private readonly catalogService: CatalogService) {}

  @Get()
  @Permissions('categories:read')
  @ApiOperation({ summary: 'List product categories' })
  findAll(@TenantId() tenantId: string, @Query() query: CategoryQueryDto) {
    return this.catalogService.findAllCategories(tenantId, query);
  }

  @Get(':id')
  @Permissions('categories:read')
  @ApiOperation({ summary: 'Get a product category by id' })
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.catalogService.findCategory(tenantId, id);
  }

  @Post()
  @Permissions('categories:write')
  @ApiOperation({ summary: 'Create a product category' })
  create(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateCategoryDto,
  ) {
    return this.catalogService.createCategory(tenantId, actorId, dto);
  }

  @Patch(':id')
  @Permissions('categories:write')
  @ApiOperation({ summary: 'Update a product category' })
  update(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
    @Body() dto: UpdateCategoryDto,
  ) {
    return this.catalogService.updateCategory(tenantId, actorId, id, dto);
  }

  @Delete(':id')
  @Permissions('categories:delete')
  @ApiOperation({ summary: 'Delete a product category' })
  remove(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.catalogService.removeCategory(tenantId, actorId, id);
  }
}

@ApiTags('Units')
@Controller('units')
export class UnitsController {
  constructor(private readonly catalogService: CatalogService) {}

  @Get()
  @Permissions('units:read')
  @ApiOperation({ summary: 'List units of measure' })
  findAll(@TenantId() tenantId: string, @Query() query: UnitQueryDto) {
    return this.catalogService.findAllUnits(tenantId, query);
  }

  @Get(':id')
  @Permissions('units:read')
  @ApiOperation({ summary: 'Get a unit of measure by id' })
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.catalogService.findUnit(tenantId, id);
  }

  @Post()
  @Permissions('units:write')
  @ApiOperation({ summary: 'Create a unit of measure' })
  create(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateUnitDto,
  ) {
    return this.catalogService.createUnit(tenantId, actorId, dto);
  }

  @Patch(':id')
  @Permissions('units:write')
  @ApiOperation({ summary: 'Update a unit of measure' })
  update(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
    @Body() dto: UpdateUnitDto,
  ) {
    return this.catalogService.updateUnit(tenantId, actorId, id, dto);
  }

  @Delete(':id')
  @Permissions('units:delete')
  @ApiOperation({ summary: 'Delete a unit of measure' })
  remove(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.catalogService.removeUnit(tenantId, actorId, id);
  }
}

@ApiTags('Products')
@Controller('products')
export class ProductsController {
  constructor(private readonly catalogService: CatalogService) {}

  @Get()
  @Permissions('products:read')
  @ApiOperation({ summary: 'List products' })
  findAll(@TenantId() tenantId: string, @Query() query: ProductQueryDto) {
    return this.catalogService.findAllProducts(tenantId, query);
  }

  @Get(':id')
  @Permissions('products:read')
  @ApiOperation({ summary: 'Get a product by id' })
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.catalogService.findProduct(tenantId, id);
  }

  @Post()
  @Permissions('products:write')
  @ApiOperation({ summary: 'Create a product' })
  create(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateProductDto,
  ) {
    return this.catalogService.createProduct(tenantId, actorId, dto);
  }

  @Patch(':id')
  @Permissions('products:write')
  @ApiOperation({ summary: 'Update a product' })
  update(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
    @Body() dto: UpdateProductDto,
  ) {
    return this.catalogService.updateProduct(tenantId, actorId, id, dto);
  }

  @Delete(':id')
  @Permissions('products:delete')
  @ApiOperation({ summary: 'Delete a product' })
  remove(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.catalogService.removeProduct(tenantId, actorId, id);
  }
}
