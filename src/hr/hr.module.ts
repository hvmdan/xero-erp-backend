import { Module } from '@nestjs/common';
import {
  AttendanceController,
  EmployeesController,
  LeaveController,
  PayrollController,
} from './hr.controller';
import {
  AttendanceService,
  EmployeesService,
  LeaveService,
  PayrollService,
} from './hr.service';

@Module({
  controllers: [EmployeesController, AttendanceController, LeaveController, PayrollController],
  providers: [EmployeesService, AttendanceService, LeaveService, PayrollService],
})
export class HrModule {}
