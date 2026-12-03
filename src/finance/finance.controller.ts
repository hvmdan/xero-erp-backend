import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permissions } from '@/common/decorators/access.decorator';
import { CurrentUser, TenantId } from '@/common/decorators/current-user.decorator';
import { AccountsService, ExpensesService, JournalsService } from './finance.service';
import {
  AccountQueryDto,
  CreateAccountDto,
  CreateExpenseDto,
  CreateJournalEntryDto,
  ExpenseQueryDto,
  JournalQueryDto,
  UpdateAccountDto,
  UpdateExpenseDto,
} from './dto/finance.dto';

@ApiTags('Accounts')
@Controller('accounts')
export class AccountsController {
  constructor(private readonly accountsService: AccountsService) {}

  @Get()
  @Permissions('accounts:read')
  @ApiOperation({ summary: 'List accounts' })
  findAll(@TenantId() tenantId: string, @Query() query: AccountQueryDto) {
    return this.accountsService.findAll(tenantId, query);
  }

  @Get('tree')
  @Permissions('accounts:read')
  @ApiOperation({ summary: 'Get the nested account tree' })
  findTree(@TenantId() tenantId: string) {
    return this.accountsService.findTree(tenantId);
  }

  @Get(':id')
  @Permissions('accounts:read')
  @ApiOperation({ summary: 'Get an account by id' })
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.accountsService.findOne(tenantId, id);
  }

  @Post()
  @Permissions('accounts:write')
  @ApiOperation({ summary: 'Create an account' })
  create(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateAccountDto,
  ) {
    return this.accountsService.create(tenantId, actorId, dto);
  }

  @Patch(':id')
  @Permissions('accounts:write')
  @ApiOperation({ summary: 'Update an account' })
  update(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
    @Body() dto: UpdateAccountDto,
  ) {
    return this.accountsService.update(tenantId, actorId, id, dto);
  }

  @Delete(':id')
  @Permissions('accounts:delete')
  @ApiOperation({ summary: 'Delete an account' })
  remove(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.accountsService.remove(tenantId, actorId, id);
  }
}

@ApiTags('Journals')
@Controller('journals')
export class JournalsController {
  constructor(private readonly journalsService: JournalsService) {}

  @Get()
  @Permissions('journals:read')
  @ApiOperation({ summary: 'List journal entries' })
  findAll(@TenantId() tenantId: string, @Query() query: JournalQueryDto) {
    return this.journalsService.findAll(tenantId, query);
  }

  @Get(':id')
  @Permissions('journals:read')
  @ApiOperation({ summary: 'Get a journal entry by id' })
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.journalsService.findOne(tenantId, id);
  }

  @Post()
  @Permissions('journals:write')
  @ApiOperation({ summary: 'Create a journal entry' })
  create(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateJournalEntryDto,
  ) {
    return this.journalsService.create(tenantId, actorId, dto);
  }

  @Post(':id/post')
  @Permissions('journals:write')
  @ApiOperation({ summary: 'Post a draft journal entry' })
  post(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.journalsService.post(tenantId, actorId, id);
  }

  @Post(':id/void')
  @Permissions('journals:write')
  @ApiOperation({ summary: 'Void a journal entry' })
  void(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.journalsService.void(tenantId, actorId, id);
  }
}

@ApiTags('Expenses')
@Controller('expenses')
export class ExpensesController {
  constructor(private readonly expensesService: ExpensesService) {}

  @Get()
  @Permissions('expenses:read')
  @ApiOperation({ summary: 'List expenses' })
  findAll(@TenantId() tenantId: string, @Query() query: ExpenseQueryDto) {
    return this.expensesService.findAll(tenantId, query);
  }

  @Get(':id')
  @Permissions('expenses:read')
  @ApiOperation({ summary: 'Get an expense by id' })
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.expensesService.findOne(tenantId, id);
  }

  @Post()
  @Permissions('expenses:write')
  @ApiOperation({ summary: 'Create an expense' })
  create(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateExpenseDto,
  ) {
    return this.expensesService.create(tenantId, actorId, dto);
  }

  @Post(':id/submit')
  @Permissions('expenses:write')
  @ApiOperation({ summary: 'Submit a draft expense' })
  submit(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.expensesService.submit(tenantId, actorId, id);
  }

  @Post(':id/approve')
  @Permissions('expenses:write')
  @ApiOperation({ summary: 'Approve a submitted expense' })
  approve(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.expensesService.approve(tenantId, actorId, id);
  }

  @Post(':id/reject')
  @Permissions('expenses:write')
  @ApiOperation({ summary: 'Reject a submitted expense' })
  reject(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.expensesService.reject(tenantId, actorId, id);
  }

  @Post(':id/pay')
  @Permissions('expenses:write')
  @ApiOperation({ summary: 'Mark an approved expense as paid' })
  pay(@TenantId() tenantId: string, @CurrentUser('id') actorId: string, @Param('id') id: string) {
    return this.expensesService.pay(tenantId, actorId, id);
  }

  @Patch(':id')
  @Permissions('expenses:write')
  @ApiOperation({ summary: 'Update a draft expense' })
  update(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
    @Body() dto: UpdateExpenseDto,
  ) {
    return this.expensesService.update(tenantId, actorId, id, dto);
  }

  @Delete(':id')
  @Permissions('expenses:delete')
  @ApiOperation({ summary: 'Delete a draft expense' })
  remove(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.expensesService.remove(tenantId, actorId, id);
  }
}
