import {
  Controller,
  Delete,
  Get,
  MessageEvent,
  Param,
  Post,
  Query,
  Sse,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Observable } from 'rxjs';
import { Public } from '@/common/decorators/public.decorator';
import { CurrentUser, TenantId } from '@/common/decorators/current-user.decorator';
import { PrismaService } from '@/prisma/prisma.service';
import { NotificationsService } from './notifications.service';
import { NotificationQueryDto } from './dto/notifications.dto';

@ApiTags('Notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List the current user’s notifications' })
  findAll(
    @TenantId() tenantId: string,
    @CurrentUser('id') userId: string,
    @Query() query: NotificationQueryDto,
  ) {
    return this.notifications.findAll(tenantId, userId, query);
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Count unread notifications' })
  unreadCount(@TenantId() tenantId: string, @CurrentUser('id') userId: string) {
    return this.notifications.unreadCount(tenantId, userId);
  }

  @Post(':id/read')
  @ApiOperation({ summary: 'Mark a notification as read' })
  markRead(
    @TenantId() tenantId: string,
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
  ) {
    return this.notifications.markRead(tenantId, userId, id);
  }

  @Post('read-all')
  @ApiOperation({ summary: 'Mark every notification as read' })
  markAllRead(@TenantId() tenantId: string, @CurrentUser('id') userId: string) {
    return this.notifications.markAllRead(tenantId, userId);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a notification' })
  remove(
    @TenantId() tenantId: string,
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
  ) {
    return this.notifications.remove(tenantId, userId, id);
  }

  /**
   * SSE stream. Browsers' EventSource cannot set an Authorization header, so the
   * access token is supplied as a query parameter and verified manually here.
   */
  @Public()
  @Sse('stream')
  @ApiOperation({ summary: 'Stream real-time notifications (server-sent events)' })
  async stream(@Query('token') token: string): Promise<Observable<MessageEvent>> {
    const { tenantId, userId } = await this.authenticate(token);
    return this.notifications.stream(tenantId, userId);
  }

  private async authenticate(token?: string): Promise<{ tenantId: string; userId: string }> {
    if (!token) throw new UnauthorizedException('A stream token is required.');
    let payload: { sub: string; tid: string; type: string; jti: string };
    try {
      payload = this.jwt.verify(token, {
        secret: this.config.get<string>('auth.accessSecret'),
      }) as typeof payload;
    } catch {
      throw new UnauthorizedException('The stream token is invalid or has expired.');
    }
    if (payload.type !== 'access') throw new UnauthorizedException('Invalid token type.');
    const user = await this.prisma.user.findFirst({
      where: {
        id: payload.sub,
        tenantId: payload.tid,
        status: 'ACTIVE',
        sessions: { some: { id: payload.jti, revokedAt: null, expiresAt: { gt: new Date() } } },
      },
      select: { id: true, tenantId: true },
    });
    if (!user) throw new UnauthorizedException('Session is no longer valid.');
    return { tenantId: user.tenantId, userId: user.id };
  }
}
