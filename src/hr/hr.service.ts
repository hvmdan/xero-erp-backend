import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.service';
import { AuditService } from '@/audit-logs/audit.service';
import { buildPaginatedResult } from '@/common/dto/pagination.dto';
import { nextDocumentNumber } from '@/common/utils/sequence.util';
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

const round2 = (value: number) => Math.round(value * 100) / 100;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const toUtcMidnight = (date: Date) =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

const inclusiveDays = (start: Date, end: Date) =>
  Math.floor((toUtcMidnight(end).getTime() - toUtcMidnight(start).getTime()) / MS_PER_DAY) + 1;

const EMPLOYEE_NAME_SELECT = {
  select: { id: true, firstName: true, lastName: true, employeeNumber: true },
};

@Injectable()
export class EmployeesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async withDepartments<T extends { departmentId: string | null }>(
    tenantId: string,
    employees: T[],
  ) {
    const departmentIds = [
      ...new Set(employees.map((employee) => employee.departmentId).filter((id): id is string => !!id)),
    ];
    if (!departmentIds.length) {
      return employees.map((employee) => ({ ...employee, department: null }));
    }
    const departments = await this.prisma.department.findMany({
      where: { tenantId, id: { in: departmentIds } },
      select: { id: true, name: true },
    });
    const byId = new Map(departments.map((department) => [department.id, department]));
    return employees.map((employee) => ({
      ...employee,
      department: employee.departmentId ? byId.get(employee.departmentId) ?? null : null,
    }));
  }

  async findAll(tenantId: string, query: EmployeeQueryDto) {
    const where: Prisma.EmployeeWhereInput = { tenantId };
    if (query.status) where.status = query.status;
    if (query.departmentId) where.departmentId = query.departmentId;
    if (query.search) {
      where.OR = [
        { firstName: { contains: query.search, mode: 'insensitive' } },
        { lastName: { contains: query.search, mode: 'insensitive' } },
        { employeeNumber: { contains: query.search, mode: 'insensitive' } },
        { email: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.employee.findMany({
        where,
        orderBy: { lastName: 'asc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.employee.count({ where }),
    ]);
    const enriched = await this.withDepartments(tenantId, items);
    return buildPaginatedResult(enriched, total, query.page, query.limit);
  }

  async findOne(tenantId: string, id: string) {
    const employee = await this.prisma.employee.findFirst({ where: { id, tenantId } });
    if (!employee) throw new NotFoundException('Employee not found.');
    const [enriched] = await this.withDepartments(tenantId, [employee]);
    return enriched;
  }

  private async assertDepartment(tenantId: string, departmentId?: string) {
    if (!departmentId) return;
    const department = await this.prisma.department.findFirst({
      where: { id: departmentId, tenantId },
    });
    if (!department) throw new BadRequestException('Department is invalid.');
  }

  private async assertEmployeeNumberFree(tenantId: string, employeeNumber: string, excludeId?: string) {
    const existing = await this.prisma.employee.findFirst({ where: { tenantId, employeeNumber } });
    if (existing && existing.id !== excludeId) {
      throw new ConflictException('Employee number already exists.');
    }
  }

  async create(tenantId: string, actorId: string, dto: CreateEmployeeDto) {
    await this.assertEmployeeNumberFree(tenantId, dto.employeeNumber);
    await this.assertDepartment(tenantId, dto.departmentId);
    const employee = await this.prisma.employee.create({ data: { tenantId, ...dto } });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'CREATE',
      entityType: 'Employee',
      entityId: employee.id,
    });
    return employee;
  }

  async update(tenantId: string, actorId: string, id: string, dto: UpdateEmployeeDto) {
    await this.findOne(tenantId, id);
    if (dto.employeeNumber) await this.assertEmployeeNumberFree(tenantId, dto.employeeNumber, id);
    await this.assertDepartment(tenantId, dto.departmentId);
    const employee = await this.prisma.employee.update({ where: { id }, data: dto });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'UPDATE',
      entityType: 'Employee',
      entityId: id,
      changes: dto as unknown as Record<string, unknown>,
    });
    return employee;
  }

  async remove(tenantId: string, actorId: string, id: string) {
    await this.findOne(tenantId, id);
    const payslipCount = await this.prisma.payslip.count({ where: { tenantId, employeeId: id } });
    if (payslipCount) {
      throw new BadRequestException('Employee has payslips and cannot be deleted.');
    }
    await this.prisma.employee.delete({ where: { id } });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'DELETE',
      entityType: 'Employee',
      entityId: id,
    });
    return { deleted: true, id };
  }
}

@Injectable()
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(tenantId: string, query: AttendanceQueryDto) {
    const where: Prisma.AttendanceWhereInput = { tenantId };
    if (query.employeeId) where.employeeId = query.employeeId;
    if (query.status) where.status = query.status;
    if (query.from || query.to) {
      where.date = {
        ...(query.from ? { gte: toUtcMidnight(query.from) } : {}),
        ...(query.to ? { lte: toUtcMidnight(query.to) } : {}),
      };
    }

    const [items, total] = await Promise.all([
      this.prisma.attendance.findMany({
        where,
        include: { employee: EMPLOYEE_NAME_SELECT },
        orderBy: { date: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.attendance.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async upsert(tenantId: string, actorId: string, dto: CreateAttendanceDto) {
    const employee = await this.prisma.employee.findFirst({
      where: { id: dto.employeeId, tenantId },
    });
    if (!employee) throw new BadRequestException('Employee is invalid.');

    const date = toUtcMidnight(dto.date);
    const hoursWorked =
      dto.hoursWorked ?? this.computeHours(dto.checkIn, dto.checkOut);

    const attendance = await this.prisma.attendance.upsert({
      where: { employeeId_date: { employeeId: dto.employeeId, date } },
      update: {
        checkIn: dto.checkIn,
        checkOut: dto.checkOut,
        hoursWorked,
        status: dto.status,
        notes: dto.notes,
      },
      create: {
        tenantId,
        employeeId: dto.employeeId,
        date,
        checkIn: dto.checkIn,
        checkOut: dto.checkOut,
        hoursWorked,
        status: dto.status,
        notes: dto.notes,
      },
      include: { employee: EMPLOYEE_NAME_SELECT },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'CREATE',
      entityType: 'Attendance',
      entityId: attendance.id,
    });
    return attendance;
  }

  private computeHours(checkIn?: Date, checkOut?: Date) {
    if (!checkIn || !checkOut) return 0;
    const hours = (checkOut.getTime() - checkIn.getTime()) / (60 * 60 * 1000);
    return hours > 0 ? round2(hours) : 0;
  }

  async remove(tenantId: string, actorId: string, id: string) {
    const attendance = await this.prisma.attendance.findFirst({ where: { id, tenantId } });
    if (!attendance) throw new NotFoundException('Attendance record not found.');
    await this.prisma.attendance.delete({ where: { id } });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'DELETE',
      entityType: 'Attendance',
      entityId: id,
    });
    return { deleted: true, id };
  }
}

@Injectable()
export class LeaveService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(tenantId: string, query: LeaveQueryDto) {
    const where: Prisma.LeaveRequestWhereInput = { tenantId };
    if (query.employeeId) where.employeeId = query.employeeId;
    if (query.status) where.status = query.status;
    if (query.type) where.type = query.type;

    const [items, total] = await Promise.all([
      this.prisma.leaveRequest.findMany({
        where,
        include: { employee: EMPLOYEE_NAME_SELECT },
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.leaveRequest.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async findOne(tenantId: string, id: string) {
    const request = await this.prisma.leaveRequest.findFirst({ where: { id, tenantId } });
    if (!request) throw new NotFoundException('Leave request not found.');
    return request;
  }

  async create(tenantId: string, actorId: string, dto: CreateLeaveRequestDto) {
    const employee = await this.prisma.employee.findFirst({
      where: { id: dto.employeeId, tenantId },
    });
    if (!employee) throw new BadRequestException('Employee is invalid.');
    const days = inclusiveDays(dto.startDate, dto.endDate);
    if (days < 1) throw new BadRequestException('End date must be on or after the start date.');

    const request = await this.prisma.leaveRequest.create({
      data: {
        tenantId,
        employeeId: dto.employeeId,
        type: dto.type,
        startDate: dto.startDate,
        endDate: dto.endDate,
        days: dto.days ?? days,
        reason: dto.reason,
      },
      include: { employee: EMPLOYEE_NAME_SELECT },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'CREATE',
      entityType: 'LeaveRequest',
      entityId: request.id,
    });
    return request;
  }

  async approve(tenantId: string, actorId: string, id: string) {
    return this.decide(tenantId, actorId, id, 'APPROVED');
  }

  async reject(tenantId: string, actorId: string, id: string) {
    return this.decide(tenantId, actorId, id, 'REJECTED');
  }

  private async decide(
    tenantId: string,
    actorId: string,
    id: string,
    status: 'APPROVED' | 'REJECTED',
  ) {
    const request = await this.findOne(tenantId, id);
    if (request.status !== 'PENDING') {
      throw new BadRequestException('Only pending leave requests can be decided.');
    }
    const updated = await this.prisma.leaveRequest.update({
      where: { id },
      data: { status, decidedById: actorId, decidedAt: new Date() },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'POST',
      entityType: 'LeaveRequest',
      entityId: id,
    });
    return updated;
  }

  async remove(tenantId: string, actorId: string, id: string) {
    const request = await this.findOne(tenantId, id);
    if (request.status !== 'PENDING') {
      throw new BadRequestException('Only pending leave requests can be deleted.');
    }
    await this.prisma.leaveRequest.delete({ where: { id } });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'DELETE',
      entityType: 'LeaveRequest',
      entityId: id,
    });
    return { deleted: true, id };
  }
}

@Injectable()
export class PayrollService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(tenantId: string, query: PayrollQueryDto) {
    const where: Prisma.PayrollRunWhereInput = { tenantId };
    if (query.status) where.status = query.status;

    const [items, total] = await Promise.all([
      this.prisma.payrollRun.findMany({
        where,
        include: { _count: { select: { payslips: true } } },
        orderBy: { periodStart: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.payrollRun.count({ where }),
    ]);
    return buildPaginatedResult(items, total, query.page, query.limit);
  }

  async findOne(tenantId: string, id: string) {
    const run = await this.prisma.payrollRun.findFirst({
      where: { id, tenantId },
      include: {
        payslips: {
          include: { employee: EMPLOYEE_NAME_SELECT },
          orderBy: { employeeId: 'asc' },
        },
      },
    });
    if (!run) throw new NotFoundException('Payroll run not found.');
    return run;
  }

  async create(tenantId: string, actorId: string, dto: CreatePayrollRunDto) {
    if (dto.periodEnd < dto.periodStart) {
      throw new BadRequestException('Period end must be on or after the period start.');
    }
    const number = await nextDocumentNumber(this.prisma, tenantId, 'payrollRun', 'PR');
    const run = await this.prisma.payrollRun.create({
      data: {
        tenantId,
        number,
        periodStart: dto.periodStart,
        periodEnd: dto.periodEnd,
        notes: dto.notes,
      },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'CREATE',
      entityType: 'PayrollRun',
      entityId: run.id,
    });
    return run;
  }

  async generate(tenantId: string, actorId: string, id: string) {
    const run = await this.findOne(tenantId, id);
    if (run.status !== 'DRAFT') {
      throw new BadRequestException('Only draft payroll runs can be generated.');
    }
    const employees = await this.prisma.employee.findMany({
      where: { tenantId, status: 'ACTIVE' },
    });

    const generated = await this.prisma.transaction(async (tx) => {
      await tx.payslip.deleteMany({ where: { tenantId, payrollRunId: id } });

      let grossTotal = 0;
      let deductionsTotal = 0;
      let netTotal = 0;
      for (const employee of employees) {
        const grossPay = round2(Number(employee.salary));
        const deductions = round2(grossPay * 0.1);
        const netPay = round2(grossPay - deductions);
        grossTotal += grossPay;
        deductionsTotal += deductions;
        netTotal += netPay;
        await tx.payslip.create({
          data: {
            tenantId,
            payrollRunId: id,
            employeeId: employee.id,
            grossPay,
            deductions,
            netPay,
            items: { base: grossPay, tax: deductions },
          },
        });
      }

      await tx.payrollRun.update({
        where: { id },
        data: {
          grossTotal: round2(grossTotal),
          deductionsTotal: round2(deductionsTotal),
          netTotal: round2(netTotal),
        },
      });

      return tx.payrollRun.findFirst({
        where: { id, tenantId },
        include: {
          payslips: { include: { employee: EMPLOYEE_NAME_SELECT }, orderBy: { employeeId: 'asc' } },
        },
      });
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'POST',
      entityType: 'PayrollRun',
      entityId: id,
    });
    return generated;
  }

  async approve(tenantId: string, actorId: string, id: string) {
    const run = await this.findOne(tenantId, id);
    if (run.status !== 'DRAFT') {
      throw new BadRequestException('Only draft payroll runs can be approved.');
    }
    const updated = await this.prisma.payrollRun.update({
      where: { id },
      data: { status: 'APPROVED', approvedById: actorId, approvedAt: new Date() },
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'POST',
      entityType: 'PayrollRun',
      entityId: id,
    });
    return updated;
  }

  async pay(tenantId: string, actorId: string, id: string) {
    const run = await this.findOne(tenantId, id);
    if (run.status !== 'APPROVED') {
      throw new BadRequestException('Only approved payroll runs can be paid.');
    }
    const updated = await this.prisma.transaction(async (tx) => {
      await tx.payslip.updateMany({
        where: { tenantId, payrollRunId: id },
        data: { status: 'PAID' },
      });
      return tx.payrollRun.update({ where: { id }, data: { status: 'PAID' } });
    });
    await this.audit.record({
      tenantId,
      actorId,
      action: 'POST',
      entityType: 'PayrollRun',
      entityId: id,
    });
    return updated;
  }
}
