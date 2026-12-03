import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permissions } from '@/common/decorators/access.decorator';
import { CurrentUser, TenantId } from '@/common/decorators/current-user.decorator';
import { AttendanceService, EmployeesService, LeaveService, PayrollService } from './hr.service';
import {
  AttendanceQueryDto,
  CreateAttendanceDto,
  CreateEmployeeDto,
  CreateLeaveRequestDto,
  CreatePayrollRunDto,
  EmployeeQueryDto,
  LeaveQueryDto,
  PayrollQueryDto,
  UpdateEmployeeDto,
} from './dto/hr.dto';

@ApiTags('Employees')
@Controller('employees')
export class EmployeesController {
  constructor(private readonly employeesService: EmployeesService) {}

  @Get()
  @Permissions('employees:read')
  @ApiOperation({ summary: 'List employees' })
  findAll(@TenantId() tenantId: string, @Query() query: EmployeeQueryDto) {
    return this.employeesService.findAll(tenantId, query);
  }

  @Get(':id')
  @Permissions('employees:read')
  @ApiOperation({ summary: 'Get an employee by id' })
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.employeesService.findOne(tenantId, id);
  }

  @Post()
  @Permissions('employees:write')
  @ApiOperation({ summary: 'Create an employee' })
  create(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateEmployeeDto,
  ) {
    return this.employeesService.create(tenantId, actorId, dto);
  }

  @Patch(':id')
  @Permissions('employees:write')
  @ApiOperation({ summary: 'Update an employee' })
  update(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
    @Body() dto: UpdateEmployeeDto,
  ) {
    return this.employeesService.update(tenantId, actorId, id, dto);
  }

  @Delete(':id')
  @Permissions('employees:delete')
  @ApiOperation({ summary: 'Delete an employee' })
  remove(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.employeesService.remove(tenantId, actorId, id);
  }
}

@ApiTags('Attendance')
@Controller('attendance')
export class AttendanceController {
  constructor(private readonly attendanceService: AttendanceService) {}

  @Get()
  @Permissions('attendance:read')
  @ApiOperation({ summary: 'List attendance records' })
  findAll(@TenantId() tenantId: string, @Query() query: AttendanceQueryDto) {
    return this.attendanceService.findAll(tenantId, query);
  }

  @Post()
  @Permissions('attendance:write')
  @ApiOperation({ summary: 'Record or update attendance for an employee on a date' })
  upsert(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateAttendanceDto,
  ) {
    return this.attendanceService.upsert(tenantId, actorId, dto);
  }

  @Delete(':id')
  @Permissions('attendance:delete')
  @ApiOperation({ summary: 'Delete an attendance record' })
  remove(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.attendanceService.remove(tenantId, actorId, id);
  }
}

@ApiTags('Leave')
@Controller('leave')
export class LeaveController {
  constructor(private readonly leaveService: LeaveService) {}

  @Get()
  @Permissions('leave:read')
  @ApiOperation({ summary: 'List leave requests' })
  findAll(@TenantId() tenantId: string, @Query() query: LeaveQueryDto) {
    return this.leaveService.findAll(tenantId, query);
  }

  @Post()
  @Permissions('leave:write')
  @ApiOperation({ summary: 'Create a leave request' })
  create(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateLeaveRequestDto,
  ) {
    return this.leaveService.create(tenantId, actorId, dto);
  }

  @Post(':id/approve')
  @Permissions('leave:write')
  @ApiOperation({ summary: 'Approve a pending leave request' })
  approve(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.leaveService.approve(tenantId, actorId, id);
  }

  @Post(':id/reject')
  @Permissions('leave:write')
  @ApiOperation({ summary: 'Reject a pending leave request' })
  reject(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.leaveService.reject(tenantId, actorId, id);
  }

  @Delete(':id')
  @Permissions('leave:delete')
  @ApiOperation({ summary: 'Delete a pending leave request' })
  remove(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.leaveService.remove(tenantId, actorId, id);
  }
}

@ApiTags('Payroll')
@Controller('payroll-runs')
export class PayrollController {
  constructor(private readonly payrollService: PayrollService) {}

  @Get()
  @Permissions('payroll:read')
  @ApiOperation({ summary: 'List payroll runs' })
  findAll(@TenantId() tenantId: string, @Query() query: PayrollQueryDto) {
    return this.payrollService.findAll(tenantId, query);
  }

  @Get(':id')
  @Permissions('payroll:read')
  @ApiOperation({ summary: 'Get a payroll run by id' })
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.payrollService.findOne(tenantId, id);
  }

  @Post()
  @Permissions('payroll:write')
  @ApiOperation({ summary: 'Create a payroll run' })
  create(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreatePayrollRunDto,
  ) {
    return this.payrollService.create(tenantId, actorId, dto);
  }

  @Post(':id/generate')
  @Permissions('payroll:write')
  @ApiOperation({ summary: 'Generate payslips for a draft payroll run' })
  generate(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.payrollService.generate(tenantId, actorId, id);
  }

  @Post(':id/approve')
  @Permissions('payroll:write')
  @ApiOperation({ summary: 'Approve a draft payroll run' })
  approve(
    @TenantId() tenantId: string,
    @CurrentUser('id') actorId: string,
    @Param('id') id: string,
  ) {
    return this.payrollService.approve(tenantId, actorId, id);
  }

  @Post(':id/pay')
  @Permissions('payroll:write')
  @ApiOperation({ summary: 'Mark an approved payroll run as paid' })
  pay(@TenantId() tenantId: string, @CurrentUser('id') actorId: string, @Param('id') id: string) {
    return this.payrollService.pay(tenantId, actorId, id);
  }
}
