import { Body, Controller, Get, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { Public } from '@/common/decorators/public.decorator';
import { CurrentUser, TenantId } from '@/common/decorators/current-user.decorator';
import { AllowUnverified } from '@/common/decorators/allow-unverified.decorator';
import { PaginationQueryDto } from '@/common/dto/pagination.dto';
import { AuthService } from './auth.service';
import {
  ChangePasswordDto,
  DisableTwoFactorDto,
  EnableTwoFactorDto,
  ForgotPasswordDto,
  LoginDto,
  LogoutDto,
  RefreshDto,
  RegisterDto,
  ResetPasswordDto,
  VerifyEmailDto,
  VerifyTwoFactorDto,
} from './dto/auth.dto';

@ApiTags('Authentication')
@ApiBearerAuth()
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  private context(request: Request) {
    return { ip: request.ip, userAgent: request.headers['user-agent'] };
  }

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Public()
  @Post('register')
  @ApiOperation({ summary: 'Register a new tenant and administrator account' })
  register(@Body() dto: RegisterDto, @Req() request: Request) {
    return this.authService.register(dto, this.context(request).ip, this.context(request).userAgent);
  }

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Public()
  @Post('login')
  @ApiOperation({ summary: 'Log in with email and password' })
  login(@Body() dto: LoginDto, @Req() request: Request) {
    return this.authService.login(dto, this.context(request).ip, this.context(request).userAgent);
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Public()
  @Post('refresh')
  @ApiOperation({ summary: 'Rotate a refresh token for a new token pair' })
  refresh(@Body() dto: RefreshDto, @Req() request: Request) {
    return this.authService.refresh(dto, this.context(request).ip, this.context(request).userAgent);
  }

  @Post('logout')
  @AllowUnverified()
  @ApiOperation({ summary: 'Revoke the current refresh token/session' })
  logout(
    @TenantId() tenantId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('sessionId') sessionId: string,
    @Body() dto: LogoutDto,
  ) {
    return this.authService.logout(tenantId, userId, sessionId, dto.refreshToken);
  }

  @Post('logout-all')
  @AllowUnverified()
  @ApiOperation({ summary: 'Revoke every session and refresh token for the current user' })
  logoutAll(@TenantId() tenantId: string, @CurrentUser('id') userId: string) {
    return this.authService.logoutAll(tenantId, userId);
  }

  @Get('profile')
  @AllowUnverified()
  @ApiOperation({ summary: 'Get the current user profile with roles and permissions' })
  profile(@TenantId() tenantId: string, @CurrentUser('id') userId: string) {
    return this.authService.profile(tenantId, userId);
  }

  @Patch('password')
  @AllowUnverified()
  @ApiOperation({ summary: 'Change the current password; revokes all sessions' })
  changePassword(
    @TenantId() tenantId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.authService.changePassword(tenantId, userId, dto);
  }

  @Get('sessions')
  @AllowUnverified()
  @ApiOperation({ summary: 'List active sessions' })
  sessions(
    @TenantId() tenantId: string,
    @CurrentUser('id') userId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.authService.sessions(tenantId, userId, query);
  }

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Public()
  @Post('forgot-password')
  @ApiOperation({ summary: 'Request a password reset link' })
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto);
  }

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Public()
  @Post('reset-password')
  @ApiOperation({ summary: 'Reset a password using a valid token' })
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto);
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Public()
  @Post('verify-email')
  @ApiOperation({ summary: 'Verify an email address using a valid token' })
  verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.authService.verifyEmail(dto);
  }

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('resend-verification')
  @AllowUnverified()
  @ApiOperation({ summary: 'Resend the verification email' })
  resendVerification(@TenantId() tenantId: string, @CurrentUser('id') userId: string) {
    return this.authService.resendVerification(tenantId, userId);
  }

  @Get('2fa/status')
  @AllowUnverified()
  @ApiOperation({ summary: 'Get two-factor authentication status for the current user' })
  twoFactorStatus(@TenantId() tenantId: string, @CurrentUser('id') userId: string) {
    return this.authService.twoFactorStatus(tenantId, userId);
  }

  @Post('2fa/setup')
  @AllowUnverified()
  @ApiOperation({ summary: 'Begin two-factor setup; returns the secret and QR code' })
  setupTwoFactor(@TenantId() tenantId: string, @CurrentUser('id') userId: string) {
    return this.authService.setupTwoFactor(tenantId, userId);
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('2fa/enable')
  @AllowUnverified()
  @ApiOperation({ summary: 'Enable two-factor authentication after confirming a TOTP code' })
  enableTwoFactor(
    @TenantId() tenantId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: EnableTwoFactorDto,
  ) {
    return this.authService.enableTwoFactor(tenantId, userId, dto);
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('2fa/disable')
  @AllowUnverified()
  @ApiOperation({ summary: 'Disable two-factor authentication with a valid code' })
  disableTwoFactor(
    @TenantId() tenantId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: DisableTwoFactorDto,
  ) {
    return this.authService.disableTwoFactor(tenantId, userId, dto);
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Public()
  @Post('2fa/verify')
  @ApiOperation({ summary: 'Complete a login that requires two-factor authentication' })
  verifyTwoFactor(@Body() dto: VerifyTwoFactorDto, @Req() request: Request) {
    return this.authService.verifyTwoFactor(dto, this.context(request).ip, this.context(request).userAgent);
  }
}
